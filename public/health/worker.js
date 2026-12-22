// Runs the language model off the main thread. Messages stay in this browser: the only requests made here fetch the model.
import * as ort from "./model/ort.wasm.min.mjs";
import { embedder, understand, unpackTopics } from "./embed.js";
const CACHE = "health-buddy-model-1", at = (f) => new URL("./model/" + f, import.meta.url).href;

// Each file is kept in the browser's cache storage, so it downloads once.
async function get(file) {
  let store = null; try { store = await caches.open(CACHE); const hit = await store.match(at(file)); if (hit) return hit.arrayBuffer(); } catch { /* private mode */ }
  const r = await fetch(at(file)); if (!r.ok) throw new Error("download " + r.status);
  const blob = await r.blob(); try { await store?.put(at(file), new Response(blob)); } catch { /* storage full */ }
  return blob.arrayBuffer();
}
// The model comes in 1 MB pieces, so leaving the page or losing the connection only costs the current piece.
const PARTS = 23;
async function getModel() {
  const out = []; for (let i = 0; i < PARTS; i++) { let b; for (let t = 0; !b; t++) try { b = await get("minilm-l6-v2-q8.part" + String(i).padStart(2, "0")); } catch (e) { if (t > 1) throw e; await new Promise((ok) => setTimeout(ok, 3000)); } out.push(b); postMessage({ progress: (i + 1) / PARTS }); }
  return new Blob(out).arrayBuffer();
}
const text = (b) => new TextDecoder().decode(b);
const ready = (async () => {
  const [wasm, model, vocab, topics] = await Promise.all([get("ort-wasm-simd-threaded.wasm"), getModel(), get("vocab.txt"), fetch(at("topics.json")).then((r) => r.json())]);
  ort.env.wasm.numThreads = 1; ort.env.wasm.wasmBinary = wasm; ort.env.wasm.wasmPaths = { mjs: at("ort-wasm-simd-threaded.mjs") }; ort.env.logLevel = "error";
  const embed = await embedder(ort, model, text(vocab)), t = unpackTopics(topics); postMessage({ ready: true });
  return (m) => understand(m, embed, t);
})();
ready.catch((e) => postMessage({ failed: String(e.message || e) }));
onmessage = async (e) => { try { postMessage({ id: e.data.id, result: await (await ready)(e.data.text) }); } catch { postMessage({ id: e.data.id, result: null }); } };
