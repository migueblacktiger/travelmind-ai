import { Double } from 'mongodb';

export { assertVector, norm, l2Normalize, cosine, mean } from './math.js';

/**
 * Envuelve cada valor en BSON Double. Sin esto, el driver serializa como Int32 los
 * números enteros exactos (0, 1, -1) y el validador estricto ($jsonSchema bsonType 'double')
 * rechaza el documento.
 */
export function toDoubles(vec) {
  return Array.from(vec, (v) => new Double(v));
}
