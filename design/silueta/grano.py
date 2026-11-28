# Grano de la piel INTERFAZ: fino, de ESTAMBRE y algo DIFUMINADO. Cada punto de la tesela es un punto
# físico de la pantalla (silueta.js pinta la tesela de 256 a 256 / densidad px CSS y silueta.css la pinta
# sin interpolar): a 3× de densidad una mota mide un tercio de px CSS. Lleva tres cosas, y al final se
# funde un poco (SUAVE): cada mota y cada pelo sangran a sus vecinos, así que se leen como un grano con
# algo de desenfoque (lo de la referencia) y no como sal y pimienta de punto duro, que quedaba con
# demasiado filo. No se funde del todo: la mota sigue teniendo centro.
#   · motas: sal y pimienta fina repartida con ruido azul (design/silueta/azul.cjs): aisladas, sin
#     tocarse. Una mota sola y contrastada se ve aunque mida un punto físico (el ruido blanco, con
#     todos los puntos un poco movidos, el ojo lo promedia en un velo): es lo que da la nitidez;
#   · mechones: las motas no caen igual de apretadas en todas partes; un ruido lento (de 5 a 12 puntos)
#     las junta y las separa, como la lana que abulta más en unos sitios;
#   · fibras: pelitos cortos (de 3 a 9 puntos, un punto de grueso, curvos), muchos y leves, claros y oscuros, en
#     todas direcciones. Son los que hacen que la superficie se lea tejida, de fieltro, y no impresa.
# Monocromo, en dos tintas y SIN velo: el negro sigue negro y el crema sigue crema. La tesela va con la
# amplitud MARCADA; silueta.css la baja con la opacidad de la capa (--si-grano-op: suave .55, medio .75,
# marcado 1). Se compone sin modos de fusión, encima de todo menos de la imagen, y no se mueve nunca.
# El canto horneado de las formas (silueta.js) usa la otra tesela que sale de aquí, azul.png (los rangos
# del ruido azul de 128, en gris): borde y superficie, un material.
#   python3 design/silueta/grano.py [carpeta de salida = docs/brand/silueta]
import math
import os
import random
import struct
import subprocess
import sys
import tempfile
from PIL import Image, ImageFilter

here = os.path.dirname(os.path.abspath(__file__))
out_dir = sys.argv[1] if len(sys.argv) > 1 else os.path.join(here, '..', '..', 'docs', 'brand', 'silueta')
DARK, LIGHT = (24, 26, 48), (255, 247, 234)
# densidad de motas y su opacidad (de la más fuerte a la más leve), y el diente del resto
D_DARK, A_DARK = 0.075, (0.60, 0.32)
D_LIGHT, A_LIGHT = 0.065, (0.70, 0.38)
TOOTH = 0.06
MECHON = 0.9                       # cuánto junta y separa las motas el ruido lento (0 = parejas)
FIBRAS, LARGO, A_FIBRA = 2600, (3, 9), (0.14, 0.34)
SUAVE, RADIO, REALCE = 0.58, 0.8, 1.55   # cuánto del grano va fundido, con qué radio (puntos) y cuánto se realza lo fundido


def azul(side, seed):
    with tempfile.TemporaryDirectory() as tmp:
        path = os.path.join(tmp, 'azul.bin')
        subprocess.run(['node', os.path.join(here, 'azul.cjs'), str(side), path, str(seed)], check=True, stdout=subprocess.DEVNULL)
        with open(path, 'rb') as fh:
            raw = fh.read()
    return [v / (side * side) for v in struct.unpack('<%dH' % (side * side), raw)]


def mota(r, m):
    dd, dl = D_DARK * m, D_LIGHT * (2 - m)
    if r < dd:
        k = r / dd
        return DARK, A_DARK[0] + (A_DARK[1] - A_DARK[0]) * k
    if r > 1 - dl:
        k = (1 - r) / dl
        return LIGHT, A_LIGHT[0] + (A_LIGHT[1] - A_LIGHT[0]) * k
    if r < 0.5:
        return DARK, TOOTH * (0.5 - r) / (0.5 - dd)
    return LIGHT, TOOTH * (r - 0.5) / (0.5 - dl)


def mechones(side, rng):
    # ruido lento y periódico: una suma de ondas de frecuencia entera (se repite sin costura)
    ondas = []
    for _ in range(28):
        ang, lam = rng.uniform(0, 2 * math.pi), rng.uniform(5, 12)
        fx, fy = round(side / lam * math.cos(ang)), round(side / lam * math.sin(ang))
        ondas.append((2 * math.pi * fx / side, 2 * math.pi * fy / side, rng.uniform(0, 2 * math.pi)))
    k = 1 / math.sqrt(len(ondas) / 2)
    return [max(-1.0, min(1.0, k * sum(math.cos(ax * x + ay * y + ph) for ax, ay, ph in ondas) / 1.6)) for y in range(side) for x in range(side)]


def fibras(side, rng):
    # pelitos de un punto de grueso, curvos; el que cae encima de otro lo tapa
    out = {}
    for _ in range(FIBRAS):
        x, y, ang = rng.uniform(0, side), rng.uniform(0, side), rng.uniform(0, 2 * math.pi)
        curva, largo = rng.uniform(-0.38, 0.38), rng.randint(*LARGO)
        ink, a = (DARK if rng.random() < 0.55 else LIGHT), rng.uniform(*A_FIBRA)
        for step in range(largo):
            punta = 0.55 if step in (0, largo - 1) else 1.0          # las puntas, más leves: el pelo se afina
            out[(int(y) % side) * side + int(x) % side] = (ink, a * punta)
            x += math.cos(ang); y += math.sin(ang); ang += curva
    return out


os.makedirs(out_dir, exist_ok=True)
side = 256
rng = random.Random(27)
lento, pelos = mechones(side, rng), fibras(side, rng)
oscuro, claro = [0.0] * (side * side), [0.0] * (side * side)
for i, r in enumerate(azul(side, 2027)):
    ink, a = mota(r, 1 + MECHON * lento[i])
    if i in pelos and pelos[i][1] > a:
        ink, a = pelos[i]
    (oscuro if ink is DARK else claro)[i] = a


def fundido(capa):
    # desenfoque gaussiano que se repite sin costura (se desenfoca la tesela en mosaico de 3 × 3 y se
    # toma la del centro), mezclado con la capa dura
    tile = Image.new('L', (side, side))
    tile.putdata([round(v * 255) for v in capa])
    big = Image.new('L', (side * 3, side * 3))
    for ty in range(3):
        for tx in range(3):
            big.paste(tile, (tx * side, ty * side))
    soft = list(big.filter(ImageFilter.GaussianBlur(RADIO)).crop((side, side, side * 2, side * 2)).tobytes())
    return [min(1.0, (1 - SUAVE) * v + SUAVE * REALCE * s / 255) for v, s in zip(capa, soft)]


oscuro, claro = fundido(oscuro), fundido(claro)
pixels = []
for d, l in zip(oscuro, claro):
    # claro sobre oscuro: donde se pisan, el color es la mezcla (un gris), no un punto de cada tinta
    # (la opacidad en pasos de 6 y la mezcla en cuartos: no se ve y la tesela pesa bastante menos)
    a = l + d * (1 - l)
    kl = round(4 * l / a) / 4 if a > 0 else 0
    pixels.append(tuple(round(LIGHT[c] * kl + DARK[c] * (1 - kl)) for c in range(3)) + (min(255, round(a * 255 / 6) * 6),))
image = Image.new('RGBA', (side, side))
image.putdata(pixels)
grano = os.path.join(out_dir, 'grano.webp')
image.save(grano, lossless=True, quality=100, method=6)
print('grano:', os.path.relpath(grano), os.path.getsize(grano), 'bytes')

# Los rangos del ruido azul de 128, en gris de 8 bits: el umbral con el que silueta.js hornea los cantos.
side = 128
ranks = Image.new('L', (side, side))
ranks.putdata([min(255, int(r * 256)) for r in azul(side, 27)])
png = os.path.join(out_dir, 'azul.png')
ranks.save(png, optimize=True)
print('azul:', os.path.relpath(png), os.path.getsize(png), 'bytes')
