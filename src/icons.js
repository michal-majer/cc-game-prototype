/* =========================================================================
   FRONT — IKONY. Plik robi tools/ikony.py: rysunki leżą tam, tu są tylko nazwy.
   `I.moc` to znak z naszego kroju (działa też w napisach Pixi), `ic('moc')` to
   gotowy element do HTML.
   ========================================================================= */
export const I = {
  walka:'\uE000',  elita:'\uE001',  obrona:'\uE002',  magazyn:'\uE003',  warsztat:'\uE004',  los:'\uE005',
  boss:'\uE006',  ok:'\uE007',  kredyty:'\uE008',  sklad:'\uE009',  lacznosc:'\uE00A',  bateria:'\uE00B',
  most:'\uE00C',  zryw:'\uE00D',  ostrzal:'\uE00E',  nalot:'\uE00F',  desant:'\uE010',  napalm:'\uE011',
  oslona:'\uE012',  glowica:'\uE013',  cofnij:'\uE014',  trzymaj:'\uE015',  naprzod:'\uE016',  busola:'\uE017',
  bank:'\uE018',  choragiew:'\uE019',  tryby:'\uE01A',  radio:'\uE01B',  koszary:'\uE01C',  schron:'\uE01D',
  helm:'\uE01E',  amunicja:'\uE01F',  plyty:'\uE020',  turbo:'\uE021',  metka:'\uE022',  kronika:'\uE023',
  lup:'\uE024',  mlot:'\uE025',  mapa:'\uE026',  wybuch:'\uE027',  granat:'\uE028',  krzyz:'\uE029',
  podwojny:'\uE02A',  trabka:'\uE02B',  worki:'\uE02C',  rozpoznanie:'\uE02D',  lowca:'\uE02E',  mur:'\uE02F',
  zdobycz:'\uE030',  klucz:'\uE031',  moc:'\uE032',  ruda:'\uE033',  kratki:'\uE034',  radar:'\uE035',
  gwiazda:'\uE036',  baza:'\uE037',  front:'\uE038',  izo:'\uE039',  skos:'\uE03A',  nowa:'\uE03B',
  glosnik:'\uE03C',  cisza:'\uE03D',  pauza:'\uE03E',  graj:'\uE03F',  szybko:'\uE040',  menu:'\uE041',
  wstecz:'\uE042',  dalej:'\uE043',  zamknij:'\uE044',  przesun:'\uE045',  rozbierz:'\uE046',  kopiuj:'\uE047',
  wojsko:'\uE048',  czas:'\uE049',  klodka:'\uE04A',  wyzej:'\uE04B',  nizej:'\uE04C',  uwaga:'\uE04D',
  slawa:'\uE04E',  pocisk:'\uE04F',  pancerz:'\uE050',  punkt:'\uE051',  nuta:'\uE052',  film:'\uE053',
  telefon:'\uE054',
};
export const ic = (n, cls = '') => `<i class="ic ${cls}" aria-hidden="true">${I[n] || n}</i>`;
