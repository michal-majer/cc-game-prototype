/* =========================================================================
   FRONT — ŚWIATŁO

   Cała grafika jest malowana „w dzień". Noc robi MAPA ŚWIATŁA: osobna, mała
   tekstura (1/3 ekranu), czyszczona kolorem otoczenia, na którą addytywnie
   trafiają krągłe światła — okna bazy, żar rudy, błysk z lufy, pożar. Mapa
   jest potem MNOŻONA przez obraz świata: gdzie światła nie ma, zostaje chłodny
   półmrok; gdzie jest, wraca pełny kolor w barwie lampy.

   Nad tym idzie warstwa ADDYTYWNA (poświaty, iskry, smugi), która rozjaśnia
   ponad biel — to ona robi „świecenie". Winieta jest wmnożona w mapę światła; na końcu ziarno.

   Wyłączniki w adresie strony:  ?fx=0  — bez mapy światła i winiety (słaby
   sprzęt),  ?grain=0  — bez ziarna.
   ========================================================================= */

import * as PIXI from '../vendor/pixi.min.mjs';
import { softTex, sparkTex, vignetteTex, grainTex } from './paint.js';

const Q = new URLSearchParams(location.search);
export const FX = { light: Q.get('fx') !== '0', grain: Q.get('fx') !== '0' && Q.get('grain') !== '0' };

const DIV = 3, MAX_L = 260, MAX_H = 420;
let app, rt, scene, amb, lroot, lightSpr, vig, grain, haloRoot;
const lp = [], hp = [];
let ln = 0, hn = 0, ambient = 0x8c96ac, gt = 0, slow = 0;
const view = { x0: -1e9, y0: -1e9, x1: 1e9, y1: 1e9 };

export function initLight(a){
  app = a;
  scene = new PIXI.Container();
  amb = new PIXI.Sprite(PIXI.Texture.WHITE); scene.addChild(amb);
  lroot = new PIXI.Container(); scene.addChild(lroot);
  rt = PIXI.RenderTexture.create({ width: 8, height: 8, resolution: 1 });
  lightSpr = new PIXI.Sprite(rt); lightSpr.blendMode = 'multiply';
  vig = new PIXI.Sprite(vignetteTex()); vig.blendMode = 'multiply'; scene.addChild(vig);   // winieta mnoży MAPĘ, nie ekran: jedno pełnoekranowe przejście mniej
  grain = new PIXI.TilingSprite({ texture: grainTex(), width: 8, height: 8 }); grain.blendMode = 'multiply';
  haloRoot = new PIXI.Container();
  return { lightSpr, grain, haloRoot };
}
export const setAmbient = c => { ambient = c; };

// widoczny wycinek świata — światła poza nim nie są rysowane
export function beginLights(vx, vy, vw, vh){
  ln = 0; hn = 0;
  view.x0 = vx; view.y0 = vy; view.x1 = vx + vw; view.y1 = vy + vh;
}
const off = (x, y, rx, ry) => x + rx < view.x0 || x - rx > view.x1 || y + ry < view.y0 || y - ry > view.y1;

/* Światło na mapie oświetlenia. Współrzędne świata; r to promień, a opcjonalne
   ry robi z kręgu elipsę (linia frontu, łuna wzdłuż drogi).                   */
export function light(x, y, r, color, a = 1, ry = r){
  if (!FX.light || a <= 0.01 || ln >= MAX_L || off(x, y, r, ry)) return;
  let s = lp[ln];
  if (!s){ s = new PIXI.Sprite(softTex()); s.anchor.set(0.5); s.blendMode = 'add'; lroot.addChild(s); lp.push(s); }
  s.visible = true; s.x = x; s.y = y; s.width = r*2; s.height = ry*2; s.tint = color; s.alpha = a > 1 ? 1 : a;
  ln++;
}
function glowSprite(tex, x, y, rx, ry, color, a, rot){
  if (a <= 0.01 || hn >= MAX_H || off(x, y, rx, ry)) return;
  let s = hp[hn];
  if (!s){ s = new PIXI.Sprite(tex); s.anchor.set(0.5); s.blendMode = 'add'; haloRoot.addChild(s); hp.push(s); }
  if (s.texture !== tex) s.texture = tex;
  s.visible = true; s.x = x; s.y = y; s.width = rx*2; s.height = ry*2; s.tint = color; s.alpha = a > 1 ? 1 : a; s.rotation = rot || 0;
  hn++;
}
// poświata: miękki krąg dodawany do obrazu (rozjaśnia ponad biel)
export const halo = (x, y, r, color, a = 1, ry = r) => glowSprite(softTex(), x, y, r, ry, color, a, 0);
// iskra: czteroramienny błysk (lufa, trafienie)
export const spark = (x, y, r, color, a = 1, rot = 0) => glowSprite(sparkTex(), x, y, r, r, color, a, rot);

// Zamknięcie klatki: przerysuj mapę światła pod bieżącą kamerę.
export function endLights(worldRoot, dt){
  for (let i = hn; i < hp.length; i++) hp[i].visible = false;
  if (!FX.light) return;
  for (let i = ln; i < lp.length; i++) lp[i].visible = false;
  const sw = app.screen.width, sh = app.screen.height, w = Math.max(8, Math.ceil(sw/DIV)), h = Math.max(8, Math.ceil(sh/DIV));
  if (rt.width !== w || rt.height !== h) rt.resize(w, h);
  amb.width = w; amb.height = h; amb.tint = ambient;
  lroot.scale.set(worldRoot.scale.x/DIV); lroot.x = worldRoot.x/DIV; lroot.y = worldRoot.y/DIV;
  app.renderer.render({ container: scene, target: rt, clear: true });
  lightSpr.width = sw; lightSpr.height = sh;
  vig.width = w; vig.height = h;
  if (FX.grain){
    /* Ziarno to całe dodatkowe przejście po ekranie. Na słabym sprzęcie kosztuje
       klatki, a wygląd zmienia najmniej ze wszystkiego — więc jeśli gra przez
       trzy sekundy nie trzyma 35 klatek, ziarno znika i już nie wraca.        */
    slow = dt > 1/35 ? slow + dt : Math.max(0, slow - dt*2);
    if (slow > 3){ FX.grain = false; grain.visible = false; return; }
    grain.width = sw; grain.height = sh;
    gt += dt; if (gt > 0.05){ gt = 0; grain.tilePosition.set((Math.random()*128) | 0, (Math.random()*128) | 0); }
  }
}
