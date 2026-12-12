// Local storage: your own data is copied to the map database and put back if fast storage is lost; trip piece lists
// live in the database; place squares kept on the phone are searched fast (and answer first when the server is
// slow); the map and places around your places are kept without asking; the last live border waits are shown,
// with their time, when there is no signal.
import { chromium } from 'playwright-core';
import fs from 'fs';
const ROOT = new URL('../../', import.meta.url).pathname, CHROME = process.env.CHROME_PATH || '/opt/pw-browsers/chromium-1194/chrome-linux/chrome';
const html = fs.readFileSync(ROOT + 'brinamaps/public/map/index.html', 'utf8');
const errs = [], check = (ok, msg) => { console.log((ok ? 'ok   ' : 'FAIL ') + msg); if (!ok) errs.push(msg); };
const b = await chromium.launch({ executablePath: CHROME, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, permissions: ['geolocation'], geolocation: { latitude: 32.37, longitude: -117.06 } });
const p = await ctx.newPage();
p.on('pageerror', e => errs.push('PAGE ' + e.message));
const TILE = { tile: '12/x/y', cols: ['id', 'name', 'kind', 'cat', 'lat', 'lon', 'city'], rows: [
  ['ov:smart', 'Smart Phone Shop', 'Phone', 'shop:mobile_phone', 32.3702, -117.0601, 'Rosarito'],
  ['ov:pho', 'Pho Saigon', 'Restaurant', 'amenity:restaurant', 32.371, -117.06, 'Rosarito'],
  ['ov:sb', 'Starbucks', 'Cafe', 'amenity:cafe', 32.36, -117.05, 'Rosarito']] };
let server = { slow: 0, border: true }, tileGets = 0, placeGets = 0;
const cbp = [{ border: 'Mexican Border', port_name: 'San Ysidro', crossing_name: '', port_number: '250401', port_status: 'Open',
  passenger_vehicle_lanes: { standard_lanes: { operational_status: 'delay', delay_minutes: '45', lanes_open: '20', update_time: 'At 7:00 am PST' } } }];
await p.route('**/*', async r => { const u = r.request().url(), J = o => r.fulfill({ contentType: 'application/json', body: JSON.stringify(o) });
  if (u.includes('bwt.cbp.gov')) return server.border ? J(cbp) : r.abort();
  if (/\/api\/border/.test(u)) return server.border ? J({ ports: [] }) : r.abort();
  if (u.includes('tiles.test')) { tileGets++; return r.fulfill({ contentType: 'application/x-protobuf', body: Buffer.alloc(100) }); }
  if (/\/api\/places\?v=2&tile=/.test(u)) { placeGets++; return J(TILE); }
  if (/\/api\/places\?v=2&q=/.test(u)) { if (server.slow) await new Promise(d => setTimeout(d, server.slow)); return J({ places: [{ id: 'ov:far', name: 'Pho Far Away', lat: 32.6, lon: -117.0 }] }); }
  if (/\/api\/places\?health/.test(u)) return J({ ok: true });
  if (/\/api\/(fires|firms)\b/.test(u)) return J(/firms/.test(u) ? { features: [] } : { at: Date.now(), per: { features: [] }, loc: { features: [] } });
  if (/\/api\/valhalla\/status/.test(u)) return J({ ok: false });
  if (/\/api\/(places|valhalla\/)/.test(u)) return r.fulfill({ status: 503, contentType: 'application/json', body: '{}' });
  if (u.startsWith('http://localhost/map')) return r.fulfill({ contentType: 'text/html', body: html });
  if (u.includes('maplibre-gl.min.js')) return r.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(ROOT + 'node_modules/maplibre-gl/dist/maplibre-gl.js') });
  if (u.includes('openfreemap')) return J({ version: 8, sources: {}, layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#eee' } }] });
  if (u.includes('photon') || u.includes('nominatim') || u.includes('/api/')) return J({ features: [] });
  return r.abort(); });
await p.goto('http://localhost/map'); await p.waitForTimeout(1500);

// 1. a second copy of your own data, put back when fast storage loses it
await p.evaluate(() => { saved.push({ lat: 32.36, lon: -117.05, label: 'Starbucks, Rosarito', name: 'Starbucks' }); store('map.saved', saved); });
await p.waitForTimeout(1500);
check(await p.evaluate(async () => JSON.parse(await meGet('map.saved')).length === 1), 'saving a place also copies it to the map database');
await p.evaluate(() => { localStorage.removeItem('map.saved'); });
await p.reload(); await p.waitForTimeout(2500);
check(await p.evaluate(() => saved.length === 1 && saved[0].name === 'Starbucks' && JSON.parse(localStorage.getItem('map.saved')).length === 1), 'lost from fast storage: put back from the database on the next start');

// 2. trip piece lists move to the database
await p.evaluate(() => localStorage.setItem('map.trips', JSON.stringify([{ at: 1, keys: ['t/1/2/3'] }])));
check(await p.evaluate(async () => (await tripsGet())[0].keys[0] === 't/1/2/3' && localStorage.getItem('map.trips') === null && (await meGet('map.trips')).length === 1), 'trip piece lists move from fast storage to the database');

// 3. place squares on the phone: searched by word starts and town, nearest among equals
await p.evaluate(async () => { const [x, y] = ptile(32.37, -117.06); await offSave('p/' + PZ + '/' + x + '/' + y, new TextEncoder().encode(JSON.stringify({ cols: ['id', 'name', 'kind', 'cat', 'lat', 'lon', 'city'], rows: [
  ['ov:smart', 'Smart Phone Shop', 'Phone', 'shop:mobile_phone', 32.3702, -117.0601, 'Rosarito'], ['ov:pho', 'Pho Saigon', 'Restaurant', 'amenity:restaurant', 32.371, -117.06, 'Rosarito'], ['ov:sb', 'Starbucks', 'Cafe', 'amenity:cafe', 32.36, -117.05, 'Rosarito']] })).buffer); placeTiles.clear(); });
const pho = await p.evaluate(async () => (await offlinePlaces('pho', [32.37, -117.06])).map(x => x.main));
check(pho[0] === 'Pho Saigon' && pho.includes('Smart Phone Shop'), 'phone search: a name starting with the word first (' + pho.join(', ') + ')');
check(await p.evaluate(async () => (await offlinePlaces('starbucks rosarito', [32.37, -117.06])).map(x => x.main).join() === 'Starbucks'), 'phone search: name plus town');
check(await p.evaluate(async () => (await offlinePlaces('rosarito', [32.37, -117.06])).length === 0), 'phone search: a town alone is not a place name');
const t0 = Date.now();
check(await p.evaluate(async () => { const t = performance.now(); for (let i = 0; i < 50; i++) await offlinePlaces('sta', [32.37, -117.06]); return (performance.now() - t) / 50 < 20; }), 'phone search is fast once read (under 20 ms a search)');
// slow server: the phone's places answer first; quick server: the server answers
server.slow = 3000;
const slow = await p.evaluate(async () => { const t = performance.now(); const r = await ownSearch('pho', [32.37, -117.06]); return { ms: performance.now() - t, first: r[0].main }; });
check(slow.first === 'Pho Saigon' && slow.ms < 2000, 'server slow (3 s): the phone answers in ' + Math.round(slow.ms) + ' ms');
server.slow = 0;
check(await p.evaluate(async () => (await ownSearch('pho', [32.37, -117.06]))[0].main === 'Pho Far Away'), 'server quick: the server answers');

// 4. around your places, kept without asking; removed when the place is removed
await p.evaluate(() => { OFF.tiles = 'https://tiles.test/{z}/{x}/{y}.pbf'; OFF.maxzoom = 14; places.home = { lat: 32.05, lon: -116.88, label: 'Home' }; saved = []; });
await p.evaluate(() => keepBubble(true));
const bub = await p.evaluate(async () => { const b = await meGet('map.bubble'); return { n: b.keys.length, p: b.keys.filter(k => k[0] === 'p').length, has: await idbDo('saved', 'readonly', s => s.getKey(b.keys[0])) !== undefined }; });
check(bub.n > 5 && bub.n < 40 && bub.p === 1 && bub.has && tileGets > 0 && placeGets > 0, 'Home: about ' + bub.n + ' map pieces and its place square kept');
const gets = tileGets;
await p.evaluate(() => keepBubble());
check(tileGets === gets, 'nothing fetched again while it is fresh');
await p.evaluate(() => { places.home = null; });
await p.evaluate(() => keepBubble(true)); await p.waitForTimeout(300);
check(await p.evaluate(async () => { const b = await meGet('map.bubble'); const [x, y] = ptile(32.05, -116.88); return b.keys.length === 0 && await idbDo('saved', 'readwrite', s => s.getKey('p/' + PZ + '/' + x + '/' + y)) === undefined; }), 'Home removed: its pieces are removed');
check(await p.evaluate(async () => { const [x, y] = ptile(32.37, -117.06); return await idbDo('saved', 'readonly', s => s.getKey('p/' + PZ + '/' + x + '/' + y)) !== undefined; }), 'pieces it did not add are left alone');

// 5. border: the last live waits, with their time, when there is no signal
const coordsRun = () => p.evaluate(async () => {
  const coords = []; for (let i = 0; i <= 200; i++) coords.push([32.44 + i * 0.001, -117.0291]);
  const bi = coords.findIndex(q => q[0] >= 32.5422);
  const rt = { coords, time: 1200, steps: [{ begin: 0, end: bi - 1, time: 600, length: 6 }, { begin: bi - 1, end: 200, time: 600, length: 6 }] };
  await checkBorder([rt]); return { wait: rt.border.wait, asOf: rt.border.asOf, rows: borderRows(rt).map(r => r.join(': ')) };
});
const live = await coordsRun();
check(live.wait === 45 && !live.asOf && !live.rows.some(r => /as of/.test(r)), 'live wait, no "as of"');
server.border = false; await p.evaluate(() => { borderData = null; });
const off = await coordsRun();
check(off.wait === 45 && off.asOf && off.rows.some(r => /^In line .*about 45 min \(as of .*, no signal\)$/.test(r)), 'no signal: the last live wait, with its time (' + off.rows.find(r => /In line/.test(r)) + ')');
await p.evaluate(async () => { const l = await meGet('border.last'); l.at -= 7 * 3600000; await meSet('border.last', l); borderData = null; });
check((await coordsRun()).wait == null, 'older than 6 hours: not shown');
console.log('errors', errs); await b.close(); if (errs.length) process.exit(1);
