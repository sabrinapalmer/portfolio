// Runs the language model off the main thread. Messages stay in this browser: the only requests made here fetch the model.
import * as ort from "./model/ort.wasm.min.mjs";
import { embedder, understand, unpackTopics } from "./embed.js";
const CACHE = "health-buddy-model-1", at = (f) => new URL("./model/" + f, import.meta.url).href;

async function get(file, total) { // kept in the browser's cache storage, so it downloads once
  let store = null; try { store = await caches.open(CACHE); const hit = await store.match(at(file)); if (hit) return hit.arrayBuffer(); } catch { /* private mode */ }
  const r = await fetch(at(file)); if (!r.ok) throw new Error("download " + r.status);
  const parts = []; let n = 0, last = 0;
  for (const rd = r.body.getReader(); ;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; if (total && n - last > total / 50) { last = n; postMessage({ progress: Math.min(1, n / total) }); } }
  const blob = new Blob(parts); try { await store?.put(at(file), new Response(blob)); } catch { /* storage full */ }
  return blob.arrayBuffer();
}
const text = (b) => new TextDecoder().decode(b);
const ready = (async () => {
  const [wasm, model, vocab, topics] = await Promise.all([get("ort-wasm-simd-threaded.wasm"), get("minilm-l6-v2-q8.onnx", 22972370), get("vocab.txt"), fetch(at("topics.json")).then((r) => r.json())]);
  ort.env.wasm.numThreads = 1; ort.env.wasm.wasmBinary = wasm; ort.env.wasm.wasmPaths = { mjs: at("ort-wasm-simd-threaded.mjs") }; ort.env.logLevel = "error";
  const embed = await embedder(ort, model, text(vocab)), t = unpackTopics(topics); postMessage({ ready: true });
  return (m) => understand(m, embed, t);
})();
ready.catch((e) => postMessage({ failed: String(e.message || e) }));
onmessage = async (e) => { try { postMessage({ id: e.data.id, result: await (await ready)(e.data.text) }); } catch { postMessage({ id: e.data.id, result: null }); } };
