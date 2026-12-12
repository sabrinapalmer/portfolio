// Builds public/quakes/data.json for the /quakes page from the USGS earthquake catalog (public domain, no key).
// Fetches the last 365 days of earthquakes of magnitude 2.5 and up, month by month (the API caps one query at
// 20,000 events), and packs them as parallel integer arrays so a year of quakes loads as one small file.
// Run: node scripts/quakes/build.mjs   (Node 18+; no dependencies)
// Env: QUAKE_DAYS (default 365), QUAKE_MIN_MAG (default 2.5), QUAKE_OUT (default public/quakes/data.json)

import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const DAYS = Number(process.env.QUAKE_DAYS || 365);
const MIN_MAG = Number(process.env.QUAKE_MIN_MAG || 2.5);
const OUT = process.env.QUAKE_OUT || 'public/quakes/data.json';
const API = 'https://earthquake.usgs.gov/fdsnws/event/1/query';
const DAY = 864e5;

const end = new Date(Math.floor(Date.now() / DAY) * DAY); // midnight UTC today: whole days only
const start = new Date(end - DAYS * DAY);

async function getJSON(url, tries = 4) {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': 'sabrinapalmer.com quakes pipeline' } });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return await r.json();
    } catch (e) {
      if (i >= tries) throw new Error(`${url}: ${e.message}`);
      await new Promise((res) => setTimeout(res, 5000 * i));
    }
  }
}

// Month-sized windows keep every query under the 20,000-event cap with room to spare.
const windows = [];
for (let a = new Date(start); a < end; ) {
  const b = new Date(Math.min(Date.UTC(a.getUTCFullYear(), a.getUTCMonth() + 1, 1), +end));
  windows.push([a, b]);
  a = b;
}

const byId = new Map();
for (const [a, b] of windows) {
  const q = new URLSearchParams({
    format: 'geojson', eventtype: 'earthquake', minmagnitude: String(MIN_MAG),
    starttime: a.toISOString(), endtime: b.toISOString(), orderby: 'time-asc', limit: '20000',
  });
  const fc = await getJSON(`${API}?${q}`);
  if (fc.features.length >= 20000) throw new Error(`window ${a.toISOString()} hit the 20,000 cap; use shorter windows`);
  for (const f of fc.features) byId.set(f.id, f); // a quake on a window edge can appear twice
  console.log(`${a.toISOString().slice(0, 10)} → ${b.toISOString().slice(0, 10)}: ${fc.features.length}`);
}

const quakes = [...byId.values()]
  .filter((f) => f.properties.mag != null && f.geometry?.coordinates)
  .sort((x, y) => x.properties.time - y.properties.time);

// Columnar, integer-packed: minutes since start, lat/lon ×100, depth km, magnitude ×10.
const t = [], lat = [], lon = [], depth = [], mag = [];
const named = {}; // index -> [place, USGS event id], for quakes of magnitude 5 and up (tooltips and the top list)
quakes.forEach((f, i) => {
  const [x, y, z] = f.geometry.coordinates;
  const m = f.properties.mag;
  t.push(Math.round((f.properties.time - start) / 6e4));
  lon.push(Math.round(x * 100));
  lat.push(Math.round(y * 100));
  depth.push(Math.max(0, Math.round(z ?? 0)));
  mag.push(Math.round(m * 10));
  if (m >= 5) named[i] = [f.properties.place || 'Unnamed location', f.id];
});

const n = quakes.length;
if (n < DAYS * 15) throw new Error(`only ${n} quakes for ${DAYS} days; refusing to publish a thin file`);

const data = {
  source: 'U.S. Geological Survey, Earthquake Hazards Program (ComCat)',
  sourceUrl: 'https://earthquake.usgs.gov/earthquakes/search/',
  generated: new Date().toISOString(),
  start: start.toISOString(), end: end.toISOString(), minMag: MIN_MAG, count: n,
  t, lat, lon, depth, mag, named,
};
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, JSON.stringify(data));
console.log(`wrote ${OUT}: ${n} quakes, ${Object.keys(named).length} named, ${(JSON.stringify(data).length / 1e6).toFixed(2)} MB`);
