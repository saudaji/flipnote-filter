#!/usr/bin/env python3
"""Dibuja las piezas de cartel de CONFETI que no vienen de la lámina: grano de impresión, sello de sol, cielo y escena.
   python3 tools/confeti/arte/dibuja.py   (escribe junto a este archivo; genera.py las incrusta)"""
import base64, math, random, struct, zlib
from pathlib import Path
AQUI = Path(__file__).parent

def grano(nombre, alfas, n=192, semilla=2112):
    """Tesela de 4 niveles (2 bits): tinta y papel, cada una floja y fuerte. Neutra en media, sin costura."""
    r = random.Random(semilla); filas = b''
    for _ in range(n):
        v = [r.gauss(0, 1) for _ in range(n)]
        q = [0 if z < -1.0 else 1 if z < 0 else 2 if z < 1.0 else 3 for z in v]
        filas += b'\0' + bytes(q[i] << 6 | q[i + 1] << 4 | q[i + 2] << 2 | q[i + 3] for i in range(0, n, 4))
    trozo = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d))
    (AQUI / nombre).write_bytes(b'\x89PNG\r\n\x1a\n' + trozo(b'IHDR', struct.pack('>IIBBBBB', n, n, 2, 3, 0, 0, 0))
        + trozo(b'PLTE', bytes([28, 10, 40, 28, 10, 40, 255, 246, 226, 255, 246, 226])) + trozo(b'tRNS', bytes(alfas))
        + trozo(b'IDAT', zlib.compress(filas, 9)) + trozo(b'IEND', b''))

def sello(dientes=20, R=48, hondo=6.5):
    pts = []
    for i in range(dientes * 2):
        a = math.pi * i / dientes - math.pi / 2; r = R if i % 2 == 0 else R - hondo
        pts.append((50 + r * math.cos(a), 50 + r * math.sin(a)))
    m = [((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) for a, b in zip(pts, pts[1:] + pts[:1])]
    d = f'M{m[-1][0]:.1f} {m[-1][1]:.1f}' + ''.join(f'Q{p[0]:.1f} {p[1]:.1f} {q[0]:.1f} {q[1]:.1f}' for p, q in zip(pts, m)) + 'Z'
    (AQUI / 'sello.svg').write_text(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs><linearGradient id="s" x1=".15" y1="0" x2=".85" y2="1"><stop stop-color="#ffe04a"/><stop offset=".55" stop-color="#ffc62e"/><stop offset="1" stop-color="#f59a1e"/></linearGradient></defs><path fill="url(#s)" d="{d}"/></svg>')

def nube(x, y, k, c, o=1):
    return f'<g transform="translate({x} {y}) scale({k})" fill="{c}" opacity="{o}"><path d="M4 40Q2 27 17 26Q20 8 38 11Q50 -4 66 9Q82 6 86 22Q104 21 104 40Z"/></g>'
def destello(x, y, k):
    return f'<path fill="#fff8e6" transform="translate({x} {y}) scale({k})" d="M0-8Q1-1 8 0Q1 1 0 8Q-1 1-8 0Q-1-1 0-8Z"/>'

def cielo():
    p = ''.join(destello(*q) for q in [])
    marco = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 395 170" preserveAspectRatio="xMidYMin slice">'
    nubes = lambda a, b: nube(-30, 92, 1.05, *a) + nube(214, 104, .8, *b)
    (AQUI / 'cielo.svg').write_text(marco + p + nubes(('#fff6e2', .92), ('#f6cfe0', .9)) + '</svg>')
    (AQUI / 'cielo-sobrio.svg').write_text(marco + nubes(('#fffdf6',), ('#fffdf6', .8)) + '</svg>')

def escena():
    """Ola y sol poniente (la tercera referencia): el pie de la portada."""
    r = random.Random(3)
    brillo = ''.join(f'<rect x="{104 + r.uniform(-1, 1) * (16 + i * 2.6) - w / 2:.0f}" y="{146 + i * 9}" width="{w:.0f}" height="3" rx="1.5"/>' for i in range(15) for w in [r.uniform(14, 40)])
    gotas = ''.join(f'<circle cx="{r.uniform(150, 392):.0f}" cy="{r.uniform(26, 74):.0f}" r="{r.uniform(1, 3.4):.1f}"/>' for _ in range(34))
    (AQUI / 'escena.svg').write_text('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 395 420" preserveAspectRatio="xMidYMin slice"><defs>'
      '<linearGradient id="m" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#3f62d8"/><stop offset="1" stop-color="#1c2fa6"/></linearGradient>'
      '<linearGradient id="o" x1=".2" y1="0" x2=".5" y2="1"><stop stop-color="#6fdcea"/><stop offset=".35" stop-color="#2ba3d8"/><stop offset="1" stop-color="#1f38b4"/></linearGradient></defs>'
      '<circle cx="104" cy="140" r="46" fill="#ff7a3c"/><rect y="140" width="395" height="280" fill="url(#m)"/>'
      f'<g fill="#fff3dc" opacity=".85">{brillo}</g>'
      '<path fill="url(#o)" d="M395 66C318 58 236 72 200 122C184 146 188 172 206 176C222 180 234 166 232 150C262 196 236 270 190 330C160 370 120 400 60 420H395Z"/>'
      '<path fill="none" stroke="#fffaf0" stroke-width="13" stroke-linecap="round" d="M395 66C318 58 236 72 200 122C184 146 188 172 206 176C216 178 226 172 230 162"/>'
      '<g fill="none" stroke="#d9f7f7" stroke-width="3" stroke-linecap="round" opacity=".6"><path d="M262 118C300 170 288 250 236 326"/><path d="M306 104C350 176 336 270 280 356"/><path d="M356 108C392 180 384 280 336 380"/></g>'
      f'<g fill="#fffaf0">{gotas}</g></svg>')

def escena_ancha():
    r = random.Random(5)
    brillo = ''.join(f'<rect x="{96 + r.uniform(-1, 1) * (16 + i * 4) - w / 2:.0f}" y="{96 + i * 10}" width="{w:.0f}" height="3" rx="1.5"/>' for i in range(12) for w in [r.uniform(18, 52)])
    (AQUI / 'escena-ancha.svg').write_text('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 821 230" preserveAspectRatio="xMidYMin slice"><defs>'
      '<linearGradient id="m" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#3f62d8"/><stop offset="1" stop-color="#1c2fa6"/></linearGradient>'
      '<linearGradient id="o" x1=".2" y1="0" x2=".5" y2="1"><stop stop-color="#6fdcea"/><stop offset=".35" stop-color="#2ba3d8"/><stop offset="1" stop-color="#1f38b4"/></linearGradient></defs>'
      '<circle cx="96" cy="90" r="40" fill="#ff7a3c"/><rect y="90" width="821" height="140" fill="url(#m)"/>'
      f'<g fill="#fff3dc" opacity=".8">{brillo}</g>'
      '<path fill="url(#o)" d="M821 28C740 14 650 30 618 78C604 100 610 122 626 124C640 126 650 114 648 102C672 140 640 190 560 230H821Z"/>'
      '<path fill="none" stroke="#fffaf0" stroke-width="10" stroke-linecap="round" d="M821 28C740 14 650 30 618 78C604 100 610 122 626 124C636 125 644 120 647 112"/></svg>')

if __name__ == '__main__':
    grano('grano.png', [58, 18, 16, 52]); grano('grano-papel.png', [24, 7, 12, 34]); sello(); cielo(); escena(); escena_ancha()
