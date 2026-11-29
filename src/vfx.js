/* =========================================================================
   FRONT — DYM, OGIEŃ, WYBUCHY (czysta kosmetyka)

   Symulacja zgłasza tylko, ŻE coś wybuchło (effects.explode → S.booms) albo
   że jednostka zginęła (S.deaths). Co z tego widać — błysk, kula ognia, kłąb
   dymu, ślad na ziemi, płonący wrak — decyduje się tutaj i nie ma żadnego
   wpływu na wynik walki. Efekty żyją w czasie REALNYM, nie w czasie symulacji:
   przy grze ×3 dym nie znika trzy razy szybciej.

   Wszystko na pulach sprite'ów z twardym sufitem, żeby bitwa na 400 jednostek
   nie zarzynała klatek.
   ========================================================================= */

import * as PIXI from '../vendor/pixi.min.mjs';
import { S } from './state.js';
import { smokeTex, softTex, scorchTex } from './paint.js';
import { light, halo } from './light.js';

const MAX_SMOKE = 280, MAX_FIRE = 220, MAX_DECAL = 110, MAX_BURN = 14;
let smokeL, fireL, decalL;
const smoke = [], fire = [], decals = [], flashes = [], burns = [];
const sPool = [], fPool = [], dPool = [];
const R = (a, b) => a + Math.random()*(b - a);

export function initVfx(layers){ smokeL = layers.smoke; fireL = layers.fire; decalL = layers.decal; }
export function clearVfx(){ smoke.length = fire.length = decals.length = flashes.length = burns.length = 0; }

// kłąb dymu: rośnie, wznosi się, znosi go wiatr z prawej, gaśnie
export function puff(x, y, o = {}){
  if (smoke.length >= MAX_SMOKE) smoke.shift();
  const life = o.life || 1.8;
  smoke.push({ x, y, vx: o.vx != null ? o.vx : R(-9, -3), vy: o.vy != null ? o.vy : R(-22, -12),
               t: 0, life, r0: o.r0 || 4, r1: o.r1 || 14, a: o.a || 0.45, tint: o.tint || 0x1b1a19, rot: R(0, 6.28), vr: R(-0.6, 0.6) });
}
// język ognia: addytywny, kurczy się i żółknie w czerwień
export function flame(x, y, o = {}){
  if (fire.length >= MAX_FIRE) fire.shift();
  const life = o.life || R(0.3, 0.6);
  fire.push({ x, y, vx: o.vx != null ? o.vx : R(-8, 8), vy: o.vy != null ? o.vy : R(-34, -14), t: 0, life, r: o.r || 6 });
}
// ognisko w punkcie: jedna klatka pożaru (wołane co klatkę, gdy coś się pali)
export function fireAt(x, y, size, dt){
  if (Math.random() < dt*9) flame(x + R(-size, size)*0.4, y, { r: size*R(0.5, 1) });
  if (Math.random() < dt*2.2) puff(x, y - size*0.6, { r0: size*0.5, r1: size*1.8, life: R(1.6, 2.6), a: 0.42 });
  const fl = 0.75 + 0.25*Math.sin(performance.now()/70 + x);
  light(x, y, size*7, 0xff8a3a, 0.7*fl); halo(x, y - size*0.3, size*1.6, 0xff9a40, 0.35*fl);
}
export function burn(x, y, sec, size){
  if (burns.length >= MAX_BURN) burns.shift();
  burns.push({ x, y, t: sec, size });
}
function scorch(x, y, r){
  if (decals.length >= MAX_DECAL) decals.shift();
  decals.push({ x, y, r, t: 0, rot: R(0, 6.28) });
}
/* Wybuch. n to „wielkość" z symulacji (6 = odprysk, 90 = bastion). Rodzaj
   'puff' to potwierdzenie akcji gracza (postawił, sprzedał, naprawił):
   obłoczek kurzu w kolorze budynku zamiast ognia.                            */
export function burst(x, y, n, col, kind){
  const s = Math.max(5, Math.min(90, n));
  if (kind === 'puff'){
    flashes.push({ x, y, r: 26 + s, t: 0, dur: 0.22, col, a: 0.5 });
    for (let i = 0; i < 4; i++) puff(x + R(-10, 10), y + R(-4, 8), { r0: 4, r1: 13, life: R(0.6, 1.0), a: 0.32, tint: 0x8a8478, vx: R(-16, 16), vy: R(-12, -3) });
    return;
  }
  const rad = 8 + s*0.75;
  flashes.push({ x, y, r: rad*4.2, t: 0, dur: 0.22 + s*0.004, col: 0xffc070, a: 1 });
  for (let i = 0, k = 3 + (s/5 | 0); i < k; i++){
    const a = R(0, 6.28), sp = R(8, 30 + s*0.5);
    flame(x + Math.cos(a)*rad*0.2, y + Math.sin(a)*rad*0.2, { r: rad*R(0.35, 0.8), vx: Math.cos(a)*sp, vy: Math.sin(a)*sp - 10, life: R(0.25, 0.55) });
  }
  for (let i = 0, k = 2 + (s/8 | 0); i < k; i++)
    puff(x + R(-rad, rad)*0.5, y + R(-rad, rad)*0.3, { r0: rad*0.45, r1: rad*R(1.2, 1.9), life: R(1.2, 2.6), a: 0.5 });
  if (s >= 12) scorch(x, y, rad*1.25);
}

function sync(arr, pool, layer, tex, add){
  while (pool.length < arr.length){ const sp = new PIXI.Sprite(tex); sp.anchor.set(0.5); if (add) sp.blendMode = 'add'; layer.addChild(sp); pool.push(sp); }
  for (let i = arr.length; i < pool.length; i++) pool[i].visible = false;
}

export function vfxStep(dt){
  // zdarzenia z symulacji
  if (S.booms && S.booms.length){ for (const b of S.booms) burst(b.x, b.y, b.n, b.c, b.k); S.booms.length = 0; }
  for (let i = burns.length - 1; i >= 0; i--){
    const b = burns[i]; b.t -= dt;
    if (b.t <= 0){ burns.splice(i, 1); continue; }
    fireAt(b.x, b.y, b.size*Math.min(1, b.t/2), dt);
  }
  for (let i = smoke.length - 1; i >= 0; i--){ const p = smoke[i]; p.t += dt; if (p.t >= p.life){ smoke.splice(i, 1); continue; }
    p.x += p.vx*dt; p.y += p.vy*dt; p.vy *= 1 - dt*0.5; p.rot += p.vr*dt; }
  for (let i = fire.length - 1; i >= 0; i--){ const p = fire[i]; p.t += dt; if (p.t >= p.life){ fire.splice(i, 1); continue; }
    p.x += p.vx*dt; p.y += p.vy*dt; p.vx *= 1 - dt*3; p.vy *= 1 - dt*2; }
  for (let i = flashes.length - 1; i >= 0; i--){ const f = flashes[i]; f.t += dt; if (f.t >= f.dur) flashes.splice(i, 1); }
  for (let i = decals.length - 1; i >= 0; i--){ const d = decals[i]; d.t += dt; if (d.t > 75) decals.splice(i, 1); }
}

export function vfxDraw(){
  sync(smoke, sPool, smokeL, smokeTex(), false);
  for (let i = 0; i < smoke.length; i++){
    const p = smoke[i], sp = sPool[i], k = p.t/p.life, r = p.r0 + (p.r1 - p.r0)*Math.sqrt(k);
    sp.visible = true; sp.x = p.x; sp.y = p.y; sp.width = sp.height = r*2; sp.rotation = p.rot; sp.tint = p.tint;
    sp.alpha = p.a*(k < 0.15 ? k/0.15 : 1 - (k - 0.15)/0.85);
  }
  sync(fire, fPool, fireL, softTex(), true);
  for (let i = 0; i < fire.length; i++){
    const p = fire[i], sp = fPool[i], k = p.t/p.life, r = p.r*(1 - k*0.7);
    sp.visible = true; sp.x = p.x; sp.y = p.y; sp.width = sp.height = r*2;
    sp.tint = k < 0.3 ? 0xfff0b0 : k < 0.65 ? 0xff9a3a : 0xd0401c; sp.alpha = 0.95*(1 - k*k);
  }
  sync(decals, dPool, decalL, scorchTex(), false);
  for (let i = 0; i < decals.length; i++){
    const d = decals[i], sp = dPool[i];
    sp.visible = true; sp.x = d.x; sp.y = d.y; sp.width = d.r*2; sp.height = d.r*1.4; sp.rotation = 0;
    sp.alpha = d.t > 60 ? 1 - (d.t - 60)/15 : 1;
  }
  for (const f of flashes){
    const k = 1 - f.t/f.dur;
    light(f.x, f.y, f.r, f.col, f.a*k); halo(f.x, f.y, f.r*0.42, f.col, f.a*0.8*k*k);
  }
}
