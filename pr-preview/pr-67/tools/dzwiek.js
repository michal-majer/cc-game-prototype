/* =========================================================================
   FRONT — nagranie dźwięku z gry do plików WAV, bez karty dźwiękowej.

     node tools/dzwiek.js [katalog]      # domyślnie ./dzwiek

   Powstają: muzyka.wav (po 4 takty każdego poziomu: mapa, marsz, starcie, mury)
   i glosy.wav (każda broń i każdy sygnał po kolei). Do posłuchania i do pomiaru
   głośności po zmianie w src/audio.js. Wymaga Playwrighta, jak bot-test.js.
   ========================================================================= */
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), OUT = path.resolve(process.argv[2] || 'dzwiek');
const wav = (L, R, sr) => { const n = L.length, b = Buffer.alloc(44 + n*4); b.write('RIFF', 0); b.writeUInt32LE(36 + n*4, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22); b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr*4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n*4, 40);
  for (let i = 0; i < n; i++){ b.writeInt16LE(Math.max(-1, Math.min(1, L[i]))*32767 | 0, 44 + i*4); b.writeInt16LE(Math.max(-1, Math.min(1, R[i]))*32767 | 0, 46 + i*4); } return b; };
(async () => {
  fs.mkdirSync(OUT, { recursive:true });
  const browser = await chromium.launch(), page = await browser.newPage();
  await page.route('http://front.local/**', r => { const f = path.join(ROOT, new URL(r.request().url()).pathname); fs.existsSync(f) && fs.statSync(f).isFile() ? r.fulfill({ contentType:'text/javascript', body:fs.readFileSync(f) }) : r.fulfill({ contentType:'text/html', body:'<title>x</title>' }); });
  await page.goto('http://front.local/');
  const nagraj = (rodzaj, arg) => page.evaluate(async ([rodzaj, arg]) => {
    const A = await import('/src/audio.js'), sr = 44100; let lista = null, dl;
    if (rodzaj === 'muzyka') dl = arg.reduce((s, p) => s + p[1], 0)*16*60/112/4 + 2; else { let t = 0.1; lista = A.NAZWY_GLOSOW.map(n => { const q = [n, t]; t += /wygrana|przegrana|boss/.test(n) ? 3.2 : 1.1; return q; }); dl = t; }
    const c = new OfflineAudioContext(2, Math.ceil(dl*sr), sr); rodzaj === 'muzyka' ? A.nagrajMuzyke(c, arg) : A.nagrajGlosy(c, lista);
    const b = await c.startRendering(), spak = d => { const u = new Uint8Array(new Float32Array(d).buffer); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); };
    return { L:spak(b.getChannelData(0)), R:spak(b.getChannelData(1)), sr, lista };
  }, [rodzaj, arg]);
  const un = s => { const b = Buffer.from(s, 'base64'); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
  const db = x => (20*Math.log10(Math.max(1e-6, x))).toFixed(1).padStart(6), miara = (L, a, b) => { let p = 0, s = 0; for (let i = a; i < b; i++){ p = Math.max(p, Math.abs(L[i])); s += L[i]*L[i]; } return `szczyt ${db(p)} dB · średnio ${db(Math.sqrt(s/Math.max(1, b - a)))} dB`; };
  const plan = [[0, 8], [1, 8], [2, 8], [3, 8]], [m, g] = await Promise.all([nagraj('muzyka', plan), nagraj('glosy')]);
  { const L = un(m.L); fs.writeFileSync(path.join(OUT, 'muzyka.wav'), wav(L, un(m.R), m.sr)); let t = 0; for (const [lv, tk] of plan){ const a = t*m.sr | 0, d = tk*16*60/112/4; t += d; console.log(`muzyka, poziom ${lv}: ${miara(L, a, t*m.sr | 0)}`); } }
  { const L = un(g.L); fs.writeFileSync(path.join(OUT, 'glosy.wav'), wav(L, un(g.R), g.sr)); g.lista.forEach(([n, t], i) => { const e = i + 1 < g.lista.length ? g.lista[i + 1][1] : L.length/g.sr; console.log(`${n.padEnd(10)} ${miara(L, t*g.sr | 0, e*g.sr | 0)}`); }); }
  await browser.close();
})();
