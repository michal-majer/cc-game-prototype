/* =========================================================================
   FRONT — plakat linku i ikony gry.   node tools/plakat.js

   Z prawdziwej gry: ustawia bitwę wyprawy, przewija ją do starcia przy bastionie
   i robi zrzut 1200×630 z tytułem (assets/plakat.jpg). Ikony 192 i 512 px to
   litera F z szablonu. Uruchom po zmianie grafiki. Wymaga playwright.
   ========================================================================= */
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), O = 'http://front.local', TYP = { '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.mjs':'text/javascript; charset=utf-8', '.css':'text/css; charset=utf-8', '.png':'image/png', '.jpg':'image/jpeg', '.woff2':'font/woff2', '.json':'application/json' };
(async () => {
  const b = await chromium.launch({ args:['--ignore-gpu-blocklist', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), ctx = await b.newContext({ viewport:{ width:1200, height:630 }, locale:'pl-PL' });
  await ctx.route(O + '/**', r => { let p = decodeURIComponent(new URL(r.request().url()).pathname); if (p.endsWith('/')) p += 'index.html'; const f = path.join(ROOT, path.normalize(p)); if (!f.startsWith(ROOT) || !fs.existsSync(f)) return r.fulfill({ status:404, body:'' }); r.fulfill({ contentType:TYP[path.extname(f)] || 'application/octet-stream', body:fs.readFileSync(f) }); });
  const pg = await ctx.newPage(); pg.on('pageerror', e => console.log(String(e)));
  await pg.addInitScript(q => localStorage.setItem('front.q', q + '|' + Date.now() + '|2'), process.env.JAKOSC || '2');      // stopień obrazu 0–4; bez karty graficznej wyżej niż 2 trwa minuty
  await pg.goto(O + '/?debug&hud=0'); await pg.waitForFunction(() => window.__front, null, { timeout:200000 });
  await pg.evaluate(s => {
    const F = window.__front, { W, fight } = F.run; let x = 7; Math.random = () => (x = (x*48271) % 2147483647)/2147483647;
    W.newWyprawa('piechota'); const R = W.R; for (const id of ['heli', 'arty', 'ogn', 'kolos']) W.gainCard(id); R.u = ['inf', 'rkt', 'tank', 'kolos', 'arty']; W.go(0, 1); fight(W.node()); F.S.kr.nauka = null;
    for (let k = 0; k < s*20 && F.S.state !== 'win'; k++){ F.S.kr.picks = 0; F.S.money = Math.max(F.S.money, 400); if (k % 9 === 0) window.__dep((k/9 | 0) % 5); F.update(0.05); }
    F.S.log.length = 0; F.S.waveFlash = null; F.S.speed = 0; F.setFollow('front'); F.cam.follow = ''; F.cam.panX += 20; F.cam.panY -= 60;
  }, +(process.env.SEK || 42));
  await pg.addStyleTag({ content:'#log, #toasts, #krhud, #kr, #wavebanner, #menu, #minimap{ display:none !important; } #pl{ position:fixed; inset:0; z-index:99; display:flex; flex-direction:column; justify-content:flex-end; padding:0 0 40px 54px; background:linear-gradient(0deg, rgba(10,16,20,.92), rgba(10,16,20,.35) 42%, transparent 62%); } #pl b{ font:400 176px/.8 var(--szab); letter-spacing:.01em; color:#f6f8f2; text-shadow:0 5px 0 rgba(0,0,0,.6); } #pl i{ position:absolute; left:0; right:0; bottom:0; height:16px; background:repeating-linear-gradient(-45deg, #f3b935 0 22px, #14100a 22px 44px); }' });
  await pg.evaluate(() => { const d = document.createElement('div'); d.id = 'pl'; d.innerHTML = '<b>FRONT</b><i></i>'; document.body.append(d); });
  await pg.waitForTimeout(1500); await pg.screenshot({ path:path.join(ROOT, 'assets/plakat.jpg'), type:'jpeg', quality:84, timeout:200000 });
  pg.removeAllListeners('pageerror');                                             // ikony zastępują całą stronę, gra pod spodem może się buntować
  for (const n of [192, 512]){
    await pg.setViewportSize({ width:n, height:n });
    await pg.evaluate(n => { document.body.innerHTML = `<div style="position:fixed;inset:0;display:grid;place-items:center;overflow:hidden;background:linear-gradient(#2c3f49,#121d23)"><i style="position:absolute;left:0;right:0;bottom:0;height:17%;background:repeating-linear-gradient(-45deg,#f3b935 0 ${n*.075}px,#14100a ${n*.075}px ${n*.15}px)"></i><b style="font:400 ${n*.78}px/1 var(--szab);color:#f6f8f2;margin-top:-13%;text-shadow:0 ${n*.018}px 0 rgba(0,0,0,.55)">F</b></div>`; }, n);
    await pg.waitForTimeout(150); await pg.screenshot({ path:path.join(ROOT, `assets/ikona-${n}.png`) });
  }
  await b.close(); console.log('assets/plakat.jpg, ikona-192.png, ikona-512.png');
})();
