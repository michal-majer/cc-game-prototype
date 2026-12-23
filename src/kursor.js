/* =========================================================================
   FRONT — KURSORY. Mysz mówi, co się stanie po kliknięciu.

   Każdy kursor to mały rysunek SVG 32×32 podany przeglądarce jako obrazek, więc
   rusza się bez opóźnienia i nie kosztuje klatek. CSS bierze je ze zmiennych
   `--c-*` (przyciski, panele), a nad polem wybiera je input.js co klatkę.
   Dotyk nie widzi żadnego z nich.
   ========================================================================= */
const C = '#0a1013';
const kur = (rys, x, y, zapas) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">${rys}</svg>`)}") ${x} ${y}, ${zapas}`;
// kreska z ciemną obwódką: czyta się na śniegu i na asfalcie
const lin = (d, k, w = 2.4) => `<path d="${d}" fill="none" stroke="${C}" stroke-width="${w + 2.6}" stroke-linecap="square"/><path d="${d}" fill="none" stroke="${k}" stroke-width="${w}" stroke-linecap="square"/>`;
const pol = (d, k, st = C) => `<path d="${d}" fill="${k}" stroke="${st}" stroke-width="1.8" stroke-linejoin="round" paint-order="stroke"/>`;
const strz = (a, b) => `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><path d="M3 2L3 24.500L9 19.200L12.800 27.800L17.200 25.900L13.500 17.500L21.600 16.800Z" fill="url(#g)" stroke="${C}" stroke-width="2" stroke-linejoin="round"/><path d="M5 6.600L5 19.800" stroke="#fff" stroke-opacity=".7" stroke-width="1.200"/>`;
const rogi = k => lin('M4 10V4H10M22 4H28V10M28 22V28H22M10 28H4V22', k);
const obrot = (a, s) => `<g transform="rotate(${a} 16 16)">${s}</g>`;
// strzałka przewijania: dwa szewrony w stronę, w którą jedzie kamera
const przew = a => kur(obrot(a, pol('M29 16L18 5V11.500L22.500 16L18 20.500V27Z', '#ffc83d') + pol('M18.500 16L10 7.500V12.500L13.500 16L10 19.500V24.500Z', '#c98d14')), 16, 16, 'default');
const klucz = 'M22.800 4.300A6.700 6.700 0 0 0 14.600 12.800L4.800 22.600A3.200 3.200 0 0 0 9.400 27.200L19.200 17.400A6.700 6.700 0 0 0 27.700 9.200L23.600 13.300L19.600 12.400L18.700 8.400Z';
const moneta = k => `<circle cx="16" cy="16" r="11.500" fill="${k}" stroke="${C}" stroke-width="2"/>` + lin('M12.500 10V22M20 10.500L14 16L20 21.500', '#fff', 2.2);
const zakaz = `<circle cx="23.500" cy="23.500" r="5.800" fill="#d8391f" stroke="${C}" stroke-width="1.800"/><path d="M20.300 23.500H26.700" stroke="#fff" stroke-width="2.400"/>`;
const krzyz = k => lin('M16 2.500V9.500M16 22.500V29.500M2.500 16H9.500M22.500 16H29.500', k);

export const KURSORY = {
  strz:  kur(strz('#f4f8f6', '#8ea3ad'), 3, 2, 'default'),                       // nic w ręku
  klik:  kur(strz('#ffe9ab', '#e39d18'), 3, 2, 'pointer'),                       // przycisk
  wybor: kur(rogi('#7df0a6'), 16, 16, 'pointer'),                                // swój budynek: kliknij, żeby zaznaczyć
  cel:   kur(`<circle cx="16" cy="16" r="8.500" fill="none" stroke="${C}" stroke-width="5"/><circle cx="16" cy="16" r="8.500" fill="none" stroke="#ffc83d" stroke-width="2.400"/>` + krzyz('#ffc83d'), 16, 16, 'crosshair'),
  buduj: kur(rogi('#ffc83d') + lin('M16 11V21M11 16H21', '#ffc83d', 2.2), 16, 16, 'crosshair'),
  sprz:  kur(moneta('#2f9a62'), 16, 16, 'pointer'),
  sprz0: kur(moneta('#55636a') + zakaz, 16, 16, 'not-allowed'),
  napr:  kur(pol(klucz, '#7df0a6'), 16, 16, 'pointer'),
  napr0: kur(pol(klucz, '#7d8b92') + zakaz, 16, 16, 'not-allowed'),
  przes: kur(pol('M16 2L21 8H18V14H24V11L30 16L24 21V18H18V24H21L16 30L11 24H14V18H8V21L2 16L8 11V14H14V8H11Z', '#ffc83d'), 16, 16, 'move'),
  mapa:  kur(rogi('#a5e8bd') + `<circle cx="16" cy="16" r="1.900" fill="#a5e8bd" stroke="${C}" stroke-width="1.200"/>`, 16, 16, 'crosshair'),
  pan:   kur(`<circle cx="16" cy="16" r="3.200" fill="#ffc83d" stroke="${C}" stroke-width="1.800"/>` + [0, 90, 180, 270].map(a => obrot(a, pol('M30 16L23.500 10.500V21.500Z', '#ffc83d'))).join(''), 16, 16, 'grabbing'),
  // przewijanie krawędzią i strzałkami, osiem stron
  e: przew(0), se: przew(45), s: przew(90), sw: przew(135), w: przew(180), nw: przew(225), n: przew(270), ne: przew(315),
};
export function initKursory(){ const st = document.documentElement.style; for (const k in KURSORY) st.setProperty('--c-' + k, KURSORY[k]); }
