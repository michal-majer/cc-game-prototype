/* =========================================================================
   FRONT — efekty cząsteczkowe (wybuchy). Osobny moduł, bo używają go
   niemal wszystkie pozostałe (walka, karty, budynki) — trzyma cykle importów
   płaskie.
   ========================================================================= */

import { S } from './state.js';

/* `kind` jest tylko dla OBRAZU: 'puff' to potwierdzenie akcji gracza (postawił,
   sprzedał, naprawił) — obłoczek kurzu zamiast kuli ognia. Zdarzenie trafia do
   S.booms, a render (vfx.js) robi z niego błysk, dym i ślad na ziemi.        */
export function explode(x, y, n, col, kind){
  if (S.booms){ S.booms.push({ x, y, n, c:col, k:kind }); if (S.booms.length > 80) S.booms.shift(); }
  for (let i=0;i<n;i++){
    const a=Math.random()*6.283, s=20+Math.random()*90;
    S.fx.push({ x, y, vx:Math.cos(a)*s, vy:Math.sin(a)*s,
                life:0.2+Math.random()*0.4, c:col, r:1+Math.random()*2.2 });
  }
}
