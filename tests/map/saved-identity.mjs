// Saved places are one place whichever search found them (label text differs between services), renaming keeps
// them saved, duplicates from older versions are folded into one, and the place-list id is kept.
// Search: place-list results that matched on the town ("starbucks rosarito") stay with the matches, and names whose
// word starts with what was typed come before names that only contain it.
import { chromium } from 'playwright-core';
import fs from 'fs';
const ROOT = new URL('../../', import.meta.url).pathname, CHROME = process.env.CHROME_PATH || '/opt/pw-browsers/chromium-1194/chrome-linux/chrome';
const html = fs.readFileSync(ROOT + 'brinamaps/public/map/index.html', 'utf8');
const errs = [], check = (ok, msg) => { console.log((ok ? 'ok   ' : 'FAIL ') + msg); if (!ok) errs.push(msg); };
const b = await chromium.launch({ executablePath: CHROME, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, permissions: ['geolocation'], geolocation: { latitude: 32.37, longitude: -117.06 } });
const p = await ctx.newPage();
// two copies of one Starbucks saved by an older version (different labels, 20 m apart), and one other place
await p.addInitScript(() => { if (!sessionStorage.seeded) { sessionStorage.seeded = 1; localStorage.setItem('map.saved', JSON.stringify([
  { lat: 32.36, lon: -117.05, label: 'Starbucks, Blvd Benito Juárez 200', name: 'Starbucks' },
  { lat: 32.3601, lon: -117.0501, label: 'Starbucks, Rosarito, Baja California', name: 'Starbucks' },
  { lat: 32.40, lon: -117.00, label: 'The Home Depot, Tijuana', name: 'The Home Depot' }])); } });
p.on('pageerror', e => errs.push('PAGE ' + e.message));
const DB = [
  { id: 'ov:pho', name: 'Pho Saigon', kind: 'Restaurant', lat: 32.372, lon: -117.06, city: 'Rosarito' },
  { id: 'ov:smart', name: 'Smart Phone Shop', kind: 'Phone', lat: 32.3705, lon: -117.06 },
  { id: 'ov:sb', name: 'Starbucks', kind: 'Cafe', lat: 32.36, lon: -117.05, city: 'Rosarito' }];
await p.route('**/*', r => { const u = r.request().url(), J = o => r.fulfill({ contentType: 'application/json', body: JSON.stringify(o) });
  if (/\/api\/(fires|firms)\b/.test(u)) return J(/firms/.test(u) ? { features: [] } : { at: Date.now(), per: { features: [] }, loc: { features: [] } });
  if (/\/api\/valhalla\/status/.test(u)) return J({ ok: false });
  if (/\/api\/places\?health/.test(u)) return J({ ok: true });
  if (/\/api\/places\?v=2&q=/.test(u)) { const q = new URL(u).searchParams.get('q');
    return J({ places: q === 'pho' ? DB.slice(0, 2) : /starbucks/.test(q) ? [DB[2]] : [] }); }
  if (/\/api\/(places|valhalla\/)/.test(u)) return r.fulfill({ status: 503, contentType: 'application/json', body: '{}' });
  if (u.startsWith('http://localhost/map')) return r.fulfill({ contentType: 'text/html', body: html });
  if (u.includes('maplibre-gl.min.js')) return r.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(ROOT + 'node_modules/maplibre-gl/dist/maplibre-gl.js') });
  if (u.includes('openfreemap')) return J({ version: 8, sources: {}, layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#eee' } }] });
  if (u.includes('photon') || u.includes('nominatim') || u.includes('/api/')) return J({ features: [], places: [] });
  return r.abort(); });
await p.goto('http://localhost/map'); await p.waitForTimeout(1500);
check(await p.evaluate(() => saved.length === 2 && JSON.parse(localStorage.getItem('map.saved')).length === 2), 'two saved copies of one place become one');
// the same Starbucks as another search service labels it: shown as saved
check(await p.evaluate(() => isSaved({ lat: 32.36002, lon: -117.05001, label: 'Starbucks, Rosarito, BC' })), 'a place saved under one label shows as saved under another');
check(await p.evaluate(() => !isSaved({ lat: 32.36015, lon: -117.0501, label: 'Subway, Blvd Benito Juárez 198', name: 'Subway' })), 'the shop next door is not the saved place');
check(await p.evaluate(() => isSaved({ lat: 32.5, lon: -117.0, label: 'x', dbid: 'ov:a' }) === false), 'an unrelated place is not saved');
// heart: off then on keeps the place-list id; a second tap on the same place under another label removes it
await p.evaluate(() => { pts.to = { lat: 32.372, lon: -117.06, label: 'Pho Saigon, Rosarito', name: 'Pho Saigon', dbid: 'ov:pho', kind: 'Restaurant' }; $('save').click(); });
check(await p.evaluate(() => saved.some(s => s.dbid === 'ov:pho' && s.kind === 'Restaurant')), 'saving keeps the place-list id and kind');
await p.evaluate(() => { pts.to = { lat: 32.372, lon: -117.06, label: 'Pho Saigon, Blvd Juárez 10', name: 'Pho Saigon', dbid: 'ov:pho' }; syncSave(); });
check(await p.evaluate(() => $('save').classList.contains('on')), 'the heart is on for the same place found another way');
await p.evaluate(() => $('save').click());
check(await p.evaluate(() => !saved.some(s => s.dbid === 'ov:pho')), 'tapping it again removes it rather than saving a second copy');
// renaming a spot saved from the map keeps it saved
await p.evaluate(() => { placeFromSpot = async ll => ({ lat: ll.lat, lon: ll.lng, label: 'Calle Uno 5, La Salina', name: 'Calle Uno 5' }); });
await p.evaluate(() => saveSpot({ lat: 32.05, lng: -116.88 })); await p.waitForTimeout(300);
await p.evaluate(() => { document.querySelector('.pop input').value = "Mom's"; document.querySelector('.pop button.go').click(); });
check(await p.evaluate(() => isSaved({ lat: 32.05, lon: -116.88, label: 'Calle Uno 5, La Salina', name: 'Calle Uno 5' }) && saved.filter(s => s.name === "Mom's").length === 1), 'a renamed spot is still the same saved place');
await p.evaluate(() => saveSpot({ lat: 32.05, lng: -116.88 })); await p.waitForTimeout(300);
check(await p.evaluate(() => saved.filter(s => Math.abs(s.lat - 32.05) < 1e-4).length === 1 && document.querySelector('.pop input').value === "Mom's"), 'saving the same spot again offers to rename it instead of adding a copy');
await p.evaluate(() => { if (mapPop) { mapPop.remove(); mapPop = null; } });
// search order
await p.click('#to'); await p.fill('#to', 'pho'); await p.waitForTimeout(1800);
const pho = await p.$$eval('#suggest li .tx > span:first-child', e => e.map(x => x.textContent));
console.log('pho:', pho);
check(pho.indexOf('Pho Saigon') >= 0 && pho.indexOf('Pho Saigon') < pho.indexOf('Smart Phone Shop'), 'a name starting with the word comes before one that only contains it');
await p.fill('#to', 'starbucks rosarito'); await p.waitForTimeout(1800);
const sb = await p.$$eval('#suggest li .tx > span:first-child', e => e.map(x => x.textContent));
console.log('starbucks rosarito:', sb);
check(sb.includes('Starbucks'), 'a place-list match on name and town is listed');
console.log('errors', errs); await b.close(); if (errs.length) process.exit(1);
