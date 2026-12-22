// Turns a sentence into a meaning vector with all-MiniLM-L6-v2 (Apache 2.0, from Hugging Face), on this device.
// Used by worker.js in the browser and by scripts/health-buddy/build.mjs.
const SPECIAL = { pad: 0, unk: 100, cls: 101, sep: 102 };

export function tokenizer(vocabText) { // BERT uncased WordPiece
  const vocab = new Map(vocabText.split("\n").map((t, i) => [t.trim(), i]));
  return (text, max = 128) => {
    const words = text.normalize("NFD").replace(/\p{Mn}/gu, "").toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/([\p{P}$+<=>^`|~])/gu, " $1 ").split(/\s+/).filter(Boolean);
    const ids = [SPECIAL.cls];
    for (const w of words) {
      const out = []; let i = 0;
      while (i < w.length) {
        let j = w.length, id;
        while (j > i && (id = vocab.get((i ? "##" : "") + w.slice(i, j))) === undefined) j--;
        if (j === i) { out.length = 0; out.push(SPECIAL.unk); break; }
        out.push(id); i = j;
      }
      ids.push(...out); if (ids.length >= max - 1) break;
    }
    return [...ids.slice(0, max - 1), SPECIAL.sep];
  };
}

export async function embedder(ort, model, vocabText) {
  const tok = tokenizer(vocabText), session = await ort.InferenceSession.create(model, { executionProviders: ["wasm"] });
  return async (text) => {
    const ids = tok(text), n = ids.length, t = (v) => new ort.Tensor("int64", BigInt64Array.from(v, BigInt), [1, n]);
    const r = await session.run({ input_ids: t(ids), attention_mask: t(ids.map(() => 1)), token_type_ids: t(ids.map(() => 0)) });
    const h = r.last_hidden_state.data, d = h.length / n, v = new Float32Array(d);
    for (let i = 0; i < h.length; i++) v[i % d] += h[i];
    const len = Math.hypot(...v); return v.map((x) => x / len);
  };
}

// Best topic for a message. Long messages are also read piece by piece, so one worrying sentence isn't averaged away.
const SAFETY = ["crisis", "urgent", "eating"];
export const LIMITS = { topic: 0.42, crisis: 0.5, urgent: 0.55, eating: 0.52 };
export function pieces(text) {
  const p = text.split(/[.!?;\n]+|,\s+|\s+(?:and|but|because)\s+/i).map((x) => x.trim()).filter((x) => x.split(/\s+/).length >= 3);
  return [...new Set([text, ...p])].slice(0, 12);
}
export async function understand(text, embed, topics) {
  const best = {};
  for (const [n, p] of pieces(text).entries()) {
    const v = await embed(p);
    for (const { id, vecs } of topics) {
      let s = 0; for (const e of vecs) { let dot = 0; for (let i = 0; i < v.length; i++) dot += v[i] * e[i]; if (dot > s) s = dot; }
      if (n && !SAFETY.includes(id)) s -= 0.04;
      if (!(best[id] >= s)) best[id] = s;
    }
  }
  const rank = Object.entries(best).sort((a, b) => b[1] - a[1]), calm = rank.find(([id]) => !SAFETY.includes(id));
  for (const id of SAFETY) if (best[id] >= LIMITS[id] && best[id] >= calm[1] - 0.02) return { id, score: best[id], near: [] };
  const others = rank.map(([id]) => id).filter((id) => !SAFETY.includes(id));
  return calm[1] >= LIMITS.topic ? { id: calm[0], score: calm[1], near: others.slice(1, 4) } : { id: null, score: calm[1], near: others.slice(0, 3) };
}
export const unpackTopics = (j) => Object.entries(j).map(([id, list]) => ({ id, vecs: list.map((b) => { const s = atob(b), v = new Float32Array(s.length); let n = 0; for (let i = 0; i < s.length; i++) { v[i] = (s.charCodeAt(i) << 24) >> 24; n += v[i] * v[i]; } n = Math.sqrt(n); return v.map((x) => x / n); }) }));
