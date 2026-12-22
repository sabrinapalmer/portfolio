// Precomputes the meaning vectors for topics.mjs into public/health/model/topics.json, then runs the check phrases.
import fs from "node:fs";
import { pathToFileURL } from "node:url";
import { embedder, understand, unpackTopics } from "../../public/health/embed.js";
import topics from "./topics.mjs";
import checks, { unseen } from "./checks.mjs";
const dir = new URL("../../public/health/model/", import.meta.url).pathname;
const ort = await import(pathToFileURL(dir + "ort.wasm.min.mjs"));
ort.env.wasm.numThreads = 1; ort.env.wasm.wasmBinary = fs.readFileSync(dir + "ort-wasm-simd-threaded.wasm"); ort.env.logLevel = "error";
const embed = await embedder(ort, Buffer.concat(fs.readdirSync(dir).filter((f) => f.includes(".part")).sort().map((f) => fs.readFileSync(dir + f))), fs.readFileSync(dir + "vocab.txt", "utf8"));
const out = {};
for (const [id, list] of Object.entries(topics)) { out[id] = []; for (const t of list) { const v = await embed(t), m = Math.max(...v.map(Math.abs)); out[id].push(Buffer.from(Int8Array.from(v, (x) => Math.round((x / m) * 127)).buffer).toString("base64")); } }
fs.writeFileSync(dir + "topics.json", JSON.stringify(out));
const T = unpackTopics(out);
for (const [name, set] of [["tuning", checks], ["unseen", unseen]]) {
let bad = 0, n = 0; const t0 = Date.now();
for (const [want, list] of Object.entries(set)) for (const t of list) {
  const r = await understand(t, embed, T), got = r.id || "none", safe = ["crisis", "urgent", "eating"]; n++;
  if (!want.split("|").includes(got)) { bad++; console.log(`${safe.includes(want) !== safe.includes(got) ? "SAFETY " : ""}wanted ${want}, got ${got} (${r.score.toFixed(2)}): ${t}`); }
}
console.log(`${name}: ${n - bad} of ${n} phrases right, ${Math.round((Date.now() - t0) / n)} ms each`);
}
