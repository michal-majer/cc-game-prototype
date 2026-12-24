/* FRONT — wątek budujący modele jednostek (patrz askModel w units3d.js).
   Dostaje [typ, strona, stopień], odsyła gołe tablice wierzchołków.          */
import { unitModel } from './units3d.js';
onmessage = e => {
  const [type, side, lv] = e.data, md = unitModel(type, side, lv), mv = [];
  const flat = g => { if (!g) return null; const at = Object.entries(g.attributes).map(([n, a]) => { mv.push(a.array.buffer); return [n, a.array, a.itemSize]; }); mv.push(g.index.array.buffer); return { at, ix: g.index.array }; };
  postMessage({ k: type + side + lv, lit: flat(md.lit), tur: flat(md.tur), piv: md.piv, tris: md.tris }, mv);
};
