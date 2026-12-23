#!/usr/bin/env python3
"""FRONT — ikony i kroje pisma.

Rysunki ikon leżą niżej jako ścieżki SVG na siatce 24×24 (y w dół). Skrypt robi z nich
krój `assets/fonts/ikony.woff2` i mapę nazw `src/icons.js`, więc ta sama ikona działa
w interfejsie (DOM) i w napisach na polu (Pixi).

Zapis elementu:  f: wypełnienie   s<w>: kreska   r<w>: kreska zaokrąglona
                 x: wycięcie      z<w>: wycięcie kreską
Kolejność ma znaczenie: każdy element działa na to, co już jest.

Uruchomienie:  pip install fonttools brotli skia-pathops  &&  python3 tools/ikony.py
Kroje tekstu (Saira, Saira Stencil One — licencja OFL) są już przycięte do polskich znaków;
`python3 tools/ikony.py kroje <katalog z @fontsource>` przycina je od nowa.
"""
import math, os, sys
from pathops import Path, op, PathOp, LineCap, LineJoin, simplify
from fontTools.svgLib.path import parse_path
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.t2CharStringPen import T2CharStringPen
from fontTools.pens.transformPen import TransformPen

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
P = lambda r, a, cx=12, cy=12: (cx + r*math.cos(math.radians(a)), cy + r*math.sin(math.radians(a)))
poly = lambda pts: 'M' + ' L'.join(f'{x:.3f} {y:.3f}' for x, y in pts) + 'Z'
circ = lambda x, y, r: f'M{x-r} {y}A{r} {r} 0 1 1 {x+r} {y}A{r} {r} 0 1 1 {x-r} {y}Z'
star = lambda R, r, n=5, cx=12, cy=12, a0=-90: poly([P(R if i % 2 == 0 else r, a0 + i*180/n, cx, cy) for i in range(n*2)])
def sector(r0, r1, a0, a1, cx=12, cy=12):
    a, b, c, d = P(r1, a0, cx, cy), P(r1, a1, cx, cy), P(r0, a1, cx, cy), P(r0, a0, cx, cy)
    return f'M{a[0]:.3f} {a[1]:.3f}A{r1} {r1} 0 0 1 {b[0]:.3f} {b[1]:.3f}L{c[0]:.3f} {c[1]:.3f}A{r0} {r0} 0 0 0 {d[0]:.3f} {d[1]:.3f}Z'
def gear(R, r, n):
    pts = []
    for i in range(n):
        for k, q in ((-.30, r), (-.18, R), (.18, R), (.30, r)): pts.append(P(q, (i + k)*360/n - 90))
    return poly(pts)
bag = lambda x, y, w, h=4.4: f'M{x+1.5} {y}H{x+w-1.5}Q{x+w} {y} {x+w} {y+h/2}Q{x+w} {y+h} {x+w-1.5} {y+h}H{x+1.5}Q{x} {y+h} {x} {y+h/2}Q{x} {y} {x+1.5} {y}Z'
TARCZA = 'M12 1.8L20.6 4.9V11.4C20.6 17 16.9 20.5 12 22.5C7.1 20.5 3.4 17 3.4 11.4V4.900Z'
KLUCZ = ['s3.6:M5.800 18.200L14.500 9.500', 'f:' + circ(16.4, 7.6, 5.4), 'x:M15 9L15 5.600L20.600 0L25 4.400L18.400 9Z', 'f:' + circ(5.8, 18.2, 3), 'x:' + circ(5.8, 18.2, 1.15)]
MLOT = ['s3:M3.800 20.200L13 11', 'f:M9.400 6.200L13 2.600L21.400 11L17.800 14.600L15.600 12.400L14 13.400L10.600 10L11.600 8.400Z']
SKRZYNIA = ['f:M1.500 3.500H22.500V8.900H1.500ZM3 10.500H21V21.500H3Z', 'x:M8.800 10H15.200V13.900H8.800Z', 'f:M10.600 10H13.400V12.300H10.600Z']

IK = {
  # punkty na mapie sztabowej
  'walka':   ['s2.8:M3.200 3.200L17 17', 's2.5:M13.200 19.800L19.800 13.200', 's3:M17 17L21 21', 'z5.6:M20.800 3.200L7 17', 's2.8:M20.800 3.200L7 17', 's2.5:M10.800 19.800L4.200 13.200', 's3:M7 17L3 21'],
  'elita':   ['f:M12 2C6.200 2 3 5.900 3 10.500C3 13.700 4.600 15.800 6.600 16.900V19.400H17.400V16.900C19.400 15.800 21 13.700 21 10.500C21 5.900 17.800 2 12 2Z', 'f:M7.600 20.300H16.400V22.400H7.600Z', 'x:M5.600 10L10.400 9L10.700 12.800L7.200 14Z', 'x:M18.400 10L13.600 9L13.300 12.800L16.800 14Z', 'x:M12 13.700L13.500 16.600H10.500Z', 'z1:M9.800 18V22.600M12 18V22.600M14.200 18V22.600'],
  'obrona':  ['f:' + TARCZA, 'x:M12 4.600L18.200 6.800V11.400C18.200 15.500 15.700 18.200 12 19.900C8.300 18.200 5.800 15.500 5.800 11.400V6.800Z', 's2.3:M8 11L12 7.900L16 11M8 15.400L12 12.300L16 15.400'],
  'magazyn': SKRZYNIA,
  'warsztat':MLOT + ['z5.4:M18.200 18.200L10 10'] + ['s3.2:M18.600 18.600L9 9', 'f:' + circ(7.2, 7.2, 4.9), 'x:M8.600 8.600L5.200 8.600L-0.500 3L3 -0.500L8.600 5.200Z'],
  'los':     ['s3.4:M7 8.600C7 5.400 9.200 3.700 12.100 3.700C15 3.700 17.100 5.400 17.100 8C17.100 11.400 12.200 11.600 12.200 15.600', 'f:M10.400 17.800H14V21.400H10.400Z'],
  'boss':    ['f:' + circ(12, 12, 11), 'x:' + circ(12, 12, 9), 'f:' + star(8, 3.3, 5, 12, 12.6)],
  'ok':      ['s3.8:M3.800 12.400L9.600 18.200L20.400 6'],
  # punkty na polu
  'kredyty': ['f:' + circ(12, 12, 10.4), 'z2.4:M8.800 6.300V17.700M16 6.300L10.200 12L16 17.700'],
  'sklad':   ['f:M2.500 13.800H11.100V22H2.500ZM12.900 13.800H21.500V22H12.900Z', 'z1.5:M2 17H11.500M12.500 17H22', 'f:M12 1.600L17.600 7.400H14V11.800H10V7.400H6.400Z'],
  'lacznosc':['f:' + circ(12, 8, 2.4), 's2.2:M12 9L7.300 22M12 9L16.700 22M9 17.800H15', 's2.1:M7.900 12.200A5.900 5.900 0 0 1 7.900 3.800M16.100 12.200A5.900 5.900 0 0 0 16.100 3.800M4.800 15A9.900 9.900 0 0 1 4.800 1M19.200 15A9.900 9.900 0 0 0 19.200 1'],
  'bateria': ['s3.4:M7.500 13.500L21.600 4.600', 's2.2:M19.300 3L22.600 8.300', 's2.4:M8.500 16.500L1.800 21', 'f:' + circ(9.5, 16.4, 5.4), 'x:' + circ(9.5, 16.4, 3), 'f:' + circ(9.5, 16.4, 1.4)],
  'most':    ['f:M1.500 14.600H22.500V17.200H1.500ZM3.400 17H6.400V21.800H3.400ZM17.600 17H20.600V21.800H17.600Z', 's2.2:M3.600 15C5.600 6.400 18.400 6.400 20.400 15', 's1.7:M8 9.600V15M12 8.600V15M16 9.600V15'],
  # rozkazy i wsparcie
  'zryw':    ['f:M2.500 3.600H7.700L13.500 12L7.700 20.400H2.500L8.300 12ZM11.300 3.600H16.500L22.300 12L16.500 20.400H11.300L17.100 12Z'],
  'ostrzal': ['f:M3.600 2H8V8.400L5.800 12.800L3.600 8.400ZM16 2H20.400V8.400L18.200 12.800L16 8.400ZM9.800 7.200H14.200V13.600L12 18L9.800 13.600Z', 'z1.2:M3 4.400H21M9 9.600H15', 's2.4:M2 21.200H8.400L10.200 19.400M22 21.200H15.600L13.800 19.400'],
  'nalot':   ['f:M12 1L14 6V9.600L22.500 15.400V18.200L14 15.600V19L16.800 21V22.800L12 21.500L7.200 22.800V21L10 19V15.600L1.500 18.200V15.400L10 9.600V6Z'],
  'desant':  ['f:M1.600 11.200C1.600 5 6.400 1.600 12 1.600C17.600 1.600 22.400 5 22.400 11.200L18.900 9.700L15.400 11.200L12 9.700L8.600 11.200L5.100 9.700Z', 's1.5:M2.600 11L10.800 18M21.400 11L13.200 18M8.700 11L11.300 18M15.300 11L12.700 18', 'f:M8.800 16.800H15.200V22.600H8.800Z', 'z1.2:M12 16V23'],
  'napalm':  ['f:M12.700 1C13.200 5.800 19 8.400 19 14.700C19 19.300 16 22.700 12 22.700C8 22.700 5 19.500 5 15.200C5 11.700 7.200 10 8 7.200C9.400 8.200 10.100 9.500 10.100 11C12.200 8.700 13.200 5.200 12.700 1Z', 'x:M12.100 13.200C13.700 15.200 14.900 16.200 14.900 18C14.900 19.700 13.600 20.700 12 20.700C10.400 20.700 9.100 19.700 9.100 18C9.100 16.200 11.200 15.300 12.100 13.200Z'],
  'oslona':  ['f:' + TARCZA, 'x:M12 4.800L18 6.900V11.400C18 15.400 15.600 18 12 19.700Z'],
  'glowica': ['f:' + circ(12, 12.6, 2.3), 'f:' + sector(4, 10.8, -120, -60, 12, 12.6), 'f:' + sector(4, 10.8, 0, 60, 12, 12.6), 'f:' + sector(4, 10.8, 120, 180, 12, 12.6)],
  'cofnij':  ['f:M11.500 3.500L2.500 12L11.500 20.500V15.400H21.500V8.600H11.500Z'],
  'trzymaj': ['f:M4.500 4.500H19.500V19.500H4.500Z'],
  'naprzod': ['f:M12.500 3.500L21.500 12L12.500 20.500V15.400H2.500V8.600H12.500Z'],
  # trofea
  'busola':  ['f:' + circ(12, 12, 10.6), 'x:' + circ(12, 12, 8.4), 'f:M17.400 6.600L13.900 13.900L6.600 17.400L10.100 10.100Z', 'x:' + circ(12, 12, 1.3)],
  'bank':    ['f:M2.200 16.800H15.200V21.600H2.200ZM5.500 10.900H18.500V15.700H5.500ZM8.800 5H21.800V9.800H8.800Z', 'z1.5:M5.400 16.500V22M8.700 16.500V22M12 16.500V22M8.700 10.600V16M12 10.600V16M15.300 10.600V16M12 4.700V10M15.300 4.700V10M18.600 4.700V10'],
  'choragiew':['s2.500:M4.600 1.500V22.500', 'f:M6.800 2.600H21.500L17.600 8L21.500 13.400H6.800Z'],
  'tryby':   ['f:' + gear(11, 8.2, 8), 'x:' + circ(12, 12, 3.6)],
  'radio':   ['f:M5 8H19V22.500H5Z', 'x:M7.300 10.400H16.700V14.400H7.300Z', 'x:' + circ(9.4, 18.2, 1.7), 'z1.6:M13 17H16.800M13 19.600H16.800', 's2.200:M8 8.500V1.200'],
  'koszary': ['f:M12 2.600L23 21.400H1Z', 'x:M12 10.400L17 21.400H7Z', 's1.8:M12 9V22'],
  'schron':  ['f:M1.500 20.800V13L6 7H18L22.500 13V20.800Z', 'x:M6.400 11.400H17.600V14.200H6.400Z', 'f:M10.900 2.800H13.100V7.400H10.900Z'],
  'helm':    ['f:M2.600 14.400C2.600 7.400 6.600 3.400 12 3.400C17.400 3.400 21 7.400 21 13.200L22.800 15V17.600H15.800L13.600 15.500H2.600Z', 's1.900:M6.600 16.500C7.600 20.200 10.400 21.600 13.600 20.900'],
  'amunicja':['f:' + ''.join(f'M{x} 9C{x} 5.300 {x+1.2} 3 {x+2.3} 1.800C{x+3.4} 3 {x+4.6} 5.300 {x+4.6} 9V22.200H{x}Z' for x in (2.6, 9.7, 16.8)), 'x:M2 10.200H22V11.600H2ZM2 18.600H22V20H2Z'],
  'plyty':   ['f:M5.200 2.400H18.800L21.600 5.200V18.800L18.800 21.600H5.200L2.400 18.800V5.200Z'] + ['x:' + circ(x, y, 1.35) for x in (6.4, 17.6) for y in (6.4, 17.6)] + ['z2:M7 13.500L12 8.500L17 13.500M7 17L12 12L17 17'],
  'turbo':   ['s2.7:M4.300 18A9.600 9.600 0 1 1 19.700 18', 's2.6:M12 13.600L17 7.600', 'f:' + circ(12, 13.6, 2.6), 's2:M4 21.600H20'],
  'metka':   ['f:M11.800 1.800H22.200V12.200L11.800 22.600L1.400 12.200Z', 'x:' + circ(17.8, 6.2, 1.8), 'z2.2:M7.200 12.200L11.800 16.800'],
  'kronika': ['f:M3.600 2.400H20V21.600H6.600C4.800 21.600 3.600 20.500 3.600 18.800Z', 'x:M6.400 16.800H17.600V19H6.400Z', 'z1.700:M7.500 7H16M7.500 10.600H13.500'],
  'lup':     ['f:M8.600 1.800H15.400L14 6C18.400 7.800 21 12 21 16.200C21 20.200 17.800 22 12 22C6.200 22 3 20.200 3 16.200C3 12 5.600 7.800 10 6Z', 'z2:M10 11V18.400M14.800 11L11 14.700L14.800 18.400'],
  'mlot':    MLOT + ['s1.900:M17 18V22M20.500 17L23 19.500'],
  'mapa':    ['f:M1.600 5.400L8.300 2.600V18.600L1.600 21.400ZM9.700 2.600L14.900 5.400V21.400L9.700 18.600ZM16.300 5.400L22.400 2.600V18.600L16.300 21.400Z'],
  'wybuch':  ['f:' + star(11.4, 5.6, 9), 'x:' + star(5.6, 3, 7)],
  'granat':  ['f:M11 7.500C15.600 7.500 18.400 10.600 18.400 14.800C18.400 19.200 15.400 22.400 11 22.400C6.600 22.400 3.600 19.200 3.600 14.800C3.600 10.600 6.400 7.500 11 7.500Z', 'z1.400:M3 12.800H19M3 17.200H19M8.400 7V23M13.600 7V23', 'f:M8 2.200H14V6.600H8Z', 's2.200:M13.500 3.400H18L20.600 8.800'],
  'krzyz':   ['f:M8.600 2.500H15.400V8.600H21.500V15.400H15.400V21.500H8.600V15.400H2.500V8.600H8.600Z'],
  'podwojny':['f:M7.800 7.800H22V22H7.800Z', 'z2.200:M11 14.900H18.800M14.900 11V18.800', 's2.600:M3.300 17V3.300H17'],
  'trabka':  ['f:M1.400 9.600L13.500 8.700L22.500 2.600V17L13.500 12.700L1.400 12.400Z', 's2.100:M6 12V15.600C6 20.600 15.600 20.600 15.600 15.600V12.500'],
  'worki':   ['f:' + ''.join(bag(x, 16.8, 6.4) for x in (1.6, 8.8, 16)) + ''.join(bag(x, 11, 6.4) for x in (5.2, 12.400)) + bag(8.8, 5.2, 6.4)],
  'rozpoznanie':['f:' + circ(12, 12, 10.6), 'x:' + circ(12, 12, 8.600), 's1.700:' + circ(12, 12, 4.6), 'f:' + sector(0.01, 9, -80, -30), 'f:' + circ(7.6, 15, 1.5)],
  'lowca':   ['f:' + circ(12, 12, 8.200), 'x:' + circ(12, 12, 5.800), 's2.500:M12 0.800V7.500M12 16.500V23.200M0.800 12H7.500M16.500 12H23.200', 'f:' + circ(12, 12, 1.900)],
  'mur':     ['f:M1.500 14.500H22.500V21.500H1.500Z', 'z1.500:M1 18H23M8 14V18M16 14V18M12 18V22', 's3.300:M5.500 10.600L12 4.400L18.500 10.600'],
  'zdobycz': ['f:M2.500 9.500H16.500V21.500H2.500Z', 'z1.900:M2 14.800H17M9.500 9V15', 's2.900:M18 1.500V10.500M13.500 6H22.500'],
  'klucz':   KLUCZ,
  # partia z bazą
  'moc':     ['f:M14.600 1L3.800 13.800H10.600L8.800 23L20.200 9.600H13.200Z'],
  'ruda':    ['f:M12 1.200L16.400 7.600V21.500H7.600V7.600ZM6.200 10.400V21.500H1.800V15ZM17.800 12.400L22.200 16.400V21.500H17.800Z', 'z1.300:M12 1V22M7.500 9.400L12 12.500L16.500 9.400'],
  'kratki':  ['f:M2.500 2.500H10.800V10.800H2.500ZM2.500 13.200H10.800V21.500H2.500ZM13.200 2.500H21.500V10.800H13.200Z', 's2.800:M17.400 13.400V21.800M13.200 17.600H21.600'],
  'radar':   ['f:M3 6.600L17.400 21C9.400 24 0 14.600 3 6.600Z', 's2.200:M9.600 14.400L15.400 8.600', 'f:' + circ(16.200, 7.800, 2.300), 's2.200:M15.400 1.900A6.700 6.700 0 0 1 22.100 8.600'],
  'gwiazda': ['f:' + star(11, 4.500, 5, 12, 12.800)],
  'baza':    ['f:M12 2L23 11.400H19.600V21.500H14.600V14.600H9.400V21.500H4.400V11.400H1Z'],
  # interfejs
  'front':   ['s2.700:M2.800 8.500V2.800H8.500M15.500 2.800H21.200V8.500M21.200 15.500V21.200H15.500M8.500 21.200H2.800V15.500', 'f:' + circ(12, 12, 3.200)],
  'izo':     ['s2.200:M12 2.200L20.800 7V17L12 21.800L3.200 17V7ZM3.600 7.200L12 12L20.400 7.200M12 12V21.500'],
  'skos':    ['s2.300:M7.200 5.200H22L16.800 18.800H2Z', 's1.600:M14.600 5.200L9.400 18.800M4.600 12H19.400'],
  'nowa':    ['s2.900:M19.600 13A7.700 7.700 0 1 1 15.800 5.300', 'f:M12.800 0.800L21 4.400L14.600 10.800Z'],
  'glosnik': ['f:M2 8.500H6.600L12.600 3.400V20.600L6.600 15.500H2Z', 's2.200:M15.200 8.400A5.200 5.200 0 0 1 15.200 15.600M18 5.200A9.600 9.600 0 0 1 18 18.800'],
  'cisza':   ['f:M2 8.500H6.600L12.600 3.400V20.600L6.600 15.500H2Z', 's2.500:M15.200 8.800L21.600 15.200M21.600 8.800L15.200 15.200'],
  'pauza':   ['f:M4.800 4H10V20H4.800ZM14 4H19.200V20H14Z'],
  'graj':    ['f:M5 3L20.500 12L5 21Z'],
  'szybko':  ['f:M2.500 4L12 12L2.500 20ZM12.500 4L22 12L12.500 20Z'],
  'menu':    ['s3:M3 5.500H21M3 12H21M3 18.500H21'],
  'wstecz':  ['s3.400:M15.500 3.500L7 12L15.500 20.500'],
  'dalej':   ['s3.400:M8.500 3.500L17 12L8.500 20.500'],
  'zamknij': ['s3.200:M4.500 4.500L19.500 19.500M19.500 4.500L4.500 19.500'],
  'przesun': ['s2.500:M12 5V19M5 12H19', 'f:M12 0.800L16 5.800H8ZM12 23.200L16 18.200H8ZM0.800 12L5.800 8V16ZM23.200 12L18.200 8V16Z'],
  'rozbierz':['f:M3 21.500V10.500L12 3L15.500 6L12.800 9.200L16.600 12.800L13.800 16L16 21.500ZM18.200 8.400L21 10.700V21.500H18.600L16.800 16.600L19.800 13Z'],
  'kopiuj':  ['f:M8 7H21.500V22H8Z', 'x:M10.300 9.300H19.200V19.700H10.300Z', 's2.300:M3.600 17V3.200H16'],
  'wojsko':  ['f:M12 2C15 2 17 4 17 6.800L18.400 8.400H5.600L7 6.800C7 4 9 2 12 2ZM8 9.600H16C16 12 14.400 13.600 12 13.600C9.600 13.600 8 12 8 9.600ZM2.600 22C2.600 17.400 6 15.400 9 14.800L12 17.400L15 14.800C18 15.400 21.400 17.400 21.400 22Z'],
  'czas':    ['f:' + circ(12, 12, 10.600), 'x:' + circ(12, 12, 8.200), 's2.300:M12 6.200V12.400L16.200 15'],
  'klodka':  ['f:M3.800 10.400H20.200V22H3.800Z', 's2.700:M7.600 11V7.400A4.400 4.400 0 0 1 16.400 7.400V11', 'x:M10.800 14H13.200V18.600H10.800Z'],
  'wyzej':   ['f:M12 2.500L21 12.400H15.200V21.500H8.800V12.400H3Z'],
  'nizej':   ['f:M12 21.500L21 11.600H15.200V2.500H8.800V11.600H3Z'],
  'uwaga':   ['f:M12 1.800L23.200 21.800H0.800Z', 'x:M10.700 8.400H13.300L12.900 15.200H11.100ZM10.800 16.600H13.200V19H10.800Z'],
  'slawa':   ['f:' + star(6.600, 2.800, 5, 12, 9.600), 's2.300:M6.300 2.600C2.600 6.200 2.200 13 7.600 17M17.700 2.600C21.400 6.200 21.800 13 16.400 17', 'f:M7 18.600H17V22H7Z'],
  'pocisk':  ['f:M7.800 9.600C7.800 5.600 9.800 2.800 12 1.200C14.200 2.800 16.200 5.600 16.200 9.600V22.500H7.800Z', 'x:M7 11.400H17V13H7ZM7 18.600H17V20H7Z'],
  'pancerz': ['f:' + TARCZA],
  'punkt':   ['f:M12 3L21 12L12 21L3 12Z'],
  'nuta':    ['f:M8 3.200L20.500 1V16.600H17.700V6.600L10.800 7.900V19H8Z', 'f:' + circ(7.100, 19, 3.700), 'f:' + circ(16.800, 16.600, 3.700)],
  'film':    ['f:M2 4.500H22V19.500H2Z', 'x:M9.300 7.800L16.800 12L9.300 16.200Z'],
  'telefon': ['f:M8 2.500H16Q17.500 2.500 17.500 4V20Q17.500 21.500 16 21.500H8Q6.500 21.500 6.500 20V4Q6.500 2.500 8 2.500Z', 'x:M8.500 5H15.500V17H8.500Z', 'x:' + circ(12, 19.200, 1), 's2:M3.500 8V16M20.500 8V16', 's1.600:M0.900 10V14M23.100 10V14'],
}

def glyph(items):
    out = Path()
    for it in items:
        k, d = it.split(':', 1); p = Path(); parse_path(d, p.getPen(glyphSet=None))
        if k[0] in 'srz':
            rnd = k[0] == 'r'; p.convertConicsToQuads()
            p.stroke(float(k[1:]), LineCap.ROUND_CAP if rnd else LineCap.BUTT_CAP, LineJoin.ROUND_JOIN if rnd else LineJoin.MITER_JOIN, 6)
        p.convertConicsToQuads(); p.simplify(fix_winding=True)
        out = op(out, p, PathOp.DIFFERENCE if k[0] in 'xz' else PathOp.UNION, fix_winding=True)
    out.convertConicsToQuads(); return out

def ikony():
    K, names, cs = 1000/24, ['.notdef', 'space'], {}
    cs['.notdef'] = cs['space'] = T2CharStringPen(1000, None).getCharString()
    cmap, mapa = {32: 'space'}, []
    for i, (n, it) in enumerate(IK.items()):
        g = 'i_' + n; pen = T2CharStringPen(1000, None)
        glyph(it).draw(TransformPen(pen, (K, 0, 0, -K, 0, 862)))        # środek siatki wypada w połowie wysokości wielkiej litery
        names.append(g); cs[g] = pen.getCharString(); cmap[0xE000 + i] = g; mapa.append((n, 0xE000 + i))
    fb = FontBuilder(1000, isTTF=False); fb.setupGlyphOrder(names); fb.setupCharacterMap(cmap)
    fb.setupCFF('FrontIkony', {'FullName': 'Front Ikony'}, cs, {})
    fb.setupHorizontalMetrics({n: (1000 if n != 'space' else 280, 0) for n in names}); fb.setupHorizontalHeader(ascent=862, descent=-138)
    fb.setupNameTable({'familyName': 'Front Ikony', 'styleName': 'Regular'}); fb.setupOS2(sTypoAscender=862, sTypoDescender=-138, usWinAscent=862, usWinDescent=138); fb.setupPost()
    fb.font.flavor = 'woff2'; fb.save(os.path.join(ROOT, 'assets/fonts/ikony.woff2'))
    with open(os.path.join(ROOT, 'src/icons.js'), 'w') as f:
        f.write("""/* =========================================================================
   FRONT — IKONY. Plik robi tools/ikony.py: rysunki leżą tam, tu są tylko nazwy.
   `I.moc` to znak z naszego kroju (działa też w napisach Pixi), `ic('moc')` to
   gotowy element do HTML.
   ========================================================================= */
export const I = {
""" + ''.join(f"  {n}:'\\u{c:04X}'," + ('\n' if j % 6 == 5 else '') for j, (n, c) in enumerate(mapa)) + """
};
export const ic = (n, cls = '') => `<i class="ic ${cls}" aria-hidden="true">${I[n] || n}</i>`;
""")
    print(len(mapa), 'ikon')

def kroje(src):
    from fontTools import subset
    from fontTools.ttLib import TTFont
    from fontTools.varLib import instancer
    LAT = list(range(0x20, 0x7f)) + [ord(c) for c in 'óÓ×°±·«»§€'] + list(range(0x2010, 0x2027)) + [0x2212, 0x2032, 0x2033, 0x2192, 0x2190]
    EXT = [ord(c) for c in 'ąćęłńśźżĄĆĘŁŃŚŹŻ']
    for frag, out, lim in (('saira-{}-standard-normal.woff2', 'saira', {'wght': (400, 800), 'wdth': (50, 100)}), ('saira-stencil-one-{}-400-normal.woff2', 'szablon', None)):
        for part, uni in (('latin', LAT), ('latin-ext', EXT)):
            path = next(os.path.join(d, f) for d, _, fs in os.walk(src) for f in fs if f == frag.format(part))
            t = TTFont(path)
            if lim: t = instancer.instantiateVariableFont(t, lim)
            o = subset.Options(); o.flavor = 'woff2'; o.layout_features = ['kern', 'liga', 'tnum', 'lnum', 'mark', 'ccmp', 'locl']
            s = subset.Subsetter(o); s.populate(unicodes=uni); s.subset(t)
            dst = os.path.join(ROOT, f'assets/fonts/{out}{"-pl" if part == "latin-ext" else ""}.woff2'); t.flavor = 'woff2'; t.save(dst); print(dst, os.path.getsize(dst))

if __name__ == '__main__':
    kroje(sys.argv[2]) if len(sys.argv) > 2 and sys.argv[1] == 'kroje' else ikony()
