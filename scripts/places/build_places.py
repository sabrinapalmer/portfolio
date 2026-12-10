"""Builds BrinaMaps' own place list as one SQLite file, served by the app's route server (scripts/router/places_server.py).

Two open sources, merged:
  - Overture Maps places: wide coverage of businesses, with phone, website and brand
  - OpenStreetMap: opening hours, cuisine, accessibility and Wikipedia links, plus places Overture lacks
A place found in both keeps Overture's coverage fields and gains OpenStreetMap's details.

Run by .github/workflows/places.yml. Settings come from the environment:
  REGIONS        "name:west,south,east,north:share;..." boxes to cover, each with its share of MAX_ROWS
  OSM_EXTRACTS   "name=url url;name=url" Geofabrik .osm.pbf files for each region
Regions are done ONE AT A TIME (read, merge, load, then free the memory), so the build machine never holds them all.
  MIN_CONF       lowest Overture confidence kept (0..1)
  MAX_ROWS       most places kept
  OUT_DB         path of the SQLite file to write (default places.db)
The file holds: places (one row per place), names (a trigram index over the folded name, so any part of a name is
found fast, accents ignored) and pos (an R*Tree over the location). The release workflow packs and publishes it;
the route server downloads it and swaps it in.
"""
import json, os, re, sqlite3, subprocess, sys, time, unicodedata, urllib.request, xml.etree.ElementTree as ET
from collections import defaultdict

import duckdb

def _region(r):
    name, box, share = (r.split(':') + ['1'])[:3] if ':' in r else ('area', r, '1')
    return name.strip(), tuple(float(v) for v in box.split(',')), float(share)
AREAS = [_region(r) for r in os.environ['REGIONS'].split(';') if r.strip()]
REGIONS = [a[1] for a in AREAS]
OSM_EXTRACTS = {k.strip(): v.split() for k, v in (x.split('=', 1) for x in os.environ.get('OSM_EXTRACTS', '').split(';') if '=' in x)}
MIN_CONF = float(os.environ.get('MIN_CONF', '0.6'))
MAX_ROWS = int(os.environ.get('MAX_ROWS', '1000000'))
OUT_DB = os.environ.get('OUT_DB', 'places.db')


def log(*a):
    print(time.strftime('%H:%M:%S'), *a, flush=True)


def notice(*a):   # shown on the run's summary page (and readable through GitHub's API), unlike plain log lines
    log(*a)
    print('::notice::' + ' '.join(str(x) for x in a).replace('\n', ' ')[:900], flush=True)


def inside(lon, lat, boxes):
    return any(w <= lon <= e and s <= lat <= n for w, s, e, n in boxes)


def fold(t):
    t = unicodedata.normalize('NFD', (t or '').replace("'", '')).encode('ascii', 'ignore').decode().lower()   # Portillo's -> portillos
    return re.sub(r'[^a-z0-9]+', ' ', t).strip()


STOP = {'the', 'de', 'la', 'el', 'los', 'las', 'y', 'and', 'of', 'restaurant', 'restaurante', 'cafe', 'store', 'tienda', 'inc', 'llc', 'sa', 'cv'}


def same_name(a, b):
    fa, fb = fold(a), fold(b)
    if not fa or not fb:
        return False
    if fa == fb or fa.startswith(fb) or fb.startswith(fa):
        return True
    ta, tb = set(fa.split()) - STOP, set(fb.split()) - STOP
    if not ta or not tb:
        return False
    return len(ta & tb) / min(len(ta), len(tb)) >= 0.6


# ---------- categories: one key per kind of place, in OpenStreetMap's "key:value" form (the app searches by these)
RULES = [
    (('coffee', 'cafe', 'coffee_shop', 'tea_room', 'tea_house'), 'amenity:cafe', 'Cafe'),
    (('fast_food', 'fast_food_restaurant', 'burger', 'hot_dog'), 'amenity:fast_food', 'Fast food'),
    (('bar', 'pub', 'brewery', 'winery', 'cocktail_bar', 'sports_bar', 'wine_bar', 'nightclub', 'cantina'), 'amenity:bar', 'Bar'),
    (('restaurant', 'diner', 'taqueria', 'food_truck', 'eatery', 'steakhouse', 'pizzeria', 'seafood_restaurant'), 'amenity:restaurant', 'Restaurant'),
    (('gas_station', 'fuel', 'petrol_station'), 'amenity:fuel', 'Gas station'),
    (('ev_charging_station', 'charging_station'), 'amenity:charging_station', 'EV charging'),
    (('supermarket', 'grocery_store', 'grocery'), 'shop:supermarket', 'Supermarket'),
    (('convenience_store', 'convenience'), 'shop:convenience', 'Convenience store'),
    (('pharmacy', 'drugstore', 'chemist'), 'amenity:pharmacy', 'Pharmacy'),
    (('atm',), 'amenity:atm', 'ATM'),
    (('bank', 'credit_union'), 'amenity:bank', 'Bank'),
    (('hospital', 'emergency_room'), 'amenity:hospital', 'Hospital'),
    (('clinic', 'urgent_care', 'urgent_care_clinic', 'medical_center', 'doctor', 'doctors'), 'amenity:clinic', 'Clinic'),
    (('park', 'playground', 'state_park', 'national_park', 'dog_park'), 'leisure:park', 'Park'),
    (('motel',), 'tourism:motel', 'Motel'),
    (('hotel', 'resort', 'inn', 'bed_and_breakfast', 'guest_house', 'hostel'), 'tourism:hotel', 'Hotel'),
    (('parking', 'parking_lot', 'parking_garage'), 'amenity:parking', 'Parking'),
    (('bakery', 'panaderia'), 'shop:bakery', 'Bakery'),
    (('hardware_store', 'home_improvement_store', 'doityourself', 'hardware'), 'shop:hardware', 'Hardware store'),
    (('campground', 'campsite', 'camp_site', 'rv_park', 'caravan_site'), 'tourism:camp_site', 'Campground'),
    (('post_office',), 'amenity:post_office', 'Post office'),
    (('library',), 'amenity:library', 'Library'),
    (('toilets', 'public_toilet', 'restroom'), 'amenity:toilets', 'Restrooms'),
    (('ice_cream', 'ice_cream_shop', 'paleteria'), 'amenity:ice_cream', 'Ice cream'),
]


def pretty(v):
    v = (v or '').replace('_', ' ').strip()
    return v[:1].upper() + v[1:] if v else ''


def category(word):
    w = (word or '').lower()
    parts = set(w.split('_'))
    for keys, cat, kind in RULES:
        if w in keys or any(k in parts for k in keys if '_' not in k):
            return cat, kind
    if any(x in parts for x in ('store', 'shop', 'boutique', 'market', 'mall', 'retail', 'outlet')):
        return 'shop:' + w, pretty(w)
    return ('other:' + w, pretty(w)) if w else ('other:place', 'Place')


YES = re.compile(r'^(yes|wlan|free|designated|only)$', re.I)


def facts(tags):
    f = [pretty(c.strip()) for c in re.split(r'[;,]', tags.get('cuisine', '')) if c.strip()][:2]
    for k, word in (('takeaway', 'Takeout'), ('delivery', 'Delivery'), ('outdoor_seating', 'Outdoor seating'), ('internet_access', 'Wi-Fi'), ('wheelchair', 'Wheelchair accessible')):
        if YES.match(tags.get(k, '')):
            f.append(word)
    return ' · '.join(f[:4]) or None


# ---------- Overture
def overture_release():
    with urllib.request.urlopen('https://overturemaps-us-west-2.s3.us-west-2.amazonaws.com/?list-type=2&prefix=release/&delimiter=/', timeout=60) as r:
        xml = r.read()
    ns = {'s3': 'http://s3.amazonaws.com/doc/2006-03-01/'}
    rel = sorted(p.text.split('/')[1] for p in ET.fromstring(xml).findall('.//s3:CommonPrefixes/s3:Prefix', ns))
    rel = [r for r in rel if re.match(r'^\d{4}-\d{2}-\d{2}', r)]
    return rel[-1]


def load_overture(release, boxes):
    con = duckdb.connect()
    con.execute("SET memory_limit='6GB'; SET threads=4;")
    for ext in ('httpfs', 'spatial'):
        con.execute(f'INSTALL {ext}; LOAD {ext};')
    con.execute("SET s3_region='us-west-2';")
    where = ' OR '.join(f'(bbox.xmin BETWEEN {w} AND {e} AND bbox.ymin BETWEEN {s} AND {n})' for w, s, e, n in boxes)
    q = f"""
      SELECT id, names.primary AS name, basic_category AS basic, taxonomy.primary AS tax,
             websites[1] AS website, phones[1] AS phone, brand.names.primary AS brand, brand.wikidata AS brand_wd,
             addresses[1].freeform AS addr, addresses[1].locality AS city, addresses[1].region AS region, addresses[1].country AS cc,
             confidence AS conf, ST_X(geometry) AS lon, ST_Y(geometry) AS lat
      FROM read_parquet('s3://overturemaps-us-west-2/release/{release}/theme=places/type=place/*', hive_partitioning=1)
      WHERE ({where}) AND names.primary IS NOT NULL AND coalesce(confidence, 0) >= {MIN_CONF}
        AND coalesce(operating_status, 'open') = 'open'
    """
    log('reading Overture', release)
    cur = con.execute(q)
    cols = [d[0] for d in cur.description]
    out = []
    while True:   # in chunks, so only the trimmed places are held
        chunk = cur.fetchmany(100000)
        if not chunk:
            break
        for r in chunk:
            d = dict(zip(cols, r))
            cat, kind = category(d['basic'] or d['tax'])
            out.append({'id': 'ov:' + d['id'], 'name': d['name'], 'cat': cat, 'kind': kind, 'lat': round(d['lat'], 6), 'lon': round(d['lon'], 6),
                        'addr': d['addr'], 'city': d['city'], 'region': d['region'], 'cc': (d['cc'] or '').lower() or None,
                        'phone': d['phone'], 'website': d['website'], 'brand': d['brand'], 'src': 'overture', 'conf': round(d['conf'] or 0, 3)})
    con.close()
    log('Overture places:', len(out))
    return out


# ---------- OpenStreetMap
POI_KEYS = ('amenity', 'shop', 'tourism', 'leisure', 'place')
PLACE_KINDS = {'city': 'City', 'town': 'Town', 'village': 'Village', 'hamlet': 'Place', 'suburb': 'Neighbourhood', 'neighbourhood': 'Neighbourhood', 'quarter': 'Neighbourhood', 'locality': 'Place'}


def load_osm(urls, boxes):
    pois = []
    w, s_, e, n_ = min(b[0] for b in boxes), min(b[1] for b in boxes), max(b[2] for b in boxes), max(b[3] for b in boxes)
    for url in urls:
        name = url.rsplit('/', 1)[-1]
        kept = 'pois-' + name   # one extract can serve several regions (the whole US file for every US box): filtered once, kept
        if not os.path.exists(kept):
            log('downloading', name)
            subprocess.run(['curl', '-sSfL', '-o', name, url], check=True)
            subprocess.run(['osmium', 'tags-filter', name, *[f'nwr/{k}' for k in POI_KEYS], '-o', kept, '--overwrite'], check=True)
            os.remove(name)
        subprocess.run(['osmium', 'extract', '-b', f'{w},{s_},{e},{n_}', kept, '-o', 'pois.pbf', '--overwrite'], check=True)
        subprocess.run(['osmium', 'export', 'pois.pbf', '-f', 'geojsonseq', '-o', 'pois.geojsonseq', '--overwrite', '--add-unique-id=type_id',
                        '--geometry-types=point,polygon'], check=True)
        n = 0
        with open('pois.geojsonseq') as fh:
            for line in fh:
                line = line.lstrip('\x1e').strip()
                if not line:
                    continue
                f = json.loads(line)
                t = f.get('properties') or {}
                if not t.get('name') or not any(k in t for k in POI_KEYS):
                    continue
                g = f.get('geometry') or {}
                if g.get('type') == 'Point':
                    lon, lat = g['coordinates']
                else:
                    ring = (g.get('coordinates') or [[[]]])[0]
                    if g.get('type') == 'MultiPolygon':
                        ring = ring[0]
                    if not ring:
                        continue
                    lon, lat = sum(c[0] for c in ring) / len(ring), sum(c[1] for c in ring) / len(ring)
                if not inside(lon, lat, boxes):
                    continue
                key = next(k for k in POI_KEYS if k in t)
                val = t[key]
                if key == 'place':
                    if val not in PLACE_KINDS:
                        continue
                    cat, kind = 'place:' + val, PLACE_KINDS[val]
                else:
                    cat, kind = category(val)
                if cat.startswith('other:') and key != 'place':
                    cat, kind = f'{key}:{val}', pretty(val)
                street = ' '.join(x for x in (t.get('addr:housenumber'), t.get('addr:street')) if x)
                pois.append({'id': 'osm:' + str(f.get('id') or ''), 'name': t['name'], 'cat': cat, 'kind': kind, 'lat': round(lat, 6), 'lon': round(lon, 6),
                             'addr': street or None, 'city': t.get('addr:city'), 'phone': t.get('phone') or t.get('contact:phone'),
                             'website': t.get('website') or t.get('contact:website'), 'hours': t.get('opening_hours'), 'facts': facts(t),
                             'wikidata': t.get('wikidata'), 'wikipedia': ('en:' + t['wikipedia:en']) if t.get('wikipedia:en') else t.get('wikipedia'),
                             'brand': t.get('brand'), 'src': 'osm', 'conf': 0.99 if key == 'place' else 0.8})
                n += 1
        log(name, 'points of interest:', n)
    return pois


def merge(ov, osm):
    """OpenStreetMap details go onto the matching Overture place (same name, under 80 m apart); the rest are added."""
    cell = lambda lat, lon: (int(lat * 1000), int(lon * 1000))   # ~100 m squares
    grid = defaultdict(list)
    for p in ov:
        grid[cell(p['lat'], p['lon'])].append(p)
    matched = added = 0
    out = list(ov)
    for o in osm:
        if o['cat'].startswith('place:'):   # towns and neighbourhoods are never folded into a business that shares the name
            out.append(o)
            added += 1
            continue
        ci, cj = cell(o['lat'], o['lon'])
        best = None
        for di in (-1, 0, 1):
            for dj in (-1, 0, 1):
                for p in grid.get((ci + di, cj + dj), ()):
                    dlat, dlon = (p['lat'] - o['lat']) * 111000, (p['lon'] - o['lon']) * 111000 * 0.85
                    if dlat * dlat + dlon * dlon < 6400 and same_name(p['name'], o['name']):
                        best = p
                        break
        if best:
            for k in ('hours', 'facts', 'wikidata', 'wikipedia'):
                if o.get(k) and not best.get(k):
                    best[k] = o[k]
            for k in ('phone', 'website', 'addr', 'city'):
                if o.get(k) and not best.get(k):
                    best[k] = o[k]
            if best['cat'].startswith('other:') and not o['cat'].startswith('other:'):
                best['cat'], best['kind'] = o['cat'], o['kind']
            matched += 1
        else:
            out.append(o)
            added += 1
    log('OpenStreetMap: matched', matched, 'added', added)
    return out


CONTROL = re.compile(r'[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]')   # invisible control characters (a NUL makes the database refuse the whole batch)


def trim(v, n):
    if isinstance(v, str):
        v = CONTROL.sub('', v).strip()
        return v[:n] or None
    return v


EVERYDAY = {'amenity:restaurant', 'amenity:fast_food', 'amenity:cafe', 'amenity:bar', 'amenity:fuel', 'amenity:charging_station', 'shop:supermarket', 'shop:convenience',
            'amenity:pharmacy', 'amenity:bank', 'amenity:atm', 'amenity:hospital', 'amenity:clinic', 'leisure:park', 'tourism:hotel', 'tourism:motel', 'amenity:parking',
            'shop:bakery', 'shop:hardware', 'tourism:camp_site', 'amenity:toilets', 'amenity:ice_cream', 'amenity:post_office', 'amenity:library'}
RARELY = ('real_estate', 'legal', 'professional_service', 'home_service', 'technical_service', 'financial_service', 'business_to_business', 'b2b', 'industrial')


def score(p):
    """Which places to keep when the database cannot hold them all: likely searched for from a car, and well described"""
    c = p.get('cat') or ''
    s = p.get('conf') or 0
    if p.get('hours'): s += 0.25
    if p.get('src') == 'osm': s += 0.2
    if p.get('wikidata'): s += 0.1
    if c in EVERYDAY or c.startswith('place:'): s += 0.15
    if any(w in c for w in RARELY) and c not in ('amenity:bank', 'amenity:atm'): s -= 0.2
    return s


LENS = {'name': 160, 'addr': 200, 'city': 80, 'region': 80, 'phone': 40, 'website': 200, 'hours': 300, 'facts': 160, 'wikidata': 20, 'wikipedia': 160, 'brand': 80, 'kind': 60, 'cat': 80}


COLS = ['id', 'name', 'norm', 'more', 'cell', 'kind', 'cat', 'lat', 'lon', 'addr', 'city', 'region', 'cc', 'phone', 'website', 'hours', 'facts', 'wikidata', 'wikipedia', 'conf', 'brand']


def open_db():
    if os.path.exists(OUT_DB):
        os.remove(OUT_DB)
    db = sqlite3.connect(OUT_DB)
    db.executescript("""
      PRAGMA journal_mode = OFF; PRAGMA synchronous = OFF; PRAGMA page_size = 8192; PRAGMA cache_size = -400000;
      CREATE TABLE places (rid INTEGER PRIMARY KEY, id TEXT NOT NULL, name TEXT NOT NULL, norm TEXT NOT NULL, cell TEXT NOT NULL, kind TEXT, cat TEXT,
        lat REAL NOT NULL, lon REAL NOT NULL, addr TEXT, city TEXT, region TEXT, cc TEXT, phone TEXT, website TEXT, hours TEXT,
        facts TEXT, wikidata TEXT, wikipedia TEXT, conf REAL, more TEXT, brand TEXT);
      CREATE TABLE meta (k TEXT PRIMARY KEY, v TEXT);
    """)
    return db


def cell(lat, lon):
    """Half-degree square (about 55 km) as a word in the name index, so a name search can stay near the person
    without looking at every place of that name: c + 3 digits of latitude + 3 of longitude"""
    return 'c%03d%03d' % (min(359, int((lat + 90) * 2)), min(719, int((lon + 180) * 2)))


# Some source records lost the backslash of escaped accents ("Vxeda Rxe1pida" for "Vía Rápida"). Only strings with a
# code that has a digit (xe1 á, xe9 é, xf3 ó, xf1 ñ) are repaired, so English words like "fixed" stay as they are.
SURE = re.compile(r'(?<=[A-Za-z])x(?:e[19]|f[13]|c[19]|d[13])')
ANY = re.compile(r'(?<=[A-Za-z])x(e1|e9|ed|f3|fa|f1|fc|c1|c9|cd|d3|da|d1|dc)')


def fix_text(v):
    if isinstance(v, str) and SURE.search(v):
        return ANY.sub(lambda m: chr(int(m.group(1), 16)), v)
    return v


def more_words(r, name):
    """The brand and town of a place, folded, minus words already in its name: searched alongside the name, so
    "starbucks rosarito" or "oxxo" (a store named "Oxxo Popotla") find it. Kept short: the index grows with it."""
    have = set(fold(name).split())
    out = []
    for w in fold(' '.join(x for x in (r.get('brand'), r.get('city')) if x)).split():
        if w not in have and w not in out:
            out.append(w)
    return ' '.join(out) or None


def write(db, rows):
    """Adds one region's places; returns how many"""
    out = []
    for r in rows:
        r = {k: fix_text(v) for k, v in r.items()}
        name = r.get('name')
        if not name or r.get('lat') is None or r.get('lon') is None:
            continue
        out.append(tuple([r.get('id'), name, fold(name), more_words(r, name), cell(r['lat'], r['lon'])] + [r.get(k) for k in COLS[5:]]))
    db.executemany('INSERT INTO places (' + ','.join(COLS) + ') VALUES (' + ','.join('?' * len(COLS)) + ')', out)
    db.commit()
    return len(out)


def finish(db, summary):
    """The search indexes, built once all rows are in (much faster than keeping them up to date while loading)"""
    log('building the name index')
    db.executescript("""
      CREATE VIRTUAL TABLE names USING fts5(norm, more, cell, content='places', content_rowid='rid', tokenize='trigram');
      INSERT INTO names(rowid, norm, more, cell) SELECT rid, norm, coalesce(more, ''), cell FROM places;
      INSERT INTO names(names) VALUES ('optimize');
    """)
    log('counting chain names')   # names many places share, for spelling correction in search (places_server.correct)
    db.executescript("""
      CREATE TABLE chains (norm TEXT PRIMARY KEY, n INTEGER);
      INSERT INTO chains SELECT norm, count(*) n FROM places GROUP BY norm HAVING n >= 8 ORDER BY n DESC LIMIT 80000;
    """)
    log('building the location index')
    db.executescript("""
      CREATE VIRTUAL TABLE pos USING rtree(rid, minlat, maxlat, minlon, maxlon);
      INSERT INTO pos SELECT rid, lat, lat, lon, lon FROM places;
      CREATE INDEX places_cat ON places (cat);
      CREATE INDEX places_id ON places (id);
    """)
    db.execute('INSERT INTO meta VALUES (?, ?)', ('built', time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())))
    db.execute('INSERT INTO meta VALUES (?, ?)', ('summary', json.dumps(summary)))
    db.commit()
    log('compacting')
    db.execute('VACUUM')
    db.execute('ANALYZE')
    db.close()
    notice('place file', OUT_DB, round(os.path.getsize(OUT_DB) / 1e9, 2), 'GB')


def main():
    release = overture_release()
    db = open_db()
    total_w = sum(a[2] for a in AREAS)
    seen, loaded, summary = set(), 0, {}
    for name, box, share in AREAS:   # one region at a time: read, merge, write, then let go of it
        quota = int(MAX_ROWS * share / total_w)
        rows = merge(load_overture(release, [box]), load_osm(OSM_EXTRACTS.get(name, []), [box]))
        rows = [r for r in rows if not (r['id'] in seen or seen.add(r['id']))]   # boxes overlap at the border
        rows.sort(key=lambda p: -score(p))
        candidates = len(rows)
        rows = [{k: trim(v, LENS.get(k, 400)) for k, v in r.items() if v not in (None, '')} for r in rows[:quota]]
        stats = {'kept': len(rows), 'of': candidates, 'hours': sum(1 for r in rows if r.get('hours')), 'osm_only': sum(1 for r in rows if r.get('src') == 'osm')}
        stats['written'] = write(db, rows)
        loaded += stats['written']
        summary[name] = stats
        notice(name, stats)
        del rows
    if loaded < 1000:
        sys.exit('too few places: ' + str(loaded))
    summary['overture'] = release
    finish(db, summary)


if __name__ == '__main__':
    main()
