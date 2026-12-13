// Directions with the app in the background (iPhone app): the page hands the turns ahead to the app's own voice
// (plan: the line, each turn's prompts and where each is said), says it is alive with each location, tells the app
// which prompts it said, and on coming back takes the ones the app said. A copy of the app's rules (VoicePlugin in
// AppDelegate.swift) runs on the plan here to check the prompts come at the right places.
import { chromium } from 'playwright-core';
import fs from 'fs';
const ROOT=new URL('../../',import.meta.url).pathname, CHROME=process.env.CHROME_PATH||'/opt/pw-browsers/chromium-1194/chrome-linux/chrome';
const html = fs.readFileSync(ROOT+'brinamaps/public/map/index.html','utf8');
function enc(coords){let o='',pl=0,pn=0;const e=v=>{v=v<0?~(v<<1):v<<1;let s='';while(v>=0x20){s+=String.fromCharCode((0x20|(v&0x1f))+63);v>>=5}return s+String.fromCharCode(v+63)};
 for(const [a,b] of coords){const A=Math.round(a*1e6),B=Math.round(b*1e6);o+=e(A-pl)+e(B-pn);pl=A;pn=B}return o}
const F=(id,name,lat,lon,v)=>({geometry:{coordinates:[lon,lat]},properties:{osm_type:'N',osm_id:id,name,osm_value:v,street:'Main St',city:'Chicago',state:'Illinois',country:'United States'}});
const A=[41.9,-87.7], shape=[]; for(let i=0;i<=10;i++) shape.push([A[0],A[1]+i*0.0012]); for(let i=1;i<=6;i++) shape.push([A[0]-i*0.0009,A[1]+10*0.0012]);
const corner=shape[10], errs=[], said=[], calls=[];
const trip={summary:{time:600,length:1.2},legs:[{shape:enc(shape),maneuvers:[
 {type:1,instruction:'Drive east on Oak Street.',verbal_succinct_transition_instruction:'Drive east.',street_names:['Oak Street'],begin_shape_index:0,end_shape_index:10,length:0.6,time:300},
 {type:10,instruction:'Turn right onto Pine Avenue.',verbal_succinct_transition_instruction:'Turn right.',verbal_pre_transition_instruction:'Turn right onto Pine Avenue.',street_names:['Pine Avenue'],sign:{exit_toward_elements:[{text:'Downtown'}]},begin_shape_index:10,end_shape_index:16,length:0.35,time:300},
 {type:4,instruction:'You have arrived at your destination.',verbal_succinct_transition_instruction:'You have arrived.',begin_shape_index:16,end_shape_index:16,length:0,time:0}]}]};
const b = await chromium.launch({executablePath:CHROME,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const ctx = await b.newContext({viewport:{width:390,height:800},permissions:['geolocation'],geolocation:{latitude:A[0],longitude:A[1]}});
await ctx.addInitScript(() => {
  window.__v = { plans: [], alive: 0, said: [], ends: 0, heardOut: [] }; let cb = null;
  window.__move = (lat, lon, speed) => cb && cb({ latitude: lat, longitude: lon, accuracy: 5, time: Date.now(), speed: speed == null ? 12 : speed, bearing: 90 });
  const BG = { addWatcher: (o, f) => { cb = f; setTimeout(() => f({ latitude: 41.9, longitude: -87.7, accuracy: 5, time: Date.now() }), 30); return Promise.resolve('w'); }, removeWatcher: () => Promise.resolve(), openSettings: () => Promise.resolve() };
  const V = { speak: () => Promise.resolve(), stop: () => Promise.resolve(), voices: () => Promise.resolve({ voices: [] }),
    plan: o => (window.__v.plans.push(JSON.parse(JSON.stringify(o))), Promise.resolve()), alive: () => (window.__v.alive++, Promise.resolve()),
    said: o => (window.__v.said.push(...o.keys), Promise.resolve()), heard: () => Promise.resolve({ keys: window.__v.heardOut.splice(0) }),
    endGuide: () => (window.__v.ends++, Promise.resolve()) };
  const generic = () => new Proxy({}, { get: () => () => Promise.resolve({}) });
  window.Capacitor = { isNativePlatform: () => true, Plugins: {}, registerPlugin: n => n === 'BackgroundGeolocation' ? BG : n === 'Voice' ? V : generic() };
});
const p = await ctx.newPage();
p.on('pageerror',e=>errs.push('PAGE '+e));
await p.route('**/*', async r=>{const u=r.request().url(), J=o=>r.fulfill({contentType:'application/json',body:JSON.stringify(o)});
  if(/\/api\/(fires|firms)\b/.test(u)) return r.fulfill({contentType:'application/json',body:JSON.stringify(/firms/.test(u)?{features:[]}:{at:Date.now(),per:{features:[]},loc:{features:[]}})});
  if(/\/api\/valhalla\/status/.test(u)) return J({ok:true,regions:{illinois:true}});   // the app asks its own route server first
  if(/\/api\/valhalla\/route/.test(u)) { if (globalThis.__offline) return r.abort(); return J({trip}); }
  if(/\/api\/(places|valhalla\/)/.test(u)) return r.fulfill({status:503,contentType:'application/json',body:'{}'});
  if(u.startsWith('http://localhost/map')) return r.fulfill({contentType:'text/html',body:html});
  if(u.includes('maplibre-gl.min.js')) return r.fulfill({contentType:'text/javascript',body:fs.readFileSync(ROOT+'node_modules/maplibre-gl/dist/maplibre-gl.js')});
  if(u.includes('maplibre-gl.min.css')) return r.fulfill({contentType:'text/css',body:fs.readFileSync(ROOT+'node_modules/maplibre-gl/dist/maplibre-gl.css')});
  if(u.includes('openfreemap')) return J({version:8,sources:{},layers:[{id:'background',type:'background',paint:{'background-color':'#eee'}}]});
  if(u.includes('api.tomtom.com/routing')) { calls.push('tomtom route key='+new URL(u).searchParams.get('key')); return J({routes:[{summary:{travelTimeInSeconds:1020,noTrafficTravelTimeInSeconds:600,trafficDelayInSeconds:400,lengthInMeters:2000}}]}); }
  if(u.includes('api.tomtom.com/traffic')) { if(!calls.includes('tomtom tiles')) calls.push('tomtom tiles'); return r.fulfill({status:200,contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==','base64')}); }
  if(u.includes('valhalla')) { if (globalThis.__offline) return r.abort(); return J({trip}); }
  if(u.includes('routing.openstreetmap.de')) { calls.push('lane lookup'); return J({code:'Ok',routes:[{legs:[{steps:[{intersections:[{location:[corner[1],corner[0]],lanes:[{valid:false,indications:['left']},{valid:false,indications:['straight']},{valid:true,indications:['straight','right']},{valid:true,indications:['right']}]}]}]}]}]}); }
  if(u.includes('nominatim')) return J([]);
  if(u.includes('photon')&&u.includes('/reverse')) { if(u.includes('amenity:bank')) { calls.push('landmark lookup'); return J({features:[F(31,'First Midwest',corner[0]+0.00005,corner[1]-0.00030,'bank'),F(32,'Taco Hut',corner[0]-0.0002,corner[1]+0.0003,'fast_food')]}); } return J({features: u.includes('osm_tag')?[]:[F(9,'Elm Street',41.9,-87.7)]}); }
  if(u.includes('photon')) return J({features: u.includes('bbox=')?[F(2,'Museum',shape[16][0],shape[16][1])]:[]});
  return r.abort();});
await p.goto('http://localhost/map'); await p.waitForTimeout(1600);
const check = (ok, msg) => { console.log((ok ? 'ok   ' : 'FAIL ') + msg); if (!ok) errs.push(msg); };
await p.evaluate(() => { prefs.voice = 'standard'; });
await p.evaluate(() => setPoint('to', { lat: 41.8946, lon: -87.688, label: 'Museum, Main St', name: 'Museum' }));
await p.waitForFunction(() => routes.length > 0, null, { timeout: 8000 }).catch(() => {});
await p.waitForTimeout(1200);
await p.click('#go'); await p.waitForTimeout(800);
await p.evaluate(([a, o]) => window.__move(a, o), shape[1]); await p.waitForTimeout(800);
const v1 = await p.evaluate(() => window.__v);
const plan = v1.plans[v1.plans.length - 1];
console.log('cues:', JSON.stringify(plan && plan.cues));
check(plan && plan.line.length >= 2 * 17 && plan.cues.length >= 2, 'a trip sends the line and the prompts to the app');
const turn = plan.cues.filter(c => /Pine Avenue/.test(c.text));
check(turn.length >= 1 && turn.every(c => plan.line[2 * c.idx] === +corner[0].toFixed(6) && plan.line[2 * c.idx + 1] === +corner[1].toFixed(6)), 'the turn prompts point at the corner');
check(turn.some(c => c.at < 200 && /^(In \d+ feet, )?turn right onto Pine Avenue/i.test(c.text)), 'the last prompt before the turn, about 10 s out');
check(plan.cues.some(c => /arrived/.test(c.text) && c.at === 25), 'arrival');
check(v1.alive > 0, 'the page reports it is alive with its locations');
check(plan.offText && plan.lang && plan.voice, 'off-route reminder, language and voice sent');

// The app's rules, as in AppDelegate.swift, run on this plan: the page has gone quiet, the app speaks
function sim(plan, path) {
  const line = []; for (let k = 0; k + 1 < plan.line.length; k += 2) line.push([plan.line[k], plan.line[k + 1]]);
  const R = 6371000, dist = (a, b) => { const x = (b[1] - a[1]) * Math.PI / 180 * Math.cos((a[0] + b[0]) / 2 * Math.PI / 180), y = (b[0] - a[0]) * Math.PI / 180; return R * Math.hypot(x, y); };
  const cum = [0]; for (let i = 1; i < line.length; i++) cum.push(cum[i - 1] + dist(line[i - 1], line[i]));
  const done = new Set(plan.said || []), out = []; let at = 0;
  for (const [lat, lon, spd] of path) {
    const mx = 111320 * Math.cos(lat * Math.PI / 180), my = 110540;
    let best = 1e9, along = 0, bi = at;
    for (let i = Math.max(0, at - 10); i <= Math.min(line.length - 2, at + 400); i++) {
      const ax = (line[i][1] - lon) * mx, ay = (line[i][0] - lat) * my, bx = (line[i + 1][1] - lon) * mx, by = (line[i + 1][0] - lat) * my;
      const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy, t = l2 > 0 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l2)) : 0, d = Math.hypot(ax + t * dx, ay + t * dy);
      if (d < best) { best = d; bi = i; along = cum[i] + t * (cum[i + 1] - cum[i]); }
    }
    at = bi;
    if (best > 60) continue;
    const next = plan.cues.find(c => cum[c.idx] > along + 5 && !done.has(c.key)); if (!next) continue;
    const toTurn = cum[next.idx] - along - spd * 1.5;
    const due = plan.cues.filter(c => c.idx === next.idx && !done.has(c.key) && toTurn <= c.at); if (!due.length) continue;
    const say = due.reduce((a, b) => a.at < b.at ? a : b);
    plan.cues.filter(c => c.idx === next.idx && c.at >= say.at).forEach(c => done.add(c.key));
    plan.cues.filter(c => cum[c.idx] <= along + 5).forEach(c => done.add(c.key));
    out.push(say.text);
  }
  return out;
}
const path = []; for (let i = 0; i < 10; i++) for (let f = 0; f < 1; f += 0.1) path.push([shape[i][0] + f * (shape[i + 1][0] - shape[i][0]), shape[i][1] + f * (shape[i + 1][1] - shape[i][1]), 12]);
for (let i = 10; i < 16; i++) for (let f = 0; f < 1; f += 0.1) path.push([shape[i][0] + f * (shape[i + 1][0] - shape[i][0]), shape[i][1] + f * (shape[i + 1][1] - shape[i][1]), 10]);
path.push([...shape[16], 0]);
const spoken = sim(JSON.parse(JSON.stringify(plan)), path);
console.log('app would say:', JSON.stringify(spoken));
check(spoken.filter(t => /Pine Avenue/.test(t)).length >= 1 && spoken.filter(t => /Pine Avenue/.test(t)).length <= 2, 'the app says the turn (once or twice: heads-up and last)');
check(spoken.indexOf(spoken.find(t => /Pine/.test(t))) < spoken.indexOf(spoken.find(t => /arrived/.test(t))) && /arrived/.test(spoken[spoken.length - 1]), 'in order, ending with the arrival');
const off = sim(JSON.parse(JSON.stringify(plan)), [[shape[3][0] + 0.003, shape[3][1], 12], [shape[3][0] + 0.003, shape[3][1] + 0.001, 12]]);
check(off.length === 0, 'off the route: no turn prompts');
// What the page says is passed on; what the app said is taken back
await p.evaluate(([a, o]) => window.__move(a, o), shape[9]); await p.waitForTimeout(1500);
const v2 = await p.evaluate(() => window.__v);
console.log('page said keys:', JSON.stringify(v2.said));
check(v2.said.some(k => /Turn right/.test(k) || /^b:/.test(k)), 'prompts the page says are passed to the app');
const k = turn[0].key;
await p.evaluate(k => { window.__v.heardOut.push(k); return guideHeard(); }, k);
check(await p.evaluate(k => !!nav.heard[k], k), 'back in the app: prompts the app said are marked heard');
// Voice off: the app stops; stop directions: the guide ends
const e0 = (await p.evaluate(() => window.__v)).ends;
await p.evaluate(() => $('mMute').onclick());
check((await p.evaluate(() => window.__v)).ends > e0, 'muted: the app\'s guide stops');
await p.evaluate(() => $('mMute').onclick());
const e1 = (await p.evaluate(() => window.__v)).ends;
await p.evaluate(() => endNav());
check((await p.evaluate(() => window.__v)).ends > e1, 'directions stopped: the guide ends');
console.log('errors', errs); await b.close(); if (errs.length) process.exit(1);
