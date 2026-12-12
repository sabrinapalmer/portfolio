// Border waits: the route always counts the live wait. When planning, the usual waits (recorded by BrinaMaps'
// server) only add a suggestion to leave later when that usually meets a much shorter line. No forecast: no suggestion.
import { chromium } from 'playwright-core';
import fs from 'fs';
const ROOT = new URL('../../', import.meta.url).pathname, CHROME = process.env.CHROME_PATH || '/opt/pw-browsers/chromium-1194/chrome-linux/chrome';
const html = fs.readFileSync(ROOT + 'brinamaps/public/map/index.html', 'utf8');
const errs = [], check = (ok, msg) => { console.log((ok ? 'ok   ' : 'FAIL ') + msg); if (!ok) errs.push(msg); };
const b = await chromium.launch({ executablePath: CHROME, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, permissions: ['geolocation'], geolocation: { latitude: 32.40, longitude: -117.03 } })).newPage();
p.on('pageerror', e => errs.push('PAGE ' + e.message));
let forecastOn = true;
const usual = Array.from({ length: 33 }, (_, i) => i < 4 ? 90 : 25);   // 90 minutes for the next hour, then 25
const cbp = [{ border: 'Mexican Border', port_name: 'San Ysidro', crossing_name: '', port_number: '250401', port_status: 'Open',
  passenger_vehicle_lanes: { standard_lanes: { operational_status: 'delay', delay_minutes: '100', lanes_open: '20', update_time: 'At 6:00 am PST' } } }];
await p.route('**/*', r => { const u = r.request().url(), J = o => r.fulfill({ contentType: 'application/json', body: JSON.stringify(o) });
  if (u.includes('bwt.cbp.gov')) return J(cbp);
  if (/\/api\/border\?forecast=1/.test(u)) return forecastOn ? J({ at: Math.floor(Date.now() / 1000), step: 15, days: 21, ports: { 250401: { standard: usual } } }) : r.fulfill({ status: 502, body: '{}' });
  if (/\/api\/(fires|firms)\b/.test(u)) return J(/firms/.test(u) ? { features: [] } : { at: Date.now(), per: { features: [] }, loc: { features: [] } });
  if (/\/api\/valhalla\/status/.test(u)) return J({ ok: false });
  if (/\/api\/(places|valhalla\/)/.test(u)) return r.fulfill({ status: 503, contentType: 'application/json', body: '{}' });
  if (u.startsWith('http://localhost/map')) return r.fulfill({ contentType: 'text/html', body: html });
  if (u.includes('maplibre-gl.min.js')) return r.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(ROOT + 'node_modules/maplibre-gl/dist/maplibre-gl.js') });
  if (u.includes('openfreemap')) return J({ version: 8, sources: {}, layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#eee' } }] });
  if (u.includes('photon') || u.includes('nominatim') || u.includes('/api/')) return J({ features: [] });
  return r.abort(); });
await p.goto('http://localhost/map'); await p.waitForTimeout(1500);
// A route north through San Ysidro: `before` seconds of driving to the line, then 10 minutes past it
const run = (before) => p.evaluate(async before => {
  const coords = []; for (let i = 0; i <= 200; i++) coords.push([32.44 + i * 0.001, -117.0291]);
  const bi = coords.findIndex(q => q[0] >= 32.5422);
  const rt = { coords, time: before + 600, steps: [
    { begin: 0, end: bi - 1, time: before, length: 6, instruction: 'Drive north.' },
    { begin: bi - 1, end: 200, time: 600, length: 6, instruction: 'Cross into the US.' }] };
  borderData = null; borderUsual = null;
  await checkBorder([rt]);
  const x = rt.border;
  return { eta: x.eta, wait: x.wait, leave: x.leave, rows: borderRows(rt).map(r => r.join(': ')) };
}, before);
const far = await run(5400);   // 1.5 hours away: the rush will be over when you get there
console.log(far);
check(far.wait === 100 && far.rows.some(r => /^In line \(Regular lane\): about 1 h 40 min$/.test(r)), 'the route counts the live wait (100 min), not a guess');
check(!far.leave, 'no later start offered when leaving now already reaches the line after the rush');
const soon = await run(1800);   // 30 minutes away: still in the rush
console.log(soon);
check(soon.wait === 100, 'live wait counted');
check(soon.leave && soon.leave.d === 30 && soon.leave.wait === 31 && soon.rows.some(r => /^Leave at .*: usually about 31 min in line$/.test(r)), 'a start 30 minutes later, reaching the line as the rush ends, is suggested as "usually"');
forecastOn = false;
const none = await run(1800);
check(none.wait === 100 && !none.leave && !none.rows.some(r => /^Leave at/.test(r)), 'no forecast yet: live wait only, no suggestion');
await p.evaluate(() => { nav = { crossed: null }; }); forecastOn = true;
const driving = await run(1800);
check(driving.wait === 100 && !driving.leave, 'while driving: live wait only, no suggestion');
console.log('errors', errs); await b.close(); if (errs.length) process.exit(1);
