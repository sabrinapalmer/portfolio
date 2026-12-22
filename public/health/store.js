/* Shared data layer for Health Buddy and the pages that feed it (Workout today, others later).
   Data lives in this browser first. If the person connects Google, the same data is kept in one
   Google Doc in their own Drive. Nothing is stored on this site's server. See README, "Health Buddy". */
(function () {
  "use strict";

  // OAuth client ID (public by design, not a secret). Empty = the Google Docs option stays hidden.
  const GOOGLE_CLIENT_ID = "";
  const SCOPE = "https://www.googleapis.com/auth/drive.file"; // only files this app creates

  const K = { health: "sp-health-v1", workout: "sp-workout-v2", meta: "sp-health-meta", tok: "sp-health-token" };
  const listeners = new Set();
  const emit = (what) => listeners.forEach((f) => { try { f(what); } catch (e) { console.error(e); } });
  const read = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };

  /* ---------- dates ---------- */
  const pad = (n) => String(n).padStart(2, "0");
  const key = (d = new Date()) => { const x = new Date(d); return x.getFullYear() + "-" + pad(x.getMonth() + 1) + "-" + pad(x.getDate()); };
  const back = (n) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - n); return key(d); };
  const lastDays = (n) => Array.from({ length: n }, (_, i) => back(n - 1 - i));

  /* ---------- health data ---------- */
  const blank = () => ({ v: 1, profile: { t: 0, done: false }, days: {} });
  function health() { const h = read(K.health); return h && h.v === 1 ? Object.assign(blank(), h) : blank(); }
  function saveHealth(h) { const ok = write(K.health, h); emit("health"); queue(); return ok; }
  function setProfile(patch) { const h = health(); h.profile = Object.assign({}, h.profile, patch, { t: Date.now() }); return saveHealth(h); }
  function day(k = key()) { return health().days[k] || {}; }
  // The one call another page needs to add information: HB.log({stress:2}) or HB.log({...}, "2026-01-31")
  function log(patch, k = key()) { const h = health(); h.days[k] = Object.assign({}, h.days[k], patch, { t: Date.now() }); return saveHealth(h); }

  /* ---------- workout data (owned by /workout) ---------- */
  const workout = () => { const w = read(K.workout); return w && w.v === 2 ? w : null; };
  const wCore = (w) => { if (!w) return null; const { active, tab, theme, ...rest } = w; return rest; };
  let lastCore = JSON.stringify(wCore(workout()));
  function touchWorkout() { // called by /workout after each save; ignores tab switches and in-progress sets
    const now = JSON.stringify(wCore(workout()));
    if (now === lastCore) return;
    lastCore = now; const m = meta(); m.workoutT = Date.now(); write(K.meta, m); queue();
  }
  function addCardio(type, min) {
    const w = workout() || { v: 2 }; w.cardio = (w.cardio || []).concat({ d: new Date().toISOString(), type, min });
    write(K.workout, w); touchWorkout(); emit("workout");
  }
  function moves(k) { // everything that counted as movement on a day
    const w = workout(); if (!w) return []; const on = (x) => key(x.d) === k;
    return [
      ...(w.log || []).filter(on).map((l) => ({ kind: "strength", name: l.title, min: l.mins })),
      ...(w.cardio || []).filter(on).map((c) => ({ kind: "cardio", name: c.type, min: c.min })),
      ...(w.extras || []).filter(on).map((x) => ({ kind: "mobility", name: x.name, min: x.min })),
    ];
  }
  const moveMin = (k) => moves(k).reduce((n, m) => n + (m.min || 0), 0);

  /* ---------- scores: 0 to 1 per area over the last 7 days ---------- */
  const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
  const clamp = (x) => Math.max(0, Math.min(1, x));
  const sleepTarget = () => health().profile.sleepH || 7.5;
  const weekGoal = () => { const p = health().profile; return Math.max(60, (p.days || 3) * (p.minutes || 30)); };
  function dayScore(area, k, h = health()) {
    const d = h.days[k] || {};
    if (area === "sleep") return d.sleep == null ? null : clamp((d.sleep - 4) / (sleepTarget() - 4)) * 0.8 + (((d.sleepQ || 3) - 1) / 4) * 0.2;
    if (area === "move") { const m = moveMin(k); return m ? clamp(m / (h.profile.minutes || 30)) : null; }
    if (area === "food") { const f = d.food; return f ? mean([clamp((f.protein || 0) / 3), clamp((f.veg || 0) / 5), clamp((f.water || 0) / 6)]) : null; }
    if (area === "calm") { const c = (d.calm || []).length > 0; return d.stress == null && !c ? null : clamp((d.stress == null ? 0.6 : (5 - d.stress) / 4) + (c ? 0.25 : 0)); }
    if (area === "mind") return d.mood == null ? null : clamp((d.mood - 1) / 4 + ((d.journal || []).length ? 0.15 : 0));
    return null;
  }
  function score(area) {
    const h = health(), ks = lastDays(7), base = ((h.profile.now || {})[area] || 3) / 5;
    if (area === "move") { const m = ks.reduce((n, k) => n + moveMin(k), 0); return { v: m ? clamp(m / weekGoal()) : base * 0.6, real: m > 0 }; }
    const m = mean(ks.map((k) => dayScore(area, k, h)).filter((x) => x != null));
    return { v: m == null ? base : m, real: m != null };
  }

  /* ---------- which exercise fits right now ---------- */
  const ROUTINE = { walk: ["Brisk walk", 30], lowcardio: ["Low-impact cardio", 20], yogam: ["Morning yoga flow", 16], yogae: ["Evening wind-down yoga", 14], posture: ["Posture reset", 15], desk: ["Desk break: neck and shoulders", 6], hands: ["Hands-only self-massage", 9] };
  function hoursToBed(now = new Date()) {
    const b = health().profile.bed; if (!b) return 23 - (now.getHours() + now.getMinutes() / 60);
    const [H, M] = b.split(":").map(Number); let d = H + M / 60 - (now.getHours() + now.getMinutes() / 60); if (d < -6) d += 24; return d;
  }
  function recommendMove(now = new Date()) {
    const h = health(), p = h.profile, d = h.days[key(now)] || {}, w = workout();
    const r = (k, why) => ({ kind: "routine", key: k, name: ROUTINE[k][0], min: ROUTINE[k][1], why });
    const s = (light, why) => ({ kind: light ? "light" : "session", name: light ? "Light strength session" : "Strength session", min: (w && w.plan && w.profile && w.profile.minutes) || p.minutes || 30, why });
    const late = hoursToBed(now) < 2, tired = (d.sleep != null && d.sleep < 5.5) || (d.energy != null && d.energy <= 2), stressed = d.stress >= 4;
    const slept = d.sleep != null ? `You slept ${fmtH(d.sleep)}.` : "Your energy is low today.";
    const today = moves(key(now)), lifted = today.some((m) => m.kind === "strength");
    if (late) return r("yogae", "It's close to bedtime, so something slow that helps you settle.");
    if (d.hurt) return r("hands", "You said something hurts or you're sick. Keep it very gentle, or rest.");
    if (today.length) return r(lifted ? "hands" : "desk", "You already moved today. This is only to loosen up.");
    if (p.careful) return r(tired ? "yogam" : "walk", "Gentle options only, until a doctor has cleared you for harder exercise.");
    if (tired && stressed) return r("yogam", `${slept} Stress is high too, so gentle movement.`);
    const days = lastDays(7), lifts = days.filter((k) => moves(k).some((m) => m.kind === "strength")).length, yest = moves(back(1)).some((m) => m.kind === "strength");
    const due = lifts < (p.days || 3) && !yest;
    if (stressed) return r("walk", "Stress is high. A brisk walk usually takes the edge off.");
    if (due) return tired ? s(true, `${slept} Same exercises, fewer reps, and it won't count against your progress.`) : s(false, lifts ? `${lifts} of ${p.days || 3} strength days done in the last week.` : "No strength session in the last week.");
    return tired ? r("yogam", slept) : r(p.joints && p.joints.includes("knees") ? "lowcardio" : "walk", yest ? "You lifted yesterday, so cardio today while your muscles recover." : "Strength days are done. Cardio rounds out the week.");
  }
  const fmtH = (x) => { const H = Math.floor(x), M = Math.round((x - H) * 60); return M ? `${H} h ${M} min` : `${H} h`; };

  // Health Buddy intake answers -> /workout profile fields
  function workoutProfile() {
    const p = health().profile, g = p.goals || [];
    const goal = g.includes("strong") ? "strength" : g.includes("fat") && !p.noNumbers ? "lose" : "general";
    const days = { 1: [3], 2: [1, 4], 3: [1, 3, 5], 4: [1, 2, 4, 5], 5: [1, 2, 3, 5, 6] }[p.days || 3];
    return { goal, exp: p.exp || "new", days, minutes: [30, 45, 60].includes(p.minutes) ? p.minutes : 30, equip: p.equip || [], avoid: p.joints || [], bed: p.bed || "", lowImpact: !!p.careful };
  }

  /* ---------- Google Doc ---------- */
  const meta = () => read(K.meta) || {};
  let status = { state: "local", msg: "" };
  const setStatus = (state, msg = "") => { status = { state, msg }; emit("status"); };
  const token = () => { try { const t = JSON.parse(sessionStorage.getItem(K.tok)); return t && t.exp > Date.now() + 30000 ? t.v : null; } catch (e) { return null; } };
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  const b64 = (bytes) => { let s = ""; for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192)); return btoa(s); };
  async function pipe(data, stream) { return new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(stream)).arrayBuffer()); }
  const pack = async (o) => b64(await pipe(JSON.stringify(o), new CompressionStream("gzip")));
  const unpack = async (s) => JSON.parse(new TextDecoder().decode(await pipe(Uint8Array.from(atob(s), (c) => c.charCodeAt(0)), new DecompressionStream("gzip"))));

  function snapshot() { return { v: 1, health: health(), workout: wCore(workout()), workoutT: meta().workoutT || 0 }; }
  const GOALS = { sleep: "Sleep better", energy: "Have more energy", strong: "Get stronger", fat: "Lose fat", move: "Move more", eat: "Eat better", stress: "Feel less stressed", mood: "Steadier mood" };
  async function toHtml(s) {
    const p = s.health.profile, days = Object.keys(s.health.days).sort().reverse();
    const row = (c, t = "td") => `<tr>${c.map((x) => `<${t}>${esc(x)}</${t}>`).join("")}</tr>`;
    const five = (x) => (x == null ? "" : `${x}/5`);
    const mv = (k) => { const w = s.workout || {}, on = (x) => key(x.d) === k; return [...(w.log || []).filter(on).map((l) => `${l.title} ${l.mins} min`), ...(w.cardio || []).filter(on).map((c) => `${c.type} ${c.min} min`), ...(w.extras || []).filter(on).map((x) => `${x.name} ${x.min} min`)].join(", "); };
    const all = [...new Set([...days, ...((s.workout || {}).log || []).map((l) => key(l.d)), ...((s.workout || {}).cardio || []).map((c) => key(c.d)), ...((s.workout || {}).extras || []).map((c) => key(c.d))])].sort().reverse();
    const rows = all.slice(0, 180).map((k) => { const d = s.health.days[k] || {}, f = d.food; return row([k, d.sleep != null ? fmtH(d.sleep) : "", five(d.energy), five(d.mood), five(d.stress), mv(k), !f ? "" : f.simple ? [f.protein && "protein", f.veg && "fruit/veg", f.water && "water"].filter(Boolean).join(", ") : `protein ${f.protein || 0}, fruit/veg ${f.veg || 0}, water ${f.water || 0}`, (d.calm || []).map((c) => `${c.name} ${c.min} min`).join(", "), d.note || ""]); });
    const jr = days.filter((k) => (s.health.days[k].journal || []).length).slice(0, 180).map((k) => `<h3>${k}</h3>` + s.health.days[k].journal.map((j) => `<p><b>${esc(j.q)}</b><br>${esc(j.a).replace(/\n/g, "<br>")}</p>`).join(""));
    const data = (await pack(s)).match(/.{1,900}/g).map((x) => `<p style="font-size:6pt;color:#999999">${x}</p>`).join("");
    return `<html><body><h1>Health Buddy</h1><p>Written by sabrinapalmer.com/health. Read it, copy it or share it. Make changes in the app: edits typed here are replaced at the next save.</p>` +
      (p.done ? `<h2>Goals</h2><p>${(p.goals || []).map((g) => esc(GOALS[g] || g)).join(", ")}</p>` : "") +
      `<h2>Daily log</h2><table border="1">${row(["Date", "Sleep", "Energy", "Mood", "Stress", "Movement", "Food", "Calm", "Notes"], "th")}${rows.join("")}</table>` +
      (jr.length ? `<h2>Journal</h2>${jr.join("")}` : "") +
      `<h2>App data</h2><p>Health Buddy reads this part back. Don't edit below this line.</p><p>[[HB1</p>${data}<p>HB1]]</p></body></html>`;
  }
  async function fromText(t) {
    const m = /\[\[HB1([\s\S]*?)HB1\]\]/.exec(t); if (!m) return null;
    return unpack(m[1].replace(/[^A-Za-z0-9+/=]/g, ""));
  }

  const byKey = (a, b, f) => { const m = new Map(); [...(a || []), ...(b || [])].forEach((x) => m.set(f(x), x)); return [...m.values()].sort((x, y) => (x.d < y.d ? -1 : 1)); };
  function merge(L, R, syncedT) { // newest wins per day; workout history is only combined when both sides changed
    const out = { v: 1, health: blank(), workout: null, workoutT: Math.max(L.workoutT || 0, R.workoutT || 0) };
    out.health.profile = (R.health.profile.t || 0) > (L.health.profile.t || 0) ? R.health.profile : L.health.profile;
    out.health.days = Object.assign({}, R.health.days);
    for (const k in L.health.days) if (!out.health.days[k] || (L.health.days[k].t || 0) >= (out.health.days[k].t || 0)) out.health.days[k] = L.health.days[k];
    const lw = L.workout, rw = R.workout;
    if (!lw || !rw) out.workout = lw || rw;
    else if (syncedT != null && R.workoutT === syncedT) out.workout = lw;
    else if (syncedT != null && L.workoutT === syncedT) out.workout = rw;
    else {
      const n = (L.workoutT || 0) > (R.workoutT || 0) ? lw : rw, o = n === lw ? rw : lw, w = Object.assign({}, n);
      if (!w.plan) { w.plan = o.plan; if (o.plan) w.profile = o.profile; }
      ["log", "cardio", "extras"].forEach((f) => (w[f] = byKey(o[f], n[f], (x) => x.d)));
      w.weights = byKey(o.weights, n.weights, (x) => x.d.slice(0, 10)); out.workout = w;
    }
    return out;
  }
  function apply(s) {
    const changed = JSON.stringify(s) !== JSON.stringify(snapshot()); if (!changed) return;
    write(K.health, s.health);
    if (s.workout) { const cur = workout() || {}; write(K.workout, Object.assign({}, s.workout, { v: 2, active: cur.active || null, tab: cur.tab || "today", theme: cur.theme || "" })); lastCore = JSON.stringify(wCore(workout())); }
    const m = meta(); m.workoutT = s.workoutT; write(K.meta, m); emit("remote");
  }

  async function g(url, opt = {}) {
    const t = token(); if (!t) throw Object.assign(new Error("signed out"), { code: 401 });
    const r = await fetch(url, Object.assign({}, opt, { headers: Object.assign({ Authorization: "Bearer " + t }, opt.headers) }));
    if (r.status === 401) sessionStorage.removeItem(K.tok);
    if (!r.ok) throw Object.assign(new Error("Google said " + r.status), { code: r.status });
    return r;
  }
  const API = "https://www.googleapis.com/drive/v3", UP = "https://www.googleapis.com/upload/drive/v3";
  async function findDoc() {
    const q = encodeURIComponent("appProperties has { key='healthBuddy' and value='1' } and trashed=false");
    const j = await (await g(`${API}/files?q=${q}&orderBy=createdTime&fields=files(id)&pageSize=1`)).json(); return j.files && j.files[0] ? j.files[0].id : null;
  }
  async function createDoc(html) {
    const b = "hb" + Date.now(), body = `--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name: "Health Buddy", mimeType: "application/vnd.google-apps.document", appProperties: { healthBuddy: "1" } })}\r\n--${b}\r\nContent-Type: text/html; charset=UTF-8\r\n\r\n${html}\r\n--${b}--`;
    return (await (await g(`${UP}/files?uploadType=multipart&fields=id`, { method: "POST", headers: { "Content-Type": `multipart/related; boundary=${b}` }, body })).json()).id;
  }

  let busy = null, again = false, timer = null;
  function queue() { const m = meta(); if (!m.email) return; if (!m.dirty) { m.dirty = true; write(K.meta, m); } clearTimeout(timer); timer = setTimeout(sync, 3000); emit("status"); }
  function sync() {
    if (busy) { again = true; return busy; }
    busy = run().finally(() => { busy = null; if (again) { again = false; queue(); } }); return busy;
  }
  async function run() {
    if (!meta().email) return;
    if (!token()) { setStatus("expired"); return; }
    setStatus("saving");
    try {
      let m = meta(), id = await findDoc(), remote = null;
      if (id) {
        const text = await (await g(`${API}/files/${id}/export?mimeType=text/plain`)).text();
        remote = await fromText(text).catch(() => null);
        // Never overwrite a doc we can't read: someone may have edited the data block by hand.
        if (!remote) { setStatus("error", "The app data at the bottom of your doc was changed, so saving is paused. In Google Docs, use File, Version history to restore an earlier version."); return; }
      }
      const local = snapshot(), merged = remote ? merge(local, remote, m.fileId === id ? m.syncedT : null) : local;
      if (JSON.stringify(snapshot()) === JSON.stringify(local)) apply(merged); else again = true;
      if (!remote) id = await createDoc(await toHtml(merged));
      else if (JSON.stringify(merged) !== JSON.stringify(remote)) await g(`${UP}/files/${id}?uploadType=media`, { method: "PATCH", headers: { "Content-Type": "text/html; charset=UTF-8" }, body: await toHtml(merged) });
      m = meta(); Object.assign(m, { fileId: id, syncedT: merged.workoutT, dirty: again, last: Date.now() }); write(K.meta, m);
      setStatus("saved");
    } catch (e) {
      console.error(e);
      if (e.code === 401) setStatus("expired"); else setStatus("error", navigator.onLine === false ? "You're offline. Everything is kept in this browser and saved to your doc later." : "Couldn't reach Google Docs. Everything is still in this browser.");
    }
  }

  const gis = () => new Promise((ok, no) => {
    if (window.google && google.accounts && google.accounts.oauth2) return ok();
    const s = document.createElement("script"); s.src = "https://accounts.google.com/gsi/client"; s.onload = () => ok(); s.onerror = () => no(new Error("Google sign-in didn't load.")); document.head.appendChild(s);
  });
  async function connect() { // must be called from a click
    if (!GOOGLE_CLIENT_ID) return;
    try {
      await gis(); const m0 = meta();
      const t = await new Promise((ok, no) => google.accounts.oauth2.initTokenClient({
        client_id: GOOGLE_CLIENT_ID, scope: SCOPE, login_hint: m0.email || undefined,
        callback: (r) => (r.error ? no(new Error("Google sign-in was declined.")) : google.accounts.oauth2.hasGrantedAllScopes(r, SCOPE) ? ok(r) : no(new Error("Tick the Google Drive box when Google asks, so the doc can be created."))),
        error_callback: (e) => no(new Error(e.type === "popup_failed_to_open" ? "Your browser blocked the Google window. Allow pop-ups for this site and try again." : "The Google window was closed before finishing.")),
      }).requestAccessToken({ prompt: "" }));
      sessionStorage.setItem(K.tok, JSON.stringify({ v: t.access_token, exp: Date.now() + t.expires_in * 1000 }));
      const email = (await (await g(`${API}/about?fields=user(emailAddress)`)).json()).user.emailAddress;
      if (m0.email && m0.email !== email) { sessionStorage.removeItem(K.tok); setStatus("error", `This browser holds data for ${m0.email}. Sign in with that account, or erase this browser's copy first.`); return; }
      const m = meta(); m.email = email; write(K.meta, m); await sync();
    } catch (e) { setStatus("error", e.message); }
  }
  function forgetLocal() { clearTimeout(timer); again = false; [K.health, K.workout, K.meta].forEach((k) => localStorage.removeItem(k)); sessionStorage.removeItem(K.tok); lastCore = "null"; setStatus("local"); emit("remote"); }
  async function eraseAll() { // moves the doc to Drive trash, then clears this browser
    const m = meta();
    if (m.email) { if (!token()) { setStatus("expired"); return false; } if (busy) await busy; const id = await findDoc(); if (id) await g(`${API}/files/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: '{"trashed":true}' }); }
    forgetLocal(); return true;
  }

  function restore(s) { // from a backup file
    if (!s || s.v !== 1 || !s.health || s.health.v !== 1 || typeof s.health.days !== "object") return false;
    apply(merge(snapshot(), s, null)); queue(); return true;
  }

  window.addEventListener("storage", (e) => { if (e.key === K.health || e.key === K.workout) { lastCore = JSON.stringify(wCore(workout())); emit("remote"); } });
  if (meta().email) setTimeout(sync, 400);

  window.HB = {
    key, back, lastDays, fmtH, health, day, log, setProfile, workout, touchWorkout, addCardio, moves, moveMin, weekGoal, sleepTarget, dayScore, score, hoursToBed,
    recommendMove, workoutProfile, ROUTINE, GOALS, connect, sync, forgetLocal, eraseAll, restore, snapshot, meta, on: (f) => listeners.add(f), get status() { return status; }, googleReady: !!GOOGLE_CLIENT_ID,
    _test: { toHtml, fromText, merge },
  };
})();
