/* =========================================================================
   FRONT — bot testowy do balansu. Rozgrywa partie w przeglądarce bez okna
   i wypisuje wynik każdej: fala, czas GRY, najniższy stan sztabu, stracone
   obiekty, szczyt sił obu stron.

   Uruchomienie (z dowolnego katalogu, BEZ serwera HTTP):
     npm i playwright                       # raz
     node tools/bot-test.js                 # 4 partie gry dowolnej
     RUNS=5 MISJA=m2 node tools/bot-test.js # jedna misja, pięć razy, od zera
     KAMPANIA=1 RUNS=3 node tools/bot-test.js   # m1→m6 z PRZENIESIONĄ bazą

   Pliki gry podaje sam skrypt (przechwytuje żądania przeglądarki i odpowiada
   plikami z repo), więc nie trzeba stawiać `python3 -m http.server`.

   Zmienne:
     RUNS      ile prób (domyślnie 4); w kampanii: ile prób KAŻDEJ misji
     MISJA     m1…m6 — jedna misja od zera; skirmish1 (JEDNA DROGA) albo skirmish (ROZWIDLENIA, domyślnie)
     KAMPANIA  1 — cała kampania prawdziwą ścieżką: baza, karty i wypalone
               złoża przechodzą między misjami, a każda misja jest powtarzana
               RUNS razy z tego samego punktu kontrolnego. OD=m3 DO=m5 zawęża
               pomiar (wcześniejsze misje gra raz, żeby mieć co przenieść).
     STYL      natarcie (domyślnie w kampanii) | obrona — jak bot ustawia linię
     BUDOWA    auto (domyślnie) | stary | obrona | pole | gracz — kolejność budowy, patrz niżej;
               w grze dowolnej „auto" to „gracz": ekonomia, potem kontry na skład wroga
     USTAW     0 — bot stawia byle gdzie (najbliżej sztabu), zamiast korzystać z premii od sąsiadów,
               pasów dróg i rzędów szyku (src/layout.js); do pomiaru, ile waży rozstawienie
     ROZKAZY   0 — bot nie używa rozkazów generała (NALOT/DESANT/ZRYW/GŁOWICA)
     DOKTRYNA  linia (domyślnie) | masa | gwardia | saperzy — doktryna gracza (src/doctrine.js);
               działa w misjach, które ją dają (3–6 i gra dowolna)
     PATCH     poprawki planu fal w locie, bez ruszania plików:
               PATCH="m2.5.inf=22;m2.3.t=34;m3.goal.after=5" (misja.fala-od-zera.pole
               albo misja.goal.pole)
     WOJNA     pokrętła gry dowolnej w locie: WOJNA="GROW0=0.8;BAS.dmg=60;ORD.SILO=120"
     MASA      przeskaluj liczebność fal całej misji: MASA="m4=0.7;m5=0.8"
     ESC       poziom eskalacji gry dowolnej (0–15); ustawiany od nowa przed każdą partią
     TRACE     1 — stan bazy i sił na początku każdej fali
     WOLNO     1 — gra w tempie klatek (SPEED podkroków na klatkę) zamiast liczyć
               symulację wprost; do oglądania, nie do mierzenia
     MAXGRA    limit czasu GRY na próbę w sekundach (2700)
     EXE       ścieżka do Chromium, gdy Playwright nie ma własnej
     URL       adres już działającej gry (wtedy skrypt niczego nie podaje sam)

   SYMULACJA LICZY SIĘ WPROST, nie w tempie klatek: skrypt woła sim.update(0.05)
   w pętli, a bot decyduje co sekundę czasu gry. Ten sam krok co w grze (0.05 s
   to sufit kroku przy niskiej liczbie klatek), tylko bez czekania na rysowanie —
   dziesięciominutowa misja liczy się kilkanaście sekund.

   KOLEJNOŚĆ BUDOWY MA ZNACZENIE WIĘKSZE NIŻ PLAN FAL. Pomiar z 29.11.2026, misja 2:
     · stary porządek (2 rafinerie, 4 baraki, 1 gniazdo)      → 0/7, sztab pada na 6. fali
     · jedna rafineria, gniazda i baraki na przemian, gniazda
       PRZY SZTABIE                                           → 0/4
     · to samo, gniazda PRZY FRONCIE                          → 3/3, sztab 100%
   „auto" gra więc misje bez suwaka linii (czysta obrona) profilem „obrona"
   z gniazdami przy froncie, a resztę — starym porządkiem polowym. „stary"
   zostaje, żeby dało się zmierzyć gracza, który nie przeczytał odprawy.

   Bot nie kituje, nie naprawia, nie przesuwa budynków i nie rozgrywa suwaka
   w trakcie starcia. Mierzy dolną granicę, nie grę człowieka.
   ========================================================================= */
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');

const E = process.env;
const RUNS = +(E.RUNS || 4), SPEED = +(E.SPEED || 10), MAXGRA = +(E.MAXGRA || 2700);
const KAMPANIA = !!E.KAMPANIA, MISJA = E.MISJA || '', TRACE = !!E.TRACE, WOLNO = !!E.WOLNO;
const ESC = E.ESC == null ? null : +E.ESC;
const STYL = E.STYL || (KAMPANIA ? 'natarcie' : 'obrona'), BUDOWA = E.BUDOWA || 'auto';
const ROOT = path.resolve(E.KATALOG || path.join(__dirname, '..'));
const ORIGIN = 'http://front.local';
const URL = E.URL || ORIGIN + '/?debug&fx=0';
const ORDER = ['m1', 'm2', 'm3', 'm4', 'm5', 'm6'];
const TYPES = { '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.mjs':'text/javascript; charset=utf-8',
                '.css':'text/css; charset=utf-8', '.png':'image/png', '.wav':'audio/wav', '.mp3':'audio/mpeg', '.json':'application/json' };
const fmt = s => Math.floor(s/60) + ':' + String(Math.floor(s)%60).padStart(2, '0');

(async () => {
  const launch = { headless: true, args: ['--ignore-gpu-blocklist', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] };
  if (E.EXE) launch.executablePath = E.EXE;
  const browser = await chromium.launch(launch);
  const ctx = await browser.newContext({ viewport: { width: 800, height: 450 } });
  if (!E.URL) await ctx.route(ORIGIN + '/**', route => {
    let rel = decodeURIComponent(new globalThis.URL(route.request().url()).pathname); if (rel.endsWith('/')) rel += 'index.html';
    const f = path.join(ROOT, path.normalize(rel));
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return route.fulfill({ status: 404, body: 'brak pliku' });
    route.fulfill({ status: 200, contentType: TYPES[path.extname(f)] || 'application/octet-stream', body: fs.readFileSync(f) });
  });
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', e => { if (errors.length < 5) errors.push(String(e).slice(0, 300)); });
  await page.goto(URL, { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
  await page.evaluate(() => { try { localStorage.clear(); } catch (e) {} });
  if (E.DOKTRYNA) await page.evaluate(d => localStorage.setItem('front.pdoc', d), E.DOKTRYNA);      // linia | masa | gwardia | saperzy

  if (E.PATCH) console.log('PATCH:', await page.evaluate(async spec => {
    const { MISSIONS } = await import('/src/missions.js'); const out = [];
    for (const it of spec.split(';').filter(Boolean)){
      const [where, val] = it.split('='), [m, i, k] = where.split('.');
      if (isNaN(+i)){ MISSIONS[m][i][k] = +val; out.push(m + ' ' + i + ' ' + JSON.stringify(MISSIONS[m][i])); continue; }   // np. m3.goal.after=5
      const w = MISSIONS[m].waves[+i];
      if (+val === 0 && k !== 't') delete w[k]; else w[k] = +val;
      out.push(m + ' fala ' + (+i + 1) + ' ' + JSON.stringify(w));
    }
    return out.join(' | ');
  }, E.PATCH));

  // WOJNA="GROW0=0.8;BAS.dmg=60;ORD.SILO=120" — strojenie gry dowolnej w locie (config.WAR i ORD)
  if (E.WOJNA) await page.evaluate(async spec => {
    const { WAR, ORD } = await import('/src/config.js');
    for (const it of spec.split(';').filter(Boolean)){ const [w, v] = it.split('='), p = w.split('.'); let o = WAR; if (p[0] === 'ORD'){ o = ORD; p.shift(); }
      while (p.length > 1) o = o[p.shift()]; if (o[p[0]] == null) throw new Error('nie ma pokrętła ' + w); o[p[0]] = JSON.parse(v); }
  }, E.WOJNA);

  // MASA="m4=0.7;m5=0.8" — przeskaluj liczebność fal całej misji (odstępy zostają)
  if (E.MASA) console.log('MASA:', await page.evaluate(async spec => {
    const { MISSIONS } = await import('/src/missions.js'); const out = [];
    for (const it of spec.split(';').filter(Boolean)){
      const [m, f] = it.split('=');
      for (const w of MISSIONS[m].waves) for (const k of Object.keys(w)) if (k !== 't') w[k] = Math.max(1, Math.round(w[k] * +f));
      out.push(m + ': ' + MISSIONS[m].waves.map(w => Object.entries(w).filter(([k]) => k !== 't').map(([k, v]) => k[0] + v).join('')).join(' '));
    }
    return out.join(' | ');
  }, E.MASA));

  // ----------------------------- bot (w stronie) -----------------------------
  await page.evaluate(async ({ SPEED, STYL, BUDOWA, WOLNO, ROZKAZY, USTAW }) => {
    const b = await import('/src/buildings.js'), e = await import('/src/economy.js');
    const { S } = await import('/src/state.js'), cfg = await import('/src/config.js'), { B } = cfg;
    const ord = await import('/src/orders.js').catch(() => null), lay = await import('/src/layout.js').catch(() => null);
    const sim = await import('/src/sim.js'), en = await import('/src/enemy.js'), cards = await import('/src/cards.js');
    const M = window.__m = { gt: 0, hqMin: 1, peakE: 0, peakP: 0, trace: [], lw: -1, side: 0, swing: 0, n: 0, fight: 0 };
    const count = t => S.buildings.filter(x => x.type === t).length;
    /* Rozstawienie: premie od sąsiadów, wojsko po równo na drogi, artyleria i rakiety
       z tyłu, reszta z przodu, zaplecze za sztabem i nie na żyle jedynej rafinerii.  */
    const przyZyle = (t, c, r) => e.oreAround(t, c, r).n > 0;
    function miejsce(t, c, r){
      const p = lay.linkAt(t, c, r, null, true); let v = p.prod * 40 + p.vet * 6 + p.cover * 10 + p.range * 12;
      for (const o of lay.linkTo(t, c, r)) v += { prod:6, vet:12, range:4, cover:3 }[cfg.LINK[t].k] * Math.min(3, B[o.type].cost / 200);
      if (B[t].unit){
        const n = {}; for (const x of S.buildings) if (B[x.type].unit){ const d = lay.roadAt(x.type, x.r); n[d] = (n[d] || 0) + B[x.type].cost; }
        v += Math.abs(c - S.hq.c) - (n[lay.roadAt(t, r)] || 0) / 60;                      // znosi karę za odległość od sztabu w poziomie
        v += (t === 'arty' || t === 'rocket' ? -1 : 1) * c * 0.8;
      } else if (cfg.LINK[t] && t !== 'bunker' && t !== 'rnest') v -= c * 0.5;
      if (t !== 'refinery' && S.buildings.filter(x => x.type === 'refinery').length < 2 && przyZyle(t, c, r)) v -= 14;
      return v;
    }
    // `front`: stawiaj przy wylocie korytarza (prawa kolumna), a nie przy sztabie
    function place(t, front){
      if (!B[t] || !b.unlocked(t) || S.money < B[t].cost) return false;
      let best = null, bv = -1e9;
      for (let r = 0; r < cfg.ROWS; r++) for (let c = 0; c < cfg.COLS; c++){
        if (!b.fits(t, c, r)) continue;
        const n = t === 'refinery' ? e.oreAround(t, c, r).n : 0;
        if (t === 'refinery' && n === 0) continue;
        let v = n * 100 - (front ? (cfg.COLS - c) * 3 + Math.abs(r - (cfg.ROWS - 1) / 2)
                                   : Math.abs(c - S.hq.c) + Math.abs(r - S.hq.r));
        if (USTAW && lay && S.mission && S.mission.war) v += miejsce(t, c, r);
        if (v > bv){ bv = v; best = [c, r]; }
      }
      if (!best) return false;
      S.money -= B[t].cost; b.mkBuilding(t, best[0], best[1]); b.recalcPower(); return true;
    }
    function upgrade(woj){
      if (woj){ const u = S.buildings.filter(x => b.canUp(x) && B[x.type].unit).sort((x, y) => b.upCost(x) - b.upCost(y))[0];
        if (u){ if (S.money >= b.upCost(u)){ S.money -= b.upCost(u); u.lvl++; b.recalcPower(); } return; } }
      const c = S.buildings.filter(x => b.canUp(x) && x.type !== 'hq').sort((x, y) => b.upCost(x) - b.upCost(y))[0];
      if (c && S.money >= b.upCost(c) + 150){ S.money -= b.upCost(c); c.lvl++; b.recalcPower(); return; }
      if (S.hq && b.canUp(S.hq) && S.money >= b.upCost(S.hq) + 300 && !b.roomFor('barracks')){ S.money -= b.upCost(S.hq); S.hq.lvl++; }
    }
    function build(){
      const feats = (S.mission && S.mission.feats) || {};
      const profil = BUDOWA === 'auto' ? (S.mission && S.mission.skirmish ? 'gracz' : S.mission && !feats.stance ? 'obrona' : 'pole') : BUDOWA;
      // prąd: gdy brakuje, albo gdy bez niego nie ma rafinerii (misja 1)
      if (count('power') < 6 && (S.supply < S.drain + 2 || (!count('power') && !b.unlocked('refinery')))) place('power');
      if (profil === 'obrona'){
        // jedna rafineria, potem gniazda PRZY FRONCIE i baraki na przemian
        if (count('refinery') < 1){ place('refinery'); return; }
        if (!b.unlocked('bunker') && !b.unlocked('barracks')) return;      // misja 1: prąd i jedna rafineria, nic więcej
        if (count('bunker') <= count('barracks')){ if (!place('bunker', true)) place('barracks'); }
        else if (!place('barracks')) place('bunker', true);
        return;
      }
      if (profil === 'gracz'){
        /* GRACZ, KTÓRY ZNA GRĘ: najpierw ruda, potem wojsko pod to, co widzi na polu.
           Nie jest optymalny (nie przestawia, nie naprawia), ale nie traci czasu.   */
        const eco = [['refinery',1], ['barracks',2], ['refinery',2], ['workshop',1], ['barracks',3]];
        for (const [t, n] of eco){
          if (count(t) >= n || !b.roomFor(t)) continue;
          if (!place(t)) { if (S.money >= B[t].cost) continue; } return; }
        const ref = S.buildings.filter(x => x.type === 'refinery' && x.lvl < (S.wave < 6 ? 2 : 3) && b.canUp(x)).sort((x, y) => x.lvl - y.lvl)[0];
        if (ref){ if (S.money >= b.upCost(ref)){ S.money -= b.upCost(ref); ref.lvl++; b.recalcPower(); } return; }
        // kontra na najcięższy składnik ich wojska
        const w = {}; for (const u of S.units) if (u.side === 'e') w[u.type] = (w[u.type] || 0) + cfg.U[u.type].hp;
        const top = Object.keys(w).sort((x, y) => w[y] - w[x])[0];
        const kontra = { inf:'factory', rkt:'barracks', lazik:'rocket', tank:'rocket', kolos:'rocket', arty:'workshop' }[top];
        const tree = [['radar',1], ['factory',1], ['rocket',1], ['bunker',1,1], ['factory',2], ['lab',1], ['heavy',1], ['silo',1], ['arty',1], ['heavy',2]];
        if (kontra && b.unlocked(kontra) && count(kontra) < 3 && S.wave >= 4 && S.wave % 2 === 0 && b.roomFor(kontra)){ if (S.money < B[kontra].cost || place(kontra)) return; }
        for (const [t, n, front] of tree){
          if (!B[t] || count(t) >= n || !b.unlocked(t) || !b.roomFor(t)) continue;
          if ((t === 'radar' || t === 'lab') && en.eRatio() > 1.4){ upgrade(true); if (count('barracks') < 5) place('barracks'); if (count('bunker') < 3) place('bunker', true); return; }      // zalewają: najpierw wojsko, potem technologia
          if (S.money >= B[t].cost){ if (!place(t, !!front)) continue; } else if (t !== 'lab' && t !== 'radar' && S.money > 260 && Math.random() < 0.25) upgrade(true);      // na próg technologii się odkłada
          return;
        }
        upgrade(true); return;
      }
      if (profil === 'pole'){
        /* Gracz, który IDZIE PO DRZEWKU: kupuje pierwszą brakującą pozycję z listy,
           a gdy go na nią nie stać — CZEKA, zamiast przejadać kredyty na gniazda.
           Stary porządek nigdy nie odkładał na radar ani fabrykę (ostatnia pozycja,
           gniazdo za 180, zawsze była w zasięgu), więc do końca misji grał czterema
           barakami piechoty.                                                    */
        const plan = [['refinery',1], ['barracks',2], ['bunker',1,1], ['refinery',2], ['workshop',1], ['barracks',3], ['radar',1],
                      ['rocket',1], ['factory',1], ['barracks',4], ['bunker',2,1], ['rocket',2], ['lab',1], ['arty',1], ['factory',2],
                      ['heavy',1], ['bunker',4,1], ['arty',2], ['barracks',6]];
        for (const [t, n, front] of plan){
          if (!B[t] || count(t) >= n || !b.unlocked(t) || !b.roomFor(t)) continue;
          if (S.money >= B[t].cost) place(t, !!front);
          return;                                                  // nie stać → odkładaj
        }
        upgrade();
        return;
      }
      const order = [];
      if (count('refinery') < 2) order.push('refinery');
      if (count('barracks') < 2) order.push('barracks');
      if (count('rocket') < 1) order.push('rocket');
      if (count('radar') < 1 && S.wave >= 2) order.push('radar');
      if (count('workshop') < 1 && S.wave >= 3) order.push('workshop');
      if (count('factory') < 1 && S.wave >= 4) order.push('factory');
      if (count('barracks') < 4) order.push('barracks');
      if (count('rocket') < 2) order.push('rocket');
      if (count('lab') < 1 && S.wave >= 7) order.push('lab');
      if (count('arty') < 1 && S.wave >= 8) order.push('arty');
      if (count('heavy') < 1 && S.wave >= 9) order.push('heavy');
      order.push('bunker');
      for (const t of order) if (place(t)) break;
      upgrade();
    }
    // ROZKAZY: nalot na skupisko, desant za plecy, zryw przy zwarciu, głowica gdy naładowana
    function rozkazy(){
      if (!ord || !ord.cluster || !S.ord || !ROZKAZY) return;
      const g = ord.siloState(), c = ord.cluster('e', 90);
      if (g && g.left <= 0){ const t = c && c.n >= 8 ? c : S.bastion; ord.fireOrder('glowica', t.x - (t === S.bastion ? 60 : 0), t.y); }
      if (c && c.n >= 7 && ord.fireOrder('nalot', c.x, c.y) === '') return;
      const zwarcie = S.units.filter(u => u.side === 'p' && u.fireT > 0).length;
      if (zwarcie >= 10 && ord.fireOrder('zryw') === '') return;
      ord.fireOrder('desant', Math.max(cfg.BASE_R + 80, Math.min(S.bastion.x - 260, S.frontX + 20)), cfg.LANE_Y);
    }
    window.__botTick = function(){
      if (S.state === 'draft'){ const pick = (S.draft || []).find(c => c.repeat) || (S.draft || [])[S.draft.length - 1]; if (pick){ S.draftAt = 0; cards.takeCard(pick); } return; }      // bot nie ma palca: blokada przypadkowego dotyku go nie dotyczy
      if (S.state !== 'play') return;
      if (!S.ready) S.ready = true;
      S.speed = WOLNO ? SPEED : 0;                      // 0 = pętla gry nie liczy symulacji, robi to skrypt
      if (S.hq) M.hqMin = Math.min(M.hqMin, S.hq.hp / S.hq.maxHp);
      let ne = 0, np = 0; for (const u of S.units) u.side === 'e' ? ne++ : np++;
      M.peakE = Math.max(M.peakE, ne); M.peakP = Math.max(M.peakP, np);
      if (S.wave !== M.lw){
        M.lw = S.wave; const c = {}; for (const x of S.buildings) c[x.type] = (c[x.type] || 0) + 1;
        M.trace.push('f' + S.wave + ' ' + Math.round(M.gt) + 's · kr ' + Math.round(S.money) + ' · sztab ' + Math.round(100 * S.hq.hp / S.hq.maxHp) + '% · ['
          + Object.entries(c).map(([k, v]) => k + '×' + v).join(' ') + '] · my ' + np + ' / oni ' + ne + ' · cele ' + window.__front.SECT.filter(q => q.own === 1).length + '/' + window.__front.SECT.length + ' · linia ' + S.si + ' · T' + (S.tier || 1)
          + ' · bastion ' + Math.round(100*S.bastion.hp/S.bastion.maxHp) + '% · front ' + Math.round(100*(S.frontX - cfg.BASE_R)/(S.bastion.x - cfg.BASE_R)) + '% · ich baza ' + S.eBase.length);
      }
      build(); rozkazy();
      // przebieg liny: ile razy front przeszedł przez środek pola i jaka część czasu to walka obu stron
      const f = (S.frontX - cfg.BASE_R)/(S.bastion.x - cfg.BASE_R), side = f > 0.6 ? 1 : f < 0.4 ? -1 : 0;
      if (side && side !== M.side){ if (M.side) M.swing++; M.side = side; }
      M.n++; if (np >= 10 && ne >= 10) M.fight++;
      const r = en.eRatio(), bas = S.bastion.hp / S.bastion.maxHp;
      let want = 2;
      if (STYL === 'natarcie'){ if (S.wave < 2) want = 1; if (r < 0.9) want = 3; if (r < 0.6 || bas < 0.5 || (S.tier || 1) >= 3 || S.wave >= 40) want = 4; if (r > 1.8) want = 0; }
      else { if (S.wave < 2) want = 1; if (r < 0.6) want = 3; if (r < 0.35 || bas < 0.35) want = 4; if (r > 1.6) want = 0; }
      sim.setStance(want);
    };
    // Kawałek symulacji liczony wprost: `steps` kroków po 0.05 s, bot co sekundę gry.
    window.__run = function(steps){
      for (let i = 0; i < steps; i++){
        if (S.state !== 'play' && S.state !== 'draft') break;
        if (i % 20 === 0 || S.state === 'draft') window.__botTick();
        if (S.state === 'play' && S.ready){ sim.update(0.05); M.gt += 0.05; }
      }
    };
    // Bez WOLNO nikt nie ogląda obrazu, a programowe WebGL zjada wszystkie rdzenie: 4 klatki/s wystarczą,
    // żeby pętla gry domknęła stan (raport, przejście do następnej misji).
    const tick = (await import('/src/render.js')).app.ticker;
    if (!WOLNO) tick.maxFPS = 4;
    window.__obraz = on => { if (!WOLNO) on ? tick.start() : tick.stop(); };
    if (WOLNO){ const { app } = await import('/src/render.js');
      app.ticker.add(() => { if (S.state === 'play' && S.ready) M.gt += Math.min(0.05, app.ticker.deltaMS / 1000) * S.speed; }); }
  }, { SPEED, STYL, BUDOWA, WOLNO, ROZKAZY: E.ROZKAZY !== '0', USTAW: E.USTAW !== '0' });

  // ------------------------------ sterowanie ---------------------------------
  const go = async () => {          // odprawa misji: kliknij „naprzód", jeśli wisi
    await page.waitForTimeout(250);
    await page.evaluate(() => { const g = document.querySelector('[data-act="go"]'); if (g && !document.getElementById('menu').classList.contains('hidden')) g.click(); });
    await page.waitForTimeout(150);
  };
  const reset = () => page.evaluate(() => { const M = window.__m; M.gt = 0; M.hqMin = 1; M.peakE = 0; M.peakP = 0; M.trace = []; M.lw = -1; M.side = M.swing = M.n = M.fight = 0; });
  const snap = () => page.evaluate(() => { const S = window.__front.S, M = window.__m;
    return { id: S.mission ? S.mission.id : 'skirmish', st: S.state, wave: S.wave, gt: M.gt, hq: Math.round(M.hqMin * 100),
             lost: S.stat ? S.stat.lost : 0, pk: S.stat ? S.stat.pKill : 0, pe: M.peakE, pp: M.peakP, bld: S.buildings.length, why: S.endReason || '',
             bas: S.bastion && S.bastion.maxHp ? Math.round(100 * (1 - Math.max(0, S.bastion.hp) / S.bastion.maxHp)) : 0,
             inc: S.stat ? Math.round(Object.values(S.stat.inc).reduce((a, v) => a + v, 0) / Math.max(1, M.gt) * 60) : 0, ek: S.stat ? S.stat.eKill : 0,
             sw: M.swing, fi: Math.round(100*M.fight/Math.max(1, M.n)), ord: S.ord ? Object.entries(S.ord.used).map(([k, v]) => k[0] + v).join('') : '',
             mods: S.run ? S.run.mods.map(m => m.id).join('+') : '', eb: S.eBase.length,
             target: !!(S.bastion && S.bastion.target), doc: S.doc ? S.doc.name : '', trace: M.trace.join('\n     ') }; });
  // Jedna próba: graj do końca misji albo do limitu czasu gry.
  async function play(id){
    await reset();
    if (id.startsWith('skirmish')) await page.evaluate(() => window.__obraz(false));     // w grze dowolnej obraz w ogóle stoi
    for (;;){
      const s = await page.evaluate(n => { if (n) window.__run(n); else window.__botTick();
        const S = window.__front.S; return { st: S.state, id: S.mission ? S.mission.id : 'skirmish', gt: window.__m.gt }; }, WOLNO ? 0 : 400);
      if (s.id !== id){ const r = await snap(); return { ...r, id, st: 'win', auto: true, gt: s.gt }; }   // misja 1 sama przechodzi do drugiej
      if (s.st === 'win' || s.st === 'over') break;
      if (s.gt > MAXGRA){ const r = await snap(); r.st = 'limit'; await page.evaluate(() => window.__obraz(true)); return r; }
      await page.waitForTimeout(WOLNO ? 250 : id.startsWith('skirmish') ? 0 : 300);                                                       // klatka: pętla gry domyka stan
    }
    await page.evaluate(() => window.__obraz(true)); await page.waitForTimeout(WOLNO ? 150 : 450);
    const r = await snap();
    // Misja z odjazdem kamery (m1) po wygranej SAMA przechodzi do następnej —
    // trzeba to przeczekać, inaczej odjazd dokończy się w środku kolejnej próby.
    for (let t = 0; t < 40 && await page.evaluate(() => !!window.__front.S.outro); t++) await page.waitForTimeout(200);
    const now = await page.evaluate(() => { const S = window.__front.S; return S.mission ? S.mission.id : 'skirmish'; });
    if (now !== id) r.auto = true;
    return r;
  }
  const line = (tag, r) => `${tag}: ${r.st === 'win' ? 'WYGRANA' : r.st === 'over' ? 'porażka' : 'limit czasu'} · fala ${r.wave} · ${fmt(r.gt)} · sztab min ${r.hq}% · stracone ${r.lost}`
    + ` · polegli ${r.pk} · szczyt wróg/my ${r.pe}/${r.pp} · budynki ${r.bld}` + (r.target ? ` · bastion zniszczony w ${r.bas}%` : '')
    + (r.id.startsWith('skirmish') ? ` · ${r.doc} [${r.mods}] · zabici ${r.ek} · ${r.inc} kr/min · ich baza ${r.eb} · wahnięcia ${r.sw} · walka ${r.fi}% czasu · rozkazy ${r.ord || '—'}` : '') + (r.st === 'over' && r.why ? ` · ${r.why}` : '');
  const summary = (tag, res) => { const w = res.filter(r => r.st === 'win'), hq = res.map(r => r.hq);
    console.log(`== ${tag}: ${w.length}/${res.length} · czas ${w.length ? fmt(w.reduce((a, r) => a + r.gt, 0) / w.length) : '—'}`
      + ` · sztab min ${Math.min(...hq)}–${Math.max(...hq)}% · stracone śr. ${Math.round(res.reduce((a, r) => a + r.lost, 0) / res.length)}`); };
  const start = async id => {
    if (ESC != null) await page.evaluate(e => localStorage.setItem('front.meta', JSON.stringify({ v:2, runs:0, wins:0, esc:e, history:[] })), ESC);
    await page.evaluate(m => window.__front.startMission(m), id); await go(); };

  if (!KAMPANIA){
    const id = MISJA || 'skirmish', res = [];
    for (let k = 1; k <= RUNS; k++){
      await start(id);
      const r = await play(id); res.push(r);
      console.log(line(`${id} ${k}`, r)); if (TRACE) console.log('     ' + r.trace);
    }
    summary(`${id} (${STYL}, budowa ${BUDOWA})`, res);
  } else {
    const i0 = Math.max(0, ORDER.indexOf(E.OD || 'm1')), i1 = ORDER.indexOf(E.DO || 'm6');
    await start('m1');
    for (let i = 0; i <= i1; i++){
      const id = ORDER[i], n = i < i0 ? 1 : RUNS, res = [];
      const cur = await page.evaluate(() => window.__front.S.mission.id);
      if (cur !== id){ console.log(`!! oczekiwano ${id}, jest ${cur}`); break; }
      let last;
      for (let k = 1; k <= n; k++){
        if (k > 1){ await page.evaluate(() => window.__front.restartMission()); await go(); }
        last = await play(id); res.push(last);
        console.log(line(`${id} ${k}`, last)); if (TRACE) console.log('     ' + last.trace);
        if (last.auto) break;
      }
      summary(`${id} (kampania, ${STYL})`, res);
      if (i === i1) break;
      // dalej idziemy z WYGRANEGO przebiegu — baza przechodzi do następnej misji
      for (let t = 1; last.st !== 'win' && t <= 5; t++){
        await page.evaluate(() => window.__front.restartMission()); await go();
        last = await play(id); console.log(`   dogrywka ${t}: ${last.st === 'win' ? 'wygrana' : 'porażka'}`);
      }
      if (last.st !== 'win'){ console.log(`!! bot nie przeszedł ${id} — kampania stoi`); break; }
      if (!last.auto) await page.evaluate(() => window.__front.nextMission());
      await page.waitForTimeout(500); await go();
    }
  }
  if (errors.length) console.log('BŁĘDY JS:', errors);
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
