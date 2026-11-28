# Grano de la piel INTERFAZ: de ALGODÓN. La referencia es una foto de película de un puño de suéter:
# lo afelpado no viene de puntos sueltos ni de pelos dibujados, viene de que todo está un poco
# desenfocado y lleva encima un grano de película fino, parejo y con algo de color. Así va esta tesela:
#   · grano de película: cada punto se mueve un poco (ruido de campana, no sal y pimienta) y sangra a sus
#     vecinos (RADIO): no hay motas duras, hay una pelusa continua;
#   · color: el grano no es gris; tira un poco a cálido o a frío de un sitio a otro (CROMA), como en la
#     emulsión. Poco: de lejos sigue siendo crema o tinta;
#   · mechones: la pelusa no es igual de densa en todas partes; un ruido lento (de 5 a 12 puntos) la
#     abulta y la aplana;
#   · fibras: pelitos cortos y curvos metidos EN el ruido antes de desenfocarlo: quedan como hebras de
#     pelusa, no como rayas.
# Cada punto de la tesela es un punto físico de la pantalla (silueta.js la pinta a 256 / densidad px CSS
# y silueta.css sin interpolar). Dos tintas (aclara y oscurece) y SIN velo: en promedio no cambia el
# color de nada. La tesela va con la amplitud MARCADA; silueta.css la baja con la opacidad de la capa
# (--si-grano-op). Se compone sin modos de fusión, encima de todo menos de la imagen, y no se mueve.
# De aquí sale también azul.png (rangos de ruido azul de 128, design/silueta/azul.cjs): el umbral con el
# que silueta.js da grano a los cantos desenfocados de las formas.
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
DARK, LIGHT = (24, 26, 48), (255, 247, 234)
RADIO = 0.56                       # cuánto sangra cada punto a sus vecinos (puntos físicos)
A_DARK, A_LIGHT = 0.15, 0.175       # opacidad de la tinta por cada desviación típica del ruido
MECHON = 0.3                       # cuánto abulta y aplana la pelusa el ruido lento (0 = pareja)
FIBRAS, LARGO, F_FIBRA = 900, (2, 5), 0.8   # hebras, su largo (puntos) y cuánto empujan el ruido
CROMA, R_CROMA = 1.05, 1.3         # cuánto tira el grano a cálido o a frío, y el tamaño de esas manchas (puntos)
# hacia dónde tira cada tinta: (cálido, frío)
T_DARK = ((30, -4, -22), (-12, 2, 26))
T_LIGHT = ((0, -16, -20), (-22, -6, 8))


def azul(side, seed):
    with tempfile.TemporaryDirectory() as tmp:
        path = os.path.join(tmp, 'azul.bin')
        subprocess.run(['node', os.path.join(here, 'azul.cjs'), str(side), path, str(seed)], check=True, stdout=subprocess.DEVNULL)
        with open(path, 'rb') as fh:
            raw = fh.read()
    return [v / (side * side) for v in struct.unpack('<%dH' % (side * side), raw)]


def desenfoca(campo, side, radio):
    # gaussiano separable que se repite sin costura; devuelve el campo con media 0 y desviación 1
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


def mechones(side, rng):
    # ruido lento y periódico: una suma de ondas de frecuencia entera (se repite sin costura)
    ondas = []
    for _ in range(28):
        ang, lam = rng.uniform(0, 2 * math.pi), rng.uniform(5, 12)
        fx, fy = round(side / lam * math.cos(ang)), round(side / lam * math.sin(ang))
        ondas.append((2 * math.pi * fx / side, 2 * math.pi * fy / side, rng.uniform(0, 2 * math.pi)))
    k = 1 / math.sqrt(len(ondas) / 2)
    return [max(-1.0, min(1.0, k * sum(math.cos(ax * x + ay * y + ph) for ax, ay, ph in ondas) / 1.6)) for y in range(side) for x in range(side)]


def fibras(campo, side, rng):
    # hebras de un punto de grueso, curvas, claras u oscuras: empujan el ruido a lo largo de su camino
    for _ in range(FIBRAS):
        x, y, ang = rng.uniform(0, side), rng.uniform(0, side), rng.uniform(0, 2 * math.pi)
        curva, largo, signo = rng.uniform(-0.3, 0.3), rng.randint(*LARGO), (1 if rng.random() < 0.5 else -1)
        for step in range(largo):
            punta = 0.5 if step in (0, largo - 1) else 1.0            # las puntas, más leves: la hebra se afina
            campo[(int(y) % side) * side + int(x) % side] += signo * F_FIBRA * punta
            x += math.cos(ang); y += math.sin(ang); ang += curva


os.makedirs(out_dir, exist_ok=True)
side = 256
rng = random.Random(27)
blanco = [rng.gauss(0, 1) for _ in range(side * side)]
fibras(blanco, side, rng)
luz = desenfoca(blanco, side, RADIO)
lento = mechones(side, rng)
calido = desenfoca([rng.gauss(0, 1) for _ in range(side * side)], side, R_CROMA)
frio = desenfoca([rng.gauss(0, 1) for _ in range(side * side)], side, R_CROMA)
pixels = []
for i, v in enumerate(luz):
    v *= 1 + MECHON * lento[i]
    ink, tinte, a = (DARK, T_DARK, -v * A_DARK) if v < 0 else (LIGHT, T_LIGHT, v * A_LIGHT)
    # el tinte, en tres pasos por eje (cálido, neutro, frío): se nota el color y la tesela pesa poco
    c = max(-1, min(1, round(calido[i] * CROMA))), max(-1, min(1, round(frio[i] * CROMA)))
    rgb = tuple(max(0, min(255, ink[k] + max(0, c[0]) * tinte[0][k] + max(0, c[1]) * tinte[1][k])) for k in range(3))
    # (la opacidad, en pasos de 6: no se ve y la tesela pesa bastante menos)
    pixels.append(rgb + (min(255, round(min(1.0, a) * 255 / 6) * 6),))
image = Image.new('RGBA', (side, side))
image.putdata(pixels)
grano = os.path.join(out_dir, 'grano.webp')
image.save(grano, lossless=True, quality=100, method=6)
print('grano:', os.path.relpath(grano), os.path.getsize(grano), 'bytes')

# Los rangos del ruido azul de 128, en gris de 8 bits: el umbral con el que silueta.js da grano a los cantos.
side = 128
ranks = Image.new('L', (side, side))
ranks.putdata([min(255, int(r * 256)) for r in azul(side, 27)])
png = os.path.join(out_dir, 'azul.png')
ranks.save(png, optimize=True)
print('azul:', os.path.relpath(png), os.path.getsize(png), 'bytes')
