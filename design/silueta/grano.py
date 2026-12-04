# Grano de la piel INTERFAZ (Ticket 36 · receta medida sobre R1 $MIKAN y R2 $DANGO):
#   · Dos teselas estáticas sin modos de fusión (una por tema): grano.webp (claro) y grano-oscuro.webp (oscuro),
#     ≤ 80 KB entre las dos.
#   · Tamaño constante en px CSS (no en puntos físicos): 208 × 208 pintada a 256 × 256 px CSS con escalado
#     suave (image-rendering: auto) → FWHM = 1.65–1.80 px CSS a densidad 1, 2, 2.625 y 3, sin repetición
#     visible (sin MECHON ni FIBRAS).
#   · Campana gaussiana continua y simétrica (|skew| ≤ 0.6, |kurt| ≤ 0.6), con croma sutil de emulsión
#     (σ_ab / σ_L* = 0.25–0.40) y SIN velo (|ΔL*| ≤ 0.8 en las ocho tierras: 4 paletas × claro y oscuro).
#   · La tesela va horneada a amplitud MARCADO (opacidad 1); silueta.css la regula con --si-grano-op:
#     SUAVE 0.40 (0.6×), MEDIO 0.67 (1.0× = referencia), MARCADO 1.0 (1.5×), SIN GRANO 0.
#   · Genera también azul.png (ruido azul toroidal de 128 × 128) para silueta.js.
#
#   python3 design/silueta/grano.py [carpeta de salida = docs/brand/silueta]
import math
import os
import random
import struct
import subprocess
import sys
import tempfile
from PIL import Image

here = os.path.dirname(os.path.abspath(__file__))
out_dir = sys.argv[1] if len(sys.argv) > 1 else os.path.join(here, '..', '..', 'docs', 'brand', 'silueta')

SIDE = 208          # pintada a 256 × 256 px CSS (cubre ≥ 256 px CSS, FWHM ~1.72 px CSS en 1×/2×/2.625×/3×)
RADIO = 0.28        # desenfoque gaussiano toroidal (en px de tesela)
R_CROMA = 0.72      # correlación cromática suave (emulsión, sin ruido RGB estridente)
Q_ALPHA = 10        # pasos de alfa para compresión lossless WebP compacta (≤ 80 KB entre ambas)

# Receta CLARO (calibrada sobre las 4 tierras claras: olivo, barro, petróleo, añil)
CLARO = dict(
    seed=27,
    dark=(24, 26, 34),
    light=(255, 255, 253),
    a_dark=0.044,
    a_light=0.335,
    v0=0.0,
    v_max=2.8,
    croma=0.60,
    t_dark=((20, -5, -15), (-10, 3, 16)),
    t_light=((0, -6, -8), (-8, -2, 3)),
)

# Receta OSCURO (calibrada sobre las 4 tierras oscuras: olivo, barro, petróleo, añil)
OSCURO = dict(
    seed=31,
    dark=(0, 0, 0),
    light=(250, 246, 238),
    a_dark=1.10,
    a_light=0.104,
    v0=0.04,
    v_max=1.95,
    croma=1.15,
    t_dark=((0, 0, 0), (0, 0, 0)),
    t_light=((38, -12, -26), (-20, 7, 28)),
)


def azul(side, seed):
    with tempfile.TemporaryDirectory() as tmp:
        path = os.path.join(tmp, 'azul.bin')
        subprocess.run(['node', os.path.join(here, 'azul.cjs'), str(side), path, str(seed)], check=True, stdout=subprocess.DEVNULL)
        with open(path, 'rb') as fh:
            raw = fh.read()
    return [v / (side * side) for v in struct.unpack('<%dH' % (side * side), raw)]


def desenfoca(campo, side, radio):
    # gaussiano separable toroidal; devuelve el campo con media 0 y desviación 1
    r = max(1, math.ceil(radio * 3))
    k = [math.exp(-(d * d) / (2 * radio * radio)) for d in range(-r, r + 1)]
    total = sum(k)
    k = [v / total for v in k]
    tmp = [0.0] * (side * side)
    for y in range(side):
        row = campo[y * side:(y + 1) * side]
        for x in range(side):
            tmp[y * side + x] = sum(k[j] * row[(x + j - r) % side] for j in range(2 * r + 1))
    out = [0.0] * (side * side)
    for y in range(side):
        rows = [tmp[((y + j - r) % side) * side:((y + j - r) % side + 1) * side] for j in range(2 * r + 1)]
        for x in range(side):
            out[y * side + x] = sum(k[j] * rows[j][x] for j in range(2 * r + 1))
    media = sum(out) / len(out)
    desv = math.sqrt(sum((v - media) ** 2 for v in out) / len(out))
    return [(v - media) / desv for v in out]


def hornea_tesela(cfg, path):
    rng = random.Random(cfg['seed'])
    luz = desenfoca([rng.gauss(0, 1) for _ in range(SIDE * SIDE)], SIDE, RADIO)
    calido = desenfoca([rng.gauss(0, 1) for _ in range(SIDE * SIDE)], SIDE, R_CROMA)
    frio = desenfoca([rng.gauss(0, 1) for _ in range(SIDE * SIDE)], SIDE, R_CROMA)
    dark, light = cfg['dark'], cfg['light']
    t_dark, t_light = cfg['t_dark'], cfg['t_light']
    a_dark, a_light = cfg['a_dark'], cfg['a_light']
    v0, v_max, croma = cfg['v0'], cfg.get('v_max', 2.8), cfg['croma']
    pixels = []
    for i, v in enumerate(luz):
        vv = max(-2.8, min(v_max, v)) - v0
        ink, tinte, a = (dark, t_dark, -vv * a_dark) if vv < 0 else (light, t_light, vv * a_light)
        c0 = max(-1, min(1, round(calido[i] * croma)))
        c1 = max(-1, min(1, round(frio[i] * croma)))
        rgb = tuple(max(0, min(255, int(round(ink[k] + c0 * tinte[0][k] + c1 * tinte[1][k])))) for k in range(3))
        alpha = min(255, int(round(min(1.0, a) * 255 / Q_ALPHA)) * Q_ALPHA)
        pixels.append(rgb + (alpha,))
    image = Image.new('RGBA', (SIDE, SIDE))
    image.putdata(pixels)
    image.save(path, lossless=True, quality=100, method=6)
    return os.path.getsize(path)


os.makedirs(out_dir, exist_ok=True)
p_claro = os.path.join(out_dir, 'grano.webp')
p_oscuro = os.path.join(out_dir, 'grano-oscuro.webp')
sz_c = hornea_tesela(CLARO, p_claro)
sz_o = hornea_tesela(OSCURO, p_oscuro)
print(f'grano claro:  {os.path.relpath(p_claro)} {sz_c} bytes ({sz_c/1024:.1f} KB)')
print(f'grano oscuro: {os.path.relpath(p_oscuro)} {sz_o} bytes ({sz_o/1024:.1f} KB)')
print(f'total grano:  {sz_c + sz_o} bytes ({(sz_c + sz_o)/1024:.1f} KB)')

# Los rangos del ruido azul de 128, en gris de 8 bits: umbral toroidal para los cantos horneados.
side_az = 128
ranks = Image.new('L', (side_az, side_az))
ranks.putdata([min(255, int(r * 256)) for r in azul(side_az, 27)])
png = os.path.join(out_dir, 'azul.png')
ranks.save(png, optimize=True)
print('azul:', os.path.relpath(png), os.path.getsize(png), 'bytes')
