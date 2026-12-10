// Utilidades vectoriales puras (sin dependencias), para poder probarlas y usarlas en chunking.
export function assertVector(vec, dim, label = 'vector') {
  if (!Array.isArray(vec) || vec.length !== dim) {
    throw new Error(`${label}: se esperaban ${dim} valores y llegaron ${vec?.length}`);
  }
  for (const v of vec) {
    if (typeof v !== 'number' || !Number.isFinite(v)) {
      throw new Error(`${label}: contiene valores no numéricos o no finitos`);
    }
  }
}

export function norm(vec) {
  let s = 0;
  for (const v of vec) s += v * v;
  return Math.sqrt(s);
}

export function l2Normalize(vec) {
  const n = norm(vec) || 1;
  return vec.map((v) => v / n);
}

export function cosine(a, b) {
  let dot = 0;
  for (let i = 0; i < a.length; i += 1) dot += a[i] * b[i];
  return dot / ((norm(a) || 1) * (norm(b) || 1));
}

export function mean(vectors) {
  const out = new Array(vectors[0].length).fill(0);
  for (const v of vectors) for (let i = 0; i < out.length; i += 1) out[i] += v[i];
  return out.map((x) => x / vectors.length);
}
