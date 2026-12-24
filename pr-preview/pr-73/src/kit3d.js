/* =========================================================================
   FRONT — WARSZTAT MODELI JEDNOSTEK

   Budynki stoją z klocków (MB w mesh3d.js), bo ich siłą jest skala. Jednostkę
   gracz ogląda z bliska i w ruchu, więc jej bryły powstają inaczej:

     hull   — z garści punktów robi wypukłą bryłę i FAZUJE jej krawędzie.
              Wierzchołek ściany niesie normalną tej ściany, więc faza płynnie
              łączy sąsiednie płaszczyzny i łapie światło jak zaoblona blacha,
     lathe  — bryła toczona z profilu (lufy, koła, kopuły, dysze),
     sweep  — przekrój superelipsy ciągnięty po ścieżce (pancerz piechura,
              kończyny, przewody),
     belt   — gąsienica: ogniwa na obwodzie kół. Każdy wierzchołek zna drogę
              do NASTĘPNEGO ogniwa, więc pas jedzie w shaderze bez końca.

   Wierzchołek poza położeniem, normalną i barwą niesie:
     aE — (u, v) w jednostkach świata, przetarcie krawędzi, numer kalkomanii,
     aS — szorstkość, metal, płyty (ujemne = świeci), AO,
     aA — część ruchoma: rodzaj i trzy liczby (patrz POSE w surface3d.js).

   AO (cień zakamarków) jest WYPIEKANE raz, przy budowie modelu: bryła trafia
   do siatki sześcianów, a z każdego wierzchołka idą promienie.

   Każdy model ma trzy stopnie szczegółu (lv): 2 — pełny, z fazami, nitami
   i przewodami; 1 — lekki, na zwykłe oddalenie; 0 — sama sylwetka dla słabego
   sprzętu: drobiazgi znikają, a toczenie i przekroje mają mało boków.
   ========================================================================= */

import * as THREE from '../vendor/three.module.min.js';

// [szorstkość, metal, płyty]; płyty < 0 → świeci (moc = wartość bezwzględna)
export const MT = {
  paint: [0.46, 0.34, 0.75], satin: [0.34, 0.42, 0.45], trim: [0.30, 0.82, 0.2], steel: [0.36, 0.92, 0.15], gun: [0.40, 0.80, 0.1],
  dark: [0.62, 0.45, 0.2], rubber: [0.88, 0.02, 0], cloth: [0.95, 0, 0], glass: [0.06, 0.55, 0], glow: [0.5, 0, -1.7], hot: [0.5, 0, -2.8], ore: [0.16, 0.1, -0.55],
};
const _c = new THREE.Color(), CC = new Map();
const rgb = h => { let v = CC.get(h); if (!v){ _c.set(h); CC.set(h, v = [_c.r, _c.g, _c.b]); } return v; };
const sub = (a, b) => [a[0]-b[0], a[1]-b[1], a[2]-b[2]], add = (a, b, k = 1) => [a[0]+b[0]*k, a[1]+b[1]*k, a[2]+b[2]*k];
const dot = (a, b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2], cross = (a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
const len = a => Math.hypot(a[0], a[1], a[2]), norm = a => { const l = len(a) || 1; return [a[0]/l, a[1]/l, a[2]/l]; };
const mixP = (a, b, k) => [a[0]+(b[0]-a[0])*k, a[1]+(b[1]-a[1])*k, a[2]+(b[2]-a[2])*k];

/* Otoczka wypukła garści punktów → ściany jako pętle indeksów. Punktów jest
   kilka–kilkanaście, więc wystarcza sprawdzenie każdej trójki.                */
function hullFaces(V){
  const n = V.length, F = [], seen = new Set(); let R = 0; for (const p of V) R = Math.max(R, Math.abs(p[0]), Math.abs(p[1]), Math.abs(p[2])); const eps = 1e-4*(1 + R);
  for (let i = 0; i < n; i++) for (let j = i+1; j < n; j++) for (let k = j+1; k < n; k++){
    let N = cross(sub(V[j], V[i]), sub(V[k], V[i])); const l = len(N); if (l < 1e-7) continue; N = [N[0]/l, N[1]/l, N[2]/l];
    let pos = 0, neg = 0; const on = [];
    for (let q = 0; q < n; q++){ const d = dot(N, sub(V[q], V[i])); if (d > eps) pos++; else if (d < -eps) neg++; else on.push(q); if (pos && neg) break; }
    if (pos && neg) continue; if (pos) N = [-N[0], -N[1], -N[2]];
    const key = on.join(); if (seen.has(key)) continue; seen.add(key);
    // punkty ściany po obwodzie, bez tych, które leżą w środku krawędzi
    let c = [0, 0, 0]; for (const q of on) c = add(c, V[q], 1/on.length); const U = norm(sub(V[on[0]], c)), W = cross(N, U);
    const L = on.map(q => { const d = sub(V[q], c); return [Math.atan2(dot(d, W), dot(d, U)), q]; }).sort((a, b) => a[0]-b[0]).map(a => a[1]);
    for (let t = 0; t < L.length && L.length > 3;){ const a = V[L[(t+L.length-1) % L.length]], b = V[L[t]], d = V[L[(t+1) % L.length]]; if (len(cross(norm(sub(b, a)), norm(sub(d, b)))) < 1e-3) L.splice(t, 1); else t++; }
    F.push({ f: L, n: N });
  }
  return F;
}

// profil toczenia bez punktów, które odstają od linii mniej niż e (barwy zostają na swoich miejscach)
const thin = (L, e) => { if (L.length < 3) return L; const a = L[0], b = L[L.length-1], l = Math.hypot(b[0]-a[0], b[1]-a[1]) || 1; let k = 0, m = e; for (let i = 1; i < L.length-1; i++){ const d = Math.abs((b[0]-a[0])*(L[i][1]-a[1]) - (b[1]-a[1])*(L[i][0]-a[0]))/l; if (d > m){ m = d; k = i; } } return k ? [...thin(L.slice(0, k+1), e).slice(0, -1), ...thin(L.slice(k), e)] : [a, b]; };

export class Kit {
  constructor(lv = 2){ this.hi = lv > 1; this.mini = lv < 1; this.P = []; this.N = []; this.C = []; this.E = []; this.S = []; this.A = []; this.I = []; this.M = MT.paint; this.b = [0, 0, 0, 0]; this.X = [1,0,0,0, 0,1,0,0, 0,0,1,0]; this.st = []; this.det = 1; this.lamps = []; }
  mat(k){ this.M = MT[k]; return this; }
  // podzespół ruchomy: wszystko, co powstanie w `fn`, dostaje ten sam opis ruchu
  bone(b, fn){ const o = this.b; this.b = b; fn(); this.b = o; return this; }
  /* podukład: przesunięcie, obrót (x, y, z — kolejno Z, potem Y, potem X od wewnątrz) i skala */
  at(t, r, s, fn){
    if (typeof r === 'function'){ fn = r; r = null; s = 1; } else if (typeof s === 'function'){ fn = s; s = 1; }
    const [a, b, c] = r || [0, 0, 0], [sx, sy, sz] = Array.isArray(s) ? s : [s, s, s], ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), cc = Math.cos(c), sc = Math.sin(c);
    // R = Ry·Rz·Rx
    const m = [cb*cc, -cb*sc*ca + sb*sa, cb*sc*sa + sb*ca, sc, cc*ca, -cc*sa, -sb*cc, sb*sc*ca + cb*sa, -sb*sc*sa + cb*ca];
    const L = [m[0]*sx, m[1]*sy, m[2]*sz, t[0], m[3]*sx, m[4]*sy, m[5]*sz, t[1], m[6]*sx, m[7]*sy, m[8]*sz, t[2]], X = this.X, o = X, r2 = [], d = this.det;
    for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) r2[i*4+j] = X[i*4]*L[j] + X[i*4+1]*L[4+j] + X[i*4+2]*L[8+j] + (j === 3 ? X[i*4+3] : 0);
    this.X = r2; this.det = d*Math.sign(sx*sy*sz); this._inv = null; fn(this); this.X = o; this.det = d; this._inv = null; return this;
  }
  // para lustrzana: fn(1) po stronie +z, fn(−1) odbite na −z
  mir(fn){ fn(1); this.at([0, 0, 0], null, [1, 1, -1], () => fn(-1)); return this; }
  tp(p){ const X = this.X; return [X[0]*p[0]+X[1]*p[1]+X[2]*p[2]+X[3], X[4]*p[0]+X[5]*p[1]+X[6]*p[2]+X[7], X[8]*p[0]+X[9]*p[1]+X[10]*p[2]+X[11]]; }
  tn(n){
    if (!this._inv){ const X = this.X, a = [X[0], X[4], X[8]], b = [X[1], X[5], X[9]], c = [X[2], X[6], X[10]], d = Math.sign(dot(a, cross(b, c))) || 1; this._inv = [cross(b, c), cross(c, a), cross(a, b)].map(v => [v[0]*d, v[1]*d, v[2]*d]); }
    const [a, b, c] = this._inv; return norm([a[0]*n[0]+b[0]*n[1]+c[0]*n[2], a[1]*n[0]+b[1]*n[1]+c[1]*n[2], a[2]*n[0]+b[2]*n[1]+c[2]*n[2]]);
  }
  vert(p, n, col, u, v, w = 0, dec = 0){
    const q = this.tp(p), m = this.tn(n), c = rgb(col), M = this.M;
    this.P.push(q[0], q[1], q[2]); this.N.push(m[0], m[1], m[2]); this.C.push(c[0], c[1], c[2]); this.E.push(u, v, w, dec); this.S.push(M[0], M[1], M[2], 1); this.A.push(...this.b);
    return this.P.length/3 - 1;
  }
  tri(a, b, c){ if (this.det < 0) this.I.push(a, c, b); else this.I.push(a, b, c); }

  // za drobne, żeby w najlżejszym stopniu było je widać
  tiny(V, k = 1.5){ if (!this.mini) return false; for (let i = 0; i < 3; i++){ let a = 1e9, b = -1e9; for (const p of V){ a = Math.min(a, p[i]); b = Math.max(b, p[i]); } if (b - a > k) return false; } return true; }
  // płaska ściana; czworokąt dzieli się na mniejsze pola, żeby AO miało gdzie usiąść
  face(L, n, col, w = 0){
    const U = Math.abs(n[1]) < 0.9 ? norm(cross([0, 1, 0], n)) : norm(sub([1, 0, 0], [n[0]*n[0], n[0]*n[1], n[0]*n[2]])), W = cross(n, U), k = L.length;
    const put = p => this.vert(p, n, col, dot(p, U), dot(p, W), w);
    if (k === 4){
      const a = Math.max(len(sub(L[1], L[0])), len(sub(L[2], L[3]))), b = Math.max(len(sub(L[3], L[0])), len(sub(L[2], L[1]))), q = this.hi ? 3.2 : this.mini ? 1e9 : 9, nu = Math.max(1, Math.min(8, Math.round(a/q))), nv = Math.max(1, Math.min(8, Math.round(b/q))), id = [];
      for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) id.push(put(mixP(mixP(L[0], L[1], i/nu), mixP(L[3], L[2], i/nu), j/nv)));
      for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++){ const a0 = id[j*(nu+1)+i], b0 = id[j*(nu+1)+i+1], c0 = id[(j+1)*(nu+1)+i+1], d0 = id[(j+1)*(nu+1)+i]; this.tri(a0, b0, c0); this.tri(a0, c0, d0); }
    } else { const id = L.map(put); if (k > 5 && this.hi){ let c = [0, 0, 0]; for (const p of L) c = add(c, p, 1/k); const m = put(c); for (let i = 0; i < k; i++) this.tri(m, id[i], id[(i+1) % k]); } else for (let i = 1; i < k-1; i++) this.tri(id[0], id[i], id[i+1]); }
  }
  /* WYPUKŁA BRYŁA Z PUNKTÓW. b — szerokość fazy; top — barwa ścian patrzących
     w górę; pick(n) → barwa ściany o normalnej n (undefined = domyślna).        */
  hull(V, b, col, top, pick){
    if (this.tiny(V)) return this;
    const F = hullFaces(V); let me = 1e9; for (const { f } of F) for (let i = 0; i < f.length; i++) me = Math.min(me, len(sub(V[f[i]], V[f[(i+1) % f.length]])));
    b = this.hi ? Math.min(b, me*0.34) : 0;
    const cf = n => { const c = pick && pick(n); return c != null ? c : top != null && n[1] > 0.55 ? top : col; };
    if (b < 0.02){ for (const { f, n } of F) this.face(f.map(i => V[i]), n, cf(n)); return this; }
    const ed = new Map(), vt = V.map(() => []);
    for (const { f, n } of F){ const k = f.length, c = cf(n), Q = [];
      for (let i = 0; i < k; i++){ const p = V[f[i]], e0 = norm(sub(V[f[(i+k-1) % k]], p)), e1 = norm(sub(V[f[(i+1) % k]], p)), s = Math.max(0.2, len(cross(e0, e1))); Q.push(add(add(p, e0, b/s), e1, b/s)); vt[f[i]].push({ p: Q[i], n, c }); }
      this.face(Q, n, c);
      for (let i = 0; i < k; i++){ const j = (i+1) % k, a = f[i], d = f[j], key = a < d ? a*999 + d : d*999 + a, r = { pa: a < d ? Q[i] : Q[j], pb: a < d ? Q[j] : Q[i], n, c, fw: a < d }, o = ed.get(key);
        if (!o){ ed.set(key, r); continue; }
        // faza: po jednej stronie normalna pierwszej ściany, po drugiej — sąsiada
        const L = len(sub(r.pa, r.pb)), w = dot(o.n, r.n) < 0.93 ? 1 : 0, i0 = this.vert(o.pa, o.n, o.c, 0, 0, w), i1 = this.vert(o.pb, o.n, o.c, L, 0, w), i2 = this.vert(r.pb, r.n, r.c, L, b, w), i3 = this.vert(r.pa, r.n, r.c, 0, b, w);      // łagodny załom się nie przeciera
        if (o.fw){ this.tri(i1, i0, i3); this.tri(i1, i3, i2); } else { this.tri(i0, i1, i2); this.tri(i0, i2, i3); } }
    }
    for (const L of vt){ if (L.length < 3) continue; let N = [0, 0, 0], c = [0, 0, 0]; for (const q of L){ N = add(N, q.n); c = add(c, q.p, 1/L.length); } N = norm(N);
      const U = norm(sub(L[0].p, c)), W = cross(N, U); L.sort((a, d) => Math.atan2(dot(sub(a.p, c), W), dot(sub(a.p, c), U)) - Math.atan2(dot(sub(d.p, c), W), dot(sub(d.p, c), U)));
      const id = L.map(q => this.vert(q.p, q.n, q.c, 0, 0, 1)); for (let i = 1; i < id.length-1; i++) this.tri(id[0], id[i], id[i+1]); }
    return this;
  }
  // prostopadłościan: narożnik i wymiary; it — zwężenie góry (jedna liczba albo [x, z])
  box(x, y, z, w, h, d, col, top, b = 0.22, it = 0){
    const [ix, iz] = Array.isArray(it) ? it : [it, it], V = []; for (const [k, yy] of [[0, y], [1, y+h]]) for (const [i, j] of [[0, 0], [1, 0], [1, 1], [0, 1]]) V.push([i ? x+w-k*ix : x+k*ix, yy, j ? z+d-k*iz : z+k*iz]);
    return this.hull(V, b, col, top);
  }
  // to samo, ale od środka w poziomie: wygodniej przy podzespołach w osi
  cbox(cx, y, cz, w, h, d, col, top, b, it){ return this.box(cx-w/2, y, cz-d/2, w, h, d, col, top, b, it); }
  // profil z boku [[x, y, pół-szerokość]…] → symetryczny kadłub wokół osi z = zc
  body(L, b, col, top, pick, zc = 0){ const V = []; for (const [x, y, w] of L) V.push([x, y, zc+w], [x, y, zc-w]); return this.hull(V, b, col, top, pick); }
  // profil z boku [[x, y]…] wyciągnięty od z0 do z1; it — ścięcie końców
  slab(L, z0, z1, b, col, top, pick){ const V = []; for (const [x, y, i = 0] of L) V.push([x, y, z0+i], [x, y, z1-i]); return this.hull(V, b, col, top, pick); }

  /* TOCZENIE: od punktu o wzdłuż d, profil [[droga, promień, barwa?]…].
     Załamanie łagodniejsze niż ~35° jest wygładzane, ostrzejsze zostaje krawędzią. */
  lathe(o, d, prof, seg, col, a0 = 0, a1 = 6.283185){
    d = norm(d); if (!this.hi) seg = Math.max(this.mini ? 5 : 6, Math.round(seg*(this.mini ? 0.32 : 0.55)));
    if (this.mini){ let R = 0; for (const p of prof) R = Math.max(R, p[1]); const L = Math.abs(prof[prof.length-1][0] - prof[0][0]); if (R < 0.75 && L < 1.6) return this; prof = thin(prof, Math.min(0.3, R*0.2)); }
    const U = norm(Math.abs(d[1]) > 0.9 ? cross([1, 0, 0], d) : cross([0, 1, 0], d)), W = cross(d, U), full = a1 - a0 > 6.28, sn = [];
    for (let i = 0; i < prof.length-1; i++){ const dt = prof[i+1][0]-prof[i][0], dr = prof[i+1][1]-prof[i][1], l = Math.hypot(dt, dr) || 1; sn.push([-dr/l, dt/l, l]); }
    let arc = 0;
    for (let i = 0; i < sn.length; i++){ const s = sn[i], p = prof[i], q = prof[i+1]; if (s[2] < 1e-5) continue;
      const J = (a, b) => a && b && a[0]*b[0] + a[1]*b[1] > 0.80 ? [(a[0]+b[0])/2, (a[1]+b[1])/2] : null, ja = J(sn[i-1], s), jb = J(s, sn[i+1]), na = ja || s, nb = jb || s, w = s[2] < 0.42 && !ja && !jb && prof.length > 4 ? 1 : 0, c0 = p[2] ?? col, c1 = q[3] ?? p[2] ?? col, R0 = [], R1 = [];
      for (let k = 0; k <= seg; k++){ const a = a0 + (a1-a0)*k/seg, ca = Math.cos(a), sa = Math.sin(a), rad = [U[0]*ca+W[0]*sa, U[1]*ca+W[1]*sa, U[2]*ca+W[2]*sa], rr = Math.max(p[1], q[1]);
        const mk = (g, n) => norm([d[0]*n[0]+rad[0]*n[1], d[1]*n[0]+rad[1]*n[1], d[2]*n[0]+rad[2]*n[1]]), at = g => add(add(o, d, g[0]), rad, g[1]);
        R0.push(this.vert(at(p), mk(p, na), c0, a*rr, arc, w)); R1.push(this.vert(at(q), mk(q, nb), c1, a*rr, arc + s[2], w)); }
      for (let k = 0; k < seg; k++){ if (p[1] > 1e-4) this.tri(R0[k], R0[k+1], R1[k]); if (q[1] > 1e-4) this.tri(R0[k+1], R1[k+1], R1[k]); }
      arc += s[2]; }
    return this;
  }
  // walec z fazami na końcach: od a do b
  rod(a, b, r, col, seg = 12, r1 = r, f = 0.12, cap){ const d = sub(b, a), l = len(d), q = this.hi ? Math.min(f, r*0.5, r1*0.5, l*0.4) : 0; return this.lathe(a, d, q > 0.01 ? [[0, 0, cap ?? col], [0, r-q, col], [q, r], [l-q, r1], [l, r1-q, cap ?? col], [l, 0]] : [[0, 0, cap ?? col], [0, r, col], [l, r1, cap ?? col], [l, 0]], seg, col); }
  // elipsoida o promieniach [x, y, z]; część od kąta t0 do t1 (0 = czubek +y)
  dome(c, r, col, seg = 14, rings = 7, t0 = 0, t1 = Math.PI){ if (!this.hi) rings = Math.max(3, Math.round(rings*(this.mini ? 0.4 : 0.6))); const pr = []; for (let i = rings; i >= 0; i--){ const t = t0 + (t1-t0)*i/rings; pr.push([Math.cos(t), Math.max(0, Math.sin(t))]); } return this.at(c, null, r, () => this.lathe([0, 0, 0], [0, 1, 0], pr, seg, col)); }
  torus(o, d, R, r, col, seg = 18, n = 6){ if (this.mini) return this; if (!this.hi) n = 4; const pr = []; for (let i = 0; i <= n; i++){ const t = -i*6.283185/n; pr.push([Math.sin(t)*r, R - Math.cos(t)*r]); } return this.lathe(o, d, pr.reverse(), seg, col); }

  /* PRZEKRÓJ PO ŚCIEŻCE: sekcje [x, y, z, a, b, barwa?], a — pół-szerokość
     w osi z, b — w osi prostopadłej do ścieżki i do z. e — wykładnik superelipsy
     (2 = elipsa, 4 = zaokrąglony prostokąt). Końce domykają się same.          */
  sweep(sec, seg, col, e = 2.6, side = [0, 0, 1]){
    if (!this.hi) seg = Math.max(this.mini ? 4 : 5, Math.round(seg*(this.mini ? 0.4 : 0.6)));
    const m = sec.length, G = [], q = 2/e, sp = (v, k) => Math.sign(v)*Math.pow(Math.abs(v), k);
    for (let i = 0; i < m; i++){ const s = sec[i], A = sec[Math.max(0, i-1)], B = sec[Math.min(m-1, i+1)], T = norm(sub(B, A)), Z = norm(add(side, T, -dot(side, T))), Y = cross(Z, T), row = [];
      for (let j = 0; j < seg; j++){ const t = (j + 0.5)*6.283185/seg, a = sp(Math.cos(t), q)*s[3], b = sp(Math.sin(t), q)*s[4]; row.push([s[0]+Z[0]*a+Y[0]*b, s[1]+Z[1]*a+Y[1]*b, s[2]+Z[2]*a+Y[2]*b]); }
      G.push({ row, T }); }
    const id = []; let v = 0;
    for (let i = 0; i < m; i++){ const r = []; if (i) v += len(sub(sec[i], sec[i-1])); let u = 0;
      for (let j = 0; j <= seg; j++){ const J = j % seg, p = G[i].row[J], a = G[i].row[(J+1) % seg], b = G[i].row[(J+seg-1) % seg], c = G[Math.min(m-1, i+1)].row[J], d = G[Math.max(0, i-1)].row[J]; let n = cross(sub(c, d), sub(a, b)); if (dot(n, sub(p, sec[i])) < 0) n = [-n[0], -n[1], -n[2]];
        r.push(this.vert(p, len(n) > 1e-9 ? norm(n) : G[i].T, sec[i][5] ?? col, u, v)); u += len(sub(a, p)); }
      id.push(r); }
    for (let i = 0; i < m-1; i++) for (let j = 0; j < seg; j++){ this.tri(id[i][j], id[i+1][j], id[i][j+1]); this.tri(id[i][j+1], id[i+1][j], id[i+1][j+1]); }
    for (const [i, s] of [[0, -1], [m-1, 1]]){ const T = [G[i].T[0]*s, G[i].T[1]*s, G[i].T[2]*s], c = sec[i][5] ?? col, L = G[i].row.map(p => this.vert(p, T, c, p[2], p[1])); for (let j = 1; j < seg-1; j++) if (s < 0) this.tri(L[0], L[j], L[j+1]); else this.tri(L[0], L[j+1], L[j]); }
    return this;
  }
  // przewód: gładka krzywa przez punkty
  hose(pts, r, col, seg = 6){
    if (!this.hi && (r < 0.24 || this.mini)) return this; const S = [], n = this.hi ? 5 : 2;
    for (let i = 0; i < pts.length-1; i++){ const a = pts[Math.max(0, i-1)], b = pts[i], c = pts[i+1], d = pts[Math.min(pts.length-1, i+2)];
      for (let k = i ? 1 : 0; k <= n; k++){ const t = k/n, t2 = t*t, t3 = t2*t, f = j => 0.5*(2*b[j] + (c[j]-a[j])*t + (2*a[j]-5*b[j]+4*c[j]-d[j])*t2 + (3*b[j]-a[j]-3*c[j]+d[j])*t3); S.push([f(0), f(1), f(2), r, r]); } }
    const T = sub(pts[pts.length-1], pts[0]); return this.sweep(S, seg, col, 2, Math.abs(T[2]) > len(T)*0.75 ? [0, 1, 0] : [0, 0, 1]);
  }

  /* --------- drobnica: tylko w pełnym szczególe --------- */
  bolt(p, d, r, col){ if (this.hi) this.lathe(p, d, [[-0.05, r], [r*0.5, r*0.86], [r*0.5, 0]], 6, col); return this; }
  bolts(a, b, n, d, r, col){ for (let i = 0; i < n; i++) this.bolt(mixP(a, b, n > 1 ? i/(n-1) : 0.5), d, r, col); return this; }
  louver(x, y, z, w, d, n, col, fr){ if (!this.hi){ this.box(x, y, z, w, 0.3, d, col); return this; } this.box(x-0.3, y-0.1, z-0.3, w+0.6, 0.35, d+0.6, fr, fr, 0.1); for (let i = 0; i < n; i++) this.at([x + (i+0.5)*w/n, y+0.35, z+d/2], [0, 0, 0.6], () => this.box(-w/n*0.42, -0.08, -d/2, w/n*0.84, 0.16, d, col, null, 0)); return this; }
  handle(a, b, h, d, r, col){ if (this.hi) this.hose([a, add(a, d, h), add(b, d, h), b], r, col, 5); return this; }
  // kalkomania: płytka tuż nad powierzchnią, pole `cell` atlasu TEX.mark (patrz surface3d.js)
  decal(c, U, W, cell, col){ let n = norm(cross(U, W)); const o = add(c, n, 0.05), id = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => this.vert(add(add(o, U, i), W, j), n, col, (i+1)/2, (j+1)/2, 0, cell)); this.tri(id[0], id[1], id[2]); this.tri(id[0], id[2], id[3]); return this; }
  // antena: pręt, który wiatr i jazda odchylają tym mocniej, im wyżej (u piechura po prostu siedzi na plecach)
  ant(p, h, lean = -1.4){ if (this.mini) return this; const own = this.b[0] >= 10 ? this.b : [6, this.tp(p)[1], 0, 0]; return this.bone(own, () => { this.mat('steel').rod(p, [p[0], p[1]+0.9, p[2]], 0.3, 0x2a2f35, 6); const n = this.hi ? 5 : 2, S = []; for (let i = 0; i <= n; i++) S.push([p[0] + lean*(i/n)*(i/n), p[1] + 0.9 + h*i/n, p[2], 0.13*(1 - 0.5*i/n), 0.13*(1 - 0.5*i/n)]); this.sweep(S, 4, 0x8d979f, 2); }); }

  /* KOŁO: wszystko w `fn` kręci się wokół osi (x, y) z promieniem toczenia r;
     sz ≠ 0 → koło skrętne z pionową osią w z = sz.                            */
  spin(x, y, r, fn, sz = 0){ const q = this.tp([x, y, sz]); return this.bone([sz ? 3 + (q[2]+50)/100 : 2, q[0], q[1], r], () => this.at([x, y, 0], fn)); }
  /* GĄSIENICA: wheels = [[x, y, r]…] (koła, na których leży pas), środek z,
     szerokość w. Obwód to otoczka wypukła kół, dzielona na równe ogniwa.      */
  belt(wheels, z, w, pitch, col, o = {}){
    const Q = []; for (const [x, y, r] of wheels) for (let i = 0; i < 40; i++) Q.push([x + Math.cos(i*0.15708)*(r + 0.32), y + Math.sin(i*0.15708)*(r + 0.32)]);
    Q.sort((a, b) => a[0]-b[0] || a[1]-b[1]); const cr = (a, b, c) => (b[0]-a[0])*(c[1]-a[1]) - (b[1]-a[1])*(c[0]-a[0]), half = L => { const h = []; for (const p of L){ while (h.length > 1 && cr(h[h.length-2], h[h.length-1], p) <= 1e-6) h.pop(); h.push(p); } h.pop(); return h; };
    const H = [...half(Q), ...half([...Q].reverse())].reverse(), n = H.length, cum = [0]; for (let i = 0; i < n; i++){ const a = H[i], b = H[(i+1) % n]; cum.push(cum[i] + Math.hypot(b[0]-a[0], b[1]-a[1])); }      // zgodnie z ruchem: dołem w tył, górą w przód
    const LT = cum[n], N = Math.round(LT/pitch/(this.hi ? 1 : this.mini ? 2.6 : 1.7)), pt = LT/N, at = s => { s = ((s % LT) + LT) % LT; let i = 0; while (cum[i+1] < s) i++; const a = H[i], b = H[(i+1) % n], k = (s-cum[i])/(cum[i+1]-cum[i] || 1); return [a[0]+(b[0]-a[0])*k, a[1]+(b[1]-a[1])*k]; };
    const fr = []; for (let i = 0; i <= N; i++){ const a = at(i*pt - pt*0.42), b = at(i*pt + pt*0.42); fr.push([(a[0]+b[0])/2, (a[1]+b[1])/2, Math.atan2(b[1]-a[1], b[0]-a[0])]); }
    for (let i = 0; i < N; i++){ const A = fr[i], B = fr[i+1], k0 = this.P.length;
      this.at([A[0], A[1], z], [0, 0, A[2]], () => { const L = pt*0.45, c2 = i % 2 ? o.col2 ?? col : col;
        this.box(-L, -0.28, -w/2, L*2, 0.5, w, c2, null, 0); if (!this.mini) this.mat('steel').box(-L*0.35, 0.1, -w/2 - 0.12, L*0.7, 0.42, w + 0.24, o.lug ?? 0x4a453c, null, 0); if (this.hi) this.box(-L*0.5, -0.75, -0.25, L, 0.5, 0.5, o.lug ?? 0x4a453c, null, 0); this.mat(o.mat || 'dark'); });
      // przesunięcie każdego wierzchołka do tego samego miejsca następnego ogniwa
      const c = Math.cos(B[2]-A[2]), s = Math.sin(B[2]-A[2]);
      for (let k = k0/3; k < this.P.length/3; k++){ const x = this.P[k*3]-A[0], y = this.P[k*3+1]-A[1]; this.A[k*4] = 1; this.A[k*4+1] = B[0] + x*c - y*s - this.P[k*3]; this.A[k*4+2] = B[1] + x*s + y*c - this.P[k*3+1]; this.A[k*4+3] = pt; } }
    return this;
  }

  get empty(){ return !this.P.length; }
  get tris(){ return this.I.length/3; }
  /* WYPIEKANIE AO. occ — dodatkowe zasłony [x, y, z, r, h] (np. wieża nad
     kadłubem, która jest osobną bryłą); ground — czy ziemia zasłania od dołu.  */
  bake(occ = [], ground = true){
    const P = this.P, N = this.N, I = this.I, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < P.length; i++){ const k = i % 3; if (P[i] < lo[k]) lo[k] = P[i]; if (P[i] > hi[k]) hi[k] = P[i]; }
    const dim = Math.max(hi[0]-lo[0], hi[1]-lo[1], hi[2]-lo[2]), vx = Math.max(0.22, dim/(this.hi ? 62 : this.mini ? 28 : 40)), nx = Math.ceil((hi[0]-lo[0])/vx)+3, ny = Math.ceil((hi[1]-lo[1])/vx)+3, nz = Math.ceil((hi[2]-lo[2])/vx)+3, g = new Uint8Array(nx*ny*nz), iv = 1/vx, ox = lo[0]-vx, oy = lo[1]-vx, oz = lo[2]-vx;
    const set = (x, y, z) => { const a = (x-ox)*iv | 0, b = (y-oy)*iv | 0, c = (z-oz)*iv | 0; if (a >= 0 && b >= 0 && c >= 0 && a < nx && b < ny && c < nz) g[(c*ny + b)*nx + a] = 1; };
    for (let t = 0; t < I.length; t += 3){ const a = I[t]*3, b = I[t+1]*3, c = I[t+2]*3, ux = P[b]-P[a], uy = P[b+1]-P[a+1], uz = P[b+2]-P[a+2], wx = P[c]-P[a], wy = P[c+1]-P[a+1], wz = P[c+2]-P[a+2], n = Math.min(60, Math.ceil(Math.max(Math.hypot(ux, uy, uz), Math.hypot(wx, wy, wz))*iv*1.3)) || 1;
      for (let i = 0; i <= n; i++) for (let j = 0; j <= n-i; j++) set(P[a] + (ux*i + wx*j)/n, P[a+1] + (uy*i + wy*j)/n, P[a+2] + (uz*i + wz*j)/n); }
    for (const [x, y, z, r, h] of occ) for (let a = -r; a <= r; a += vx) for (let c = -r; c <= r; c += vx) if (a*a + c*c < r*r) for (let b = 0; b <= h; b += vx) set(x+a, y+b, z+c);
    const D = 40, dx = [], dy = [], dz = []; for (let i = 0; i < D; i++){ const y = 1 - (i+0.5)*2/D, r = Math.sqrt(1-y*y), a = i*2.39996; dx.push(Math.cos(a)*r); dy.push(y); dz.push(Math.sin(a)*r); }
    const reach = Math.max(3, dim*0.16), S = this.S;
    for (let v = 0; v < P.length/3; v++){ const x = P[v*3], y = P[v*3+1], z = P[v*3+2], a = N[v*3], b = N[v*3+1], c = N[v*3+2]; let oc = 0, sw = 0;
      for (let i = 0; i < D; i++){ const w = a*dx[i] + b*dy[i] + c*dz[i]; if (w < 0.22) continue; sw += w;
        for (let t = vx*1.9; t < reach; t += vx*1.1){ const px = x + a*vx*0.5 + dx[i]*t, py = y + b*vx*0.5 + dy[i]*t, pz = z + c*vx*0.5 + dz[i]*t; if (ground && py < 0){ oc += w*0.75*(1 - t/reach); break; }
          const q = (px-ox)*iv | 0, r = (py-oy)*iv | 0, s = (pz-oz)*iv | 0; if (q < 0 || r < 0 || s < 0 || q >= nx || r >= ny || s >= nz) { if (!ground || dy[i] >= 0) break; continue; } if (g[(s*ny + r)*nx + q]){ oc += w*(1 - 0.75*t/reach); break; } } }
      S[v*4+3] = S[v*4+2] < 0 ? 1 : Math.max(0.06, 1 - 1.12*oc/(sw || 1)); }
    return this;
  }
  geometry(){
    const g = new THREE.BufferGeometry(), F = (n, a, k) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, k));
    F('position', this.P, 3); F('normal', this.N, 3); F('color', this.C, 3); F('aE', this.E, 4); F('aS', this.S, 4); F('aA', this.A, 4); g.setIndex(this.P.length/3 > 65535 ? new THREE.Uint32BufferAttribute(this.I, 1) : new THREE.Uint16BufferAttribute(this.I, 1));
    return g;
  }
}
