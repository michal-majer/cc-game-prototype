/* =========================================================================
   FRONT — DRGANIA telefonu: krótkie potwierdzenia pod palcem.

   Tylko tam, gdzie przeglądarka to umie (Android; Safari na iPhonie nie) i tylko
   na ekranie dotykowym. Wyłącznik siedzi w menu i w pauzie obok dźwięku, a gdy
   telefon drgać nie potrafi, w ogóle go nie widać.
   ========================================================================= */
const KEY = 'front.drgania';
export const umieDrgac = () => typeof navigator !== 'undefined' && !!navigator.vibrate && typeof matchMedia === 'function' && matchMedia('(hover: none)').matches;
let wl = true; try { wl = localStorage.getItem(KEY) !== '0'; } catch (e) {}
export const czyDrga = () => wl;
export function setDrga(v){ wl = !!v; try { localStorage.setItem(KEY, wl ? '1' : '0'); } catch (e) {} if (wl) drgnij('karta'); }
const WZOR = { klik:6, karta:10, wsparcie:22, nie:[14, 40, 14], gotowe:8, awans:[12, 40, 18], zdobyte:16, stracone:34, alarm:[40, 60, 40], boss:[70, 50, 70], wygrana:[24, 60, 24, 60, 70] };
export function drgnij(co){ if (!wl || !WZOR[co] || !umieDrgac()) return; try { navigator.vibrate(WZOR[co]); } catch (e) {} }
