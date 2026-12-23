# FRONT: plan, żeby gra na siebie zarobiła

Stan na 23.12.2026. Kierunek po rozmowie z właścicielem: **telefon i reklamy**. Wcześniejsza wersja tego
planu stawiała na płatną grę na Steamie; Steam zostaje jako możliwy drugi krok.

## Co sprzedajemy

Bitwę lądową, która wygląda jak z Red Alerta, a gra się w nią jak w Warpipsa: 1–2 minuty na bitwę,
15–20 minut na wyprawę, jedna ręka na telefonie. Mało kliknięć, każde waży.

## Na czym zarabiamy

Na **reklamach za nagrodę**, które gracz sam włącza: druga szansa, inne karty, podwójna sława, korpus na
próbę. Nie kupujemy reklam, żeby przyprowadzać graczy (decyzja właściciela, 23.12.2026).

| co | liczba | źródło |
|---|---|---|
| Reklama za nagrodę, 1000 obejrzeń, Europa | ok. 5,1 $ Android, 8,9 $ iOS (Q4 2024, odczyt z wykresu) | [Appodeal przez Playio](https://blog.playio.co/mobile-game-ecpm-benchmarks-2026) |
| To samo w USA | ok. 16,5 $ Android, 19,6 $ iOS | [Playio](https://blog.playio.co/rewarded-ad-benchmarks-2026) |
| Gracze, którzy wracają: następnego dnia, po 7 i po 30 dniach | 22%, 3,4–3,9%, ok. 0,7% (mediana) | [GameAnalytics przez GGA](https://gamegrowthadvisor.com/blog/2026-03-17-mobile-game-kpis-benchmarks-2026/) |

**Ile to daje:** przy trzech obejrzanych reklamach na gracza dziennie (założenie) każdy 1000 grających
dziennie to około 460–800 $ miesięcznie w Europie i 1500–1800 $ w USA. Przychód rośnie więc z trzech rzeczy,
w tej kolejności: ilu gra dziennie, ilu wraca, ile reklam ogląda jeden gracz.

W jednej wyprawie jest najwyżej sześć okazji: próba korpusu, trzy razy inne karty, druga szansa i sława.
Więcej miejsc dokładamy dopiero, gdy pomiar pokaże, że te są używane.

## Zasady reklam

Wszystkie są w kodzie (`src/reklama.js`, limity w `src/run.js`).

| miejsce | nagroda | limit |
|---|---|---|
| Sztab padł | powtórka bitwy, sztab ma co najmniej połowę wytrzymałości | raz na wyprawę |
| Nagroda po bitwie | trzy inne karty | raz na front |
| Koniec wyprawy | podwójna sława, czyli szybsze odblokowania | raz na wyprawę |
| Zablokowany korpus | jedna wyprawa tym korpusem | każdy raz dziennie |

- Reklama tylko na życzenie i nigdy w trakcie bitwy. Nagroda jest napisana na przycisku.
- Żaden korpus, karta ani trofeum nie jest tylko za reklamę: wszystko da się odblokować graniem.
- W Rozkazie dnia reklama nie zmienia wyniku, bo wtedy tabela nic by nie znaczyła.
- Gdy reklamy nie ma, przycisku nie ma. To też wymóg portali
  ([CrazyGames](https://docs.crazygames.com/requirements/ads/)).
- Reklam wymuszonych między bitwami nie dokładamy, dopóki nie zmierzymy powrotów bez nich.

## Kolejność

1. **CrazyGames albo Poki.** Gra już działa w przeglądarce, a portal sam przyprowadza graczy i daje reklamy.
   Najtańszy sposób, żeby poznać prawdziwe powroty. Potrzebne konto spółki na portalu.
2. **Pomiar.** Ilu kończy pierwszą bitwę, ilu zaczyna drugą wyprawę, ilu wraca jutro, ilu ogląda reklamę i gdzie.
3. **Android przez Capacitor + AdMob**, potem iOS. Potrzebne konta w Google Play i AdMob, polityka
   prywatności i okno zgody na reklamy (RODO). Najpierw test wydajności na słabszym telefonie.
4. **Treść:** odblokowania kończą się przy 700 sławy, a podwajanie za reklamę to jeszcze przyspiesza.
   Potrzeba czwartego i piątego korpusu, około 20 trofeów i trzech bossów więcej.
5. **Chiński uproszczony i kolejne języki**, gdy angielska wersja pokaże zainteresowanie. To jeden plik na język.
6. **Do rozważenia później:** jednorazowy zakup, który usuwa reklamy, oraz Steam.

## Kiedy przestać dokładać pieniędzy

- Mniej niż 60% nowych graczy kończy pierwszą bitwę: poprawiamy wejście w grę, nie treść.
- Następnego dnia wraca mniej niż 22% (mediana rynku): poprawiamy powód do powrotu, nie reklamy.
- Reklamę ogląda mniej niż 15% grających: nagrody są źle dobrane.

Pierwszy i trzeci próg to moja propozycja, nie norma branżowa.
