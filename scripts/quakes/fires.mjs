// Builds the fire and volcano layers for sabrinapalmer.com/quakes.
//
// Fires: NASA FIRMS active-fire detections from one satellite (VIIRS on NOAA-20, 375 m), so counts are comparable
// from week to week. Each detection is either volcanic heat (within ~9 km of a Holocene volcano in the Smithsonian
// list, or flagged volcanic by FIRMS) or a fire. Fires are counted per 1° cell per week; volcanic heat per volcano per
// week. Low-confidence detections are dropped.
//
// A year of global detections is tens of millions of rows, so the work is incremental: per-day counts are kept in
// fires-cache.json.gz (published under the quakes-live tag, next to the output) and each run only fetches what's missing.
//   - Always: the keyless 7-day global file, which refreshes the last week.
//   - With FIRMS_KEY (a free FIRMS map key): fills older missing days through the area API, newest first, at most
//     MAX_BACKFILL_DAYS per run (the workflow allows a whole year, about 75 requests; after that only new days are missing).
//
// Env: OUT_DIR (default public/quakes; reads the previous cache and volcano list from there if present),
//      FIRMS_KEY, QUAKE_DAYS (365), MAX_BACKFILL_DAYS (60)

import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { gzipSync, gunzipSync } from 'node:zlib';
import { join } from 'node:path';

const OUT = process.env.OUT_DIR || 'public/quakes';
const KEY = (process.env.FIRMS_KEY || '').trim();
const DAYS = Number(process.env.QUAKE_DAYS || 365);
const MAX_BACKFILL = Number(process.env.MAX_BACKFILL_DAYS || 60);
const DAY = 864e5;
const FIRMS = 'https://firms.modaps.eosdis.nasa.gov';
const SEVEN_DAY = `${FIRMS}/data/active_fire/noaa-20-viirs-c2/csv/J1_VIIRS_C2_Global_7d.csv`;
const GVP = 'https://webservices.volcano.si.edu/geoserver/GVP-VOTW/ows?service=WFS&version=2.0.0&request=GetFeature' +
  '&typeName=GVP-VOTW:Smithsonian_VOTW_Holocene_Volcanoes&outputFormat=application%2Fjson';

mkdirSync(OUT, { recursive: true });
const end = new Date(Math.floor(Date.now() / DAY) * DAY);          // midnight UTC today; same window as the quakes
const start = new Date(end - DAYS * DAY);
const iso = (d) => new Date(d).toISOString().slice(0, 10);
const allDays = Array.from({ length: DAYS }, (_, i) => iso(+start + i * DAY));
const hide = (s) => (KEY ? String(s).split(KEY).join('<key>') : String(s));

async function getText(url, tries = 3, ms = 240000) {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(ms), headers: { 'User-Agent': 'sabrinapalmer.com quakes pipeline' } });
      const t = await r.text();
      if (!r.ok) throw new Error(`HTTP ${r.status}: ${t.slice(0, 120)}`);
      return t;
    } catch (e) {
      if (i >= tries) throw new Error(hide(`${url}: ${e.message}`));
      await new Promise((res) => setTimeout(res, 8000 * i));
    }
  }
}

// ---------- volcanoes ----------
let volc;
try {
  const fc = JSON.parse(await getText(GVP));
  const f = fc.features.filter((x) => x.geometry && x.properties);
  volc = { source: 'Smithsonian Institution Global Volcanism Program, Volcanoes of the World (Holocene)', num: [], name: [], country: [], lat: [], lon: [], elev: [], type: [], last: [] };
  for (const x of f) {
    const p = x.properties, [lon, lat] = x.geometry.coordinates;
    volc.num.push(p.Volcano_Number ?? null); volc.name.push(p.Volcano_Name); volc.country.push(p.Country || '');
    volc.lat.push(Math.round(lat * 1000) / 1000); volc.lon.push(Math.round(lon * 1000) / 1000);
    volc.elev.push(p.Elevation ?? null); volc.type.push(p.Primary_Volcano_Type || '');
    volc.last.push(p.Last_Eruption_Year ?? null);
  }
  if (volc.name.length < 1000) throw new Error(`only ${volc.name.length} volcanoes`);
  console.log(`volcanoes: ${volc.name.length}`);
} catch (e) {
  const prev = join(OUT, 'volcanoes.json');
  if (!existsSync(prev)) throw new Error(`volcano list unavailable and no previous copy: ${e.message}`);
  volc = JSON.parse(readFileSync(prev, 'utf8'));
  console.log(`volcano list fetch failed (${e.message}); kept previous ${volc.name.length}`);
}
writeFileSync(join(OUT, 'volcanoes.json'), JSON.stringify(volc));

// Volcano lookup on a 0.2° hash; a detection within ~9 km of a summit counts as volcanic heat.
const bucket = new Map();
const bkey = (la, lo) => `${Math.floor(la / 0.2)},${Math.floor(lo / 0.2)}`;
volc.lat.forEach((la, i) => { const k = bkey(la, volc.lon[i]); (bucket.get(k) || bucket.set(k, []).get(k)).push(i); });
function nearVolcano(la, lo) {
  const by = Math.floor(la / 0.2), bx = Math.floor(lo / 0.2), cos = Math.max(0.2, Math.cos((la * Math.PI) / 180));
  let best = -1, bd = 0.08 * 0.08;
  for (let y = by - 1; y <= by + 1; y++) for (let x = bx - 1; x <= bx + 1; x++) {
    for (const i of bucket.get(`${y},${x}`) || []) {
      const dy = la - volc.lat[i], dx = (lo - volc.lon[i]) * cos, d = dx * dx + dy * dy;
      if (d < bd) { bd = d; best = i; }
    }
  }
  return best;
}

// ---------- cache ----------
const cachePath = join(OUT, 'fires-cache.json.gz');
let cache = { v: 2, days: {} };
if (existsSync(cachePath)) {
  try { cache = JSON.parse(gunzipSync(readFileSync(cachePath))); } catch (e) { console.log(`cache unreadable, starting over: ${e.message}`); }
}
if ((cache.v || 1) < 2) {   // v1 caches have no static-source counts: refetch their archive (SP) days
  for (const [d, e] of Object.entries(cache.days)) if (e.src === 'SP') delete cache.days[d];
  cache.v = 2;
}
for (const d of Object.keys(cache.days)) if (d < allDays[0]) delete cache.days[d];   // keep a rolling year
console.log(`cache: ${Object.keys(cache.days).length} days`);

// CSV text -> { 'YYYY-MM-DD': { cells, volc, stat } }: fire counts per 1° cell, volcanic heat per volcano, and detections
// the archive labels as static land sources (gas flares, industry) per 1° cell
function aggregate(csv) {
  const out = {};
  let i = csv.indexOf('\n');
  const head = csv.slice(0, i).trim().split(',');
  const at = (k) => head.indexOf(k);
  const iLat = at('latitude'), iLon = at('longitude'), iD = at('acq_date'), iC = at('confidence'), iT = at('type');
  if (iLat < 0 || iD < 0) throw new Error(`unexpected CSV header: ${head.slice(0, 6).join(',')}`);
  let rows = 0, kept = 0;
  while (i < csv.length) {
    const j = csv.indexOf('\n', i + 1), line = csv.slice(i + 1, j < 0 ? csv.length : j); i = j < 0 ? csv.length : j;
    if (!line) continue;
    const c = line.split(','); rows++;
    if (/^l/i.test(c[iC] || '')) continue;                       // low confidence
    const type = iT >= 0 ? c[iT] : '';
    const la = +c[iLat], lo = +c[iLon], day = c[iD];
    if (!isFinite(la) || !isFinite(lo) || !day) continue;
    const o = out[day] || (out[day] = { cells: new Map(), volc: new Map(), stat: new Map() });
    const cell = (Math.min(179, Math.floor(la + 90))) * 360 + Math.min(359, Math.floor(lo + 180));
    if (type === '2' || type === '3') { o.stat.set(cell, (o.stat.get(cell) || 0) + 1); continue; }   // static land source / offshore
    const v = nearVolcano(la, lo);
    if (v >= 0) o.volc.set(v, (o.volc.get(v) || 0) + 1);
    else if (type !== '1') o.cells.set(cell, (o.cells.get(cell) || 0) + 1);
    kept++;
  }
  console.log(`  parsed ${rows} rows, kept ${kept}, days ${Object.keys(out).sort().join(' ')}`);
  return out;
}
function store(day, agg, src) {
  const c = [...agg.cells.entries()].sort((a, b) => a[0] - b[0]);
  const v = [...agg.volc.entries()].sort((a, b) => a[0] - b[0]);
  const st = [...(agg.stat || new Map()).entries()].sort((a, b) => a[0] - b[0]);
  cache.days[day] = { src, c: c.map((x) => x[0]), n: c.map((x) => x[1]), vi: v.map((x) => x[0]), vn: v.map((x) => x[1]), si: st.map((x) => x[0]), sn: st.map((x) => x[1]) };
}

// ---------- last 7 days, no key needed ----------
try {
  console.log('7-day global file');
  const agg = aggregate(await getText(SEVEN_DAY));
  const days = Object.keys(agg).sort();
  // The file is a rolling 7×24 h window: its first day is partial, and today is still filling in.
  for (const d of days.slice(1)) {
    if (d >= iso(end) || d < allDays[0]) continue;
    const had = cache.days[d];
    if (!had || had.src === '7d') store(d, agg[d], '7d');
  }
} catch (e) { console.log(`7-day file failed: ${hide(e.message)}`); }

// ---------- older days, with a key ----------
if (KEY) {
  let spMax = '', nrtMin = '9999';
  try {
    const av = await getText(`${FIRMS}/api/data_availability/csv/${KEY}/ALL`);
    for (const line of av.split('\n')) {
      const [id, , max] = line.split(',');
      if (id === 'VIIRS_NOAA20_SP') spMax = max;
      if (id === 'VIIRS_NOAA20_NRT') nrtMin = line.split(',')[1];
    }
    console.log(`availability: NOAA-20 SP to ${spMax}, NRT from ${nrtMin}`);
  } catch (e) { console.log(`availability check failed: ${hide(e.message)}`); }

  let waits = 0; const MAX_WAITS = Number(process.env.FIRMS_MAX_WAITS || 2);
  const missing = allDays.filter((d) => !cache.days[d] || cache.days[d].src === '7d').reverse();   // newest first
  let budget = MAX_BACKFILL;
  while (missing.length && budget > 0) {
    // up to 5 consecutive missing days per request (the API's limit)
    const srcOf = (d) => (spMax && d <= spMax ? 'VIIRS_NOAA20_SP' : 'VIIRS_NOAA20_NRT');
    const last = missing.shift(); const win = [last];
    while (win.length < 5 && missing.length && +new Date(missing[0]) === +new Date(win[win.length - 1]) - DAY && srcOf(missing[0]) === srcOf(last)) win.push(missing.shift());
    const first = win[win.length - 1];
    const src = srcOf(last);
    if (src.endsWith('NRT') && first < nrtMin) { console.log(`  no data source covers ${first}..${last}`); budget -= win.length; continue; }
    try {
      console.log(`${src} ${first}..${last}`);
      const agg = aggregate(await getText(`${FIRMS}/api/area/csv/${KEY}/${src}/world/${win.length}/${first}`, 1));
      for (const d of win) store(d, agg[d] || { cells: new Map(), volc: new Map(), stat: new Map() }, src.endsWith('SP') ? 'SP' : 'NRT');
      budget -= win.length;
    } catch (e) {
      console.log(`  failed: ${hide(e.message)}`);
      if (/transaction limit/i.test(e.message)) {
        // FIRMS counts requests per key over 10 minutes. Wait it out a few times, then leave the rest for tomorrow.
        if (++waits > MAX_WAITS) { console.log('  transaction limit again: stopping; the next run continues'); break; }
        missing.unshift(...win.reverse());
        console.log('  waiting 10 minutes for the FIRMS transaction limit to reset'); await new Promise((r) => setTimeout(r, 605000));
      } else budget -= win.length;
    }
  }
} else {
  console.log('No FIRMS_KEY: only the last 7 days are fetched. Add the secret to backfill the year.');
}

writeFileSync(cachePath, gzipSync(JSON.stringify(cache)));

// ---------- output for the page ----------
const weeks = Math.ceil(DAYS / 7);
const wc = Array.from({ length: weeks }, () => new Map()), wv = Array.from({ length: weeks }, () => new Map());
// In archive (SP) days NASA labels static land sources; compare them with that cell's fire detections on the same days.
const staticCount = new Map(), spFire = new Map();
for (const e of Object.values(cache.days)) {
  if (e.src !== 'SP') continue;
  (e.si || []).forEach((cell, j) => staticCount.set(cell, (staticCount.get(cell) || 0) + e.sn[j]));
  e.c.forEach((cell, j) => spFire.set(cell, (spFire.get(cell) || 0) + e.n[j]));
}
const daily = new Array(DAYS).fill(null), dailyVolc = new Array(DAYS).fill(null);
const cellWeekCounts = new Map();
allDays.forEach((d, k) => {
  const e = cache.days[d]; if (!e) return;
  const w = Math.floor(k / 7);
  let s = 0; e.c.forEach((cell, j) => { wc[w].set(cell, (wc[w].get(cell) || 0) + e.n[j]); s += e.n[j]; });
  let sv = 0; e.vi.forEach((v, j) => { wv[w].set(v, (wv[w].get(v) || 0) + e.vn[j]); sv += e.vn[j]; });
  daily[k] = s; dailyVolc[k] = sv;
});
const enc = (m, min) => {
  const e = [...m.entries()].filter((x) => x[1] >= min).sort((a, b) => a[0] - b[0]);
  let p = 0; return [e.map((x) => { const d = x[0] - p; p = x[0]; return d; }), e.map((x) => x[1])];
};
const weekHasData = (w) => allDays.slice(w * 7, w * 7 + 7).some((d) => cache.days[d]);
const coveredWeeks = wc.map((_, w) => weekHasData(w)), covered = coveredWeeks.filter(Boolean).length;
wc.forEach((m, w) => { if (!coveredWeeks[w]) return; for (const [cell, n] of m) (cellWeekCounts.get(cell) || cellWeekCounts.set(cell, []).get(cell)).push(n); });
// Steady heat (gas flares, industry) rather than fire seasons: cells where NASA's archive labels most heat (30+
// detections) as static land sources, plus cells hot in 90% of weeks whose weekly counts barely vary (fires rise and
// fall with the seasons). Near-real-time data has no such label, so this carries the archive's judgment forward.
const steady = new Set([...staticCount.entries()].filter(([cell, n]) => n >= 30 && n / (n + (spFire.get(cell) || 0)) >= 0.5).map((x) => x[0]));
if (covered >= 26) for (const [cell, arr] of cellWeekCounts) {
  if (arr.length < covered * 0.9) continue;
  const all = arr.concat(Array(covered - arr.length).fill(0)), m = all.reduce((a, b) => a + b, 0) / covered;
  const sd = Math.sqrt(all.reduce((a, b) => a + (b - m) ** 2, 0) / covered);
  if (sd / m < 0.5) steady.add(cell);
}
const persistent = [...steady].sort((a, b) => a - b);
const fires = {
  source: 'NASA FIRMS, VIIRS (NOAA-20) active fire detections, nominal and high confidence',
  generated: new Date().toISOString(), start: start.toISOString(), days: DAYS, weeks,
  daysWithData: allDays.filter((d) => cache.days[d]).length,
  firstDay: allDays.find((d) => cache.days[d]) || null,
  daily, dailyVolc,
  cells: wc.map((m) => enc(m, 2)), volc: wv.map((m) => enc(m, 1)), persistent,
};
writeFileSync(join(OUT, 'fires.json'), JSON.stringify(fires));
console.log(`wrote fires.json: ${fires.daysWithData}/${DAYS} days, ${(JSON.stringify(fires).length / 1e6).toFixed(2)} MB, ${persistent.length} steady cells`);
