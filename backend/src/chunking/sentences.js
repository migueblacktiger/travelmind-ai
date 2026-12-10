// Segmentador de oraciones (es/en) sin dependencias. No corta en cada punto:
// respeta abreviaturas, iniciales, siglas con puntos (D.C., EE.UU.), decimales y listas "1.".
const ABBR = new Set([
  'dr', 'dra', 'sr', 'sra', 'srta', 'sres', 'ud', 'uds', 'vd', 'vds', 'av', 'avda', 'cll', 'cra', 'cl',
  'km', 'núm', 'num', 'pág', 'pag', 'pp', 'tel', 'vs', 'aprox', 'apdo', 'ej', 'mt', 'mts', 'prof', 'lic',
  'ing', 'arq', 'gral', 'cap', 'art', 'fig', 'vol', 'dto', 'dpto', 'sta', 'sto',
  'mr', 'mrs', 'ms', 'st', 'jr', 'inc', 'ltd', 'approx', 'esq', 'cf'
]);
const ACRONYM = /^(?:\p{L}{1,3}\.)+\p{L}{1,3}$/u; // D.C, EE.UU, U.S, a.m
const TERMINATOR = /[.!?…]+(?:["'”’»)\]]+)?(?=\s|$)/gu;
const CLOSERS_END = /["'”’»)\]]+$/u;
const NEXT_START = /[\p{Lu}\p{N}¿¡"“‘«(\[]/u;
const LAST_WORD = /([^\s"'“‘«(\[¿¡]+)$/u;

export function splitSentences(text) {
  const out = [];
  for (const rawPara of String(text).split(/\r?\n\s*\r?\n/)) {
    const para = rawPara.replace(/\s+/g, ' ').trim();
    if (!para) continue;
    let start = 0;
    for (const m of para.matchAll(TERMINATOR)) {
      const end = m.index + m[0].length;
      const core = m[0].replace(CLOSERS_END, '');
      const after = para.slice(end).trimStart()[0];
      let boundary;
      if (after === undefined) boundary = true;
      else if (/[!?]/.test(core)) boundary = true;
      else if (!NEXT_START.test(after)) boundary = false; // "etc. y", "aprox. 5", "sí… luego"
      else if (core === '.') {
        const w = (para.slice(0, m.index).match(LAST_WORD) || [])[1] || '';
        const soFar = para.slice(start, m.index).trim();
        const isListMarker = /^\d{1,2}$/.test(w) && soFar === w; // "1. Introducción"
        boundary = !(w && (isListMarker || ABBR.has(w.toLowerCase()) || /^\p{L}$/u.test(w) || ACRONYM.test(w)));
      } else boundary = true;
      if (boundary) {
        const s = para.slice(start, end).trim();
        if (s) out.push(s);
        start = end;
      }
    }
    const rest = para.slice(start).trim();
    if (rest) out.push(rest);
  }
  return out;
}
