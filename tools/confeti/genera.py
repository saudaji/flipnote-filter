#!/usr/bin/env python3
"""Genera docs/confeti.css: plantilla.css + los SVG de la lámina Confeti de Astra (svgs.json) como URI de datos."""
import base64, json, re, sys, urllib.parse
from pathlib import Path

AQUI = Path(__file__).parent
d = json.loads((AQUI / 'svgs.json').read_text())
plantilla = (Path(sys.argv[2]) if len(sys.argv) > 2 else AQUI / 'plantilla.css').read_text()
SALIDA = Path(sys.argv[1])

def uri(svg):
    svg = re.sub(r'\s+', ' ', svg).replace('> <', '><').strip()
    if 'xmlns=' not in svg:
        svg = svg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"', 1)
    svg = svg.replace('"', "'")
    return 'url("data:image/svg+xml,' + urllib.parse.quote(svg, safe=" '/=:;,.-()") + '")'

def linea(nombre):
    return uri('<svg viewBox="0 0 24 24" fill="none" stroke="#000" stroke-width="1.75" stroke-linejoin="round" stroke-linecap="round">' + d['linea'][nombre] + '</svg>')

def arte(nombre):
    # (los destellos de la lámina se quitan: la app ya trae bastante movimiento en la imagen)
    return uri(re.sub(r'<path transform="[^"]*" fill="#fff9de" stroke="none" d="M0 -10Q1 -1 9 0[^"]*"/>', '', d['modos'][nombre]))

# El título MODOS de la lámina: contorno de flipTipos en crema, con su sombra dura de tinta debajo, girado -3°.
def titulo(svg, relleno='#fff9e6', sombra='#19172d'):
    vb = re.search(r'viewBox="([^"]+)"', svg).group(1)
    x, y, w, h = map(float, vb.split())
    cuerpo = re.search(r'<svg[^>]*>(.*)</svg>', svg, re.S).group(1)
    pad = 4
    g = f'<g transform="rotate(-3 {x + w / 2:.1f} {y + h / 2:.1f})">'
    return uri(f'<svg viewBox="{x - pad:.2f} {y - pad:.2f} {w + 2 * pad:.2f} {h + 2 * pad + 3:.2f}">{g}'
               f'<g fill="{sombra}" transform="translate(1 3)">{cuerpo}</g><g fill="{relleno}">{cuerpo}</g></g></svg>')

def mascota(svg):
    s = svg.replace(' class="pet"', '').replace(' class="eye"', '')
    return uri(s)

repl = {
    'MODOS': titulo(d['titulo_modos']),
    'CIELO': uri(d['cielo'].replace(' class="sky"', '')),
    'MASCOTA': mascota(d['mascota']),
    'PALOMITA': uri('<svg viewBox="0 0 22 22"><circle cx="11" cy="11" r="10.5" fill="#211b19"/><path d="M6.5 11.5l3 3 6-7" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>'),
}
for nombre in d['modos']:
    repl['ARTE:' + nombre.replace('SONO ', '')] = arte(nombre)
for nombre in d['linea']:
    repl['LINEA:' + nombre] = linea(nombre)
    repl['TINTA:' + nombre] = uri('<svg viewBox="-5 -5 34 34" fill="none" stroke="#211b19" stroke-width="2" stroke-linejoin="round" stroke-linecap="round">' + d['linea'][nombre] + '</svg>')

def sustituye(m):
    clave = m.group(1)
    if clave.startswith('CARTEL:'):   # piezas de cartel (tools/confeti/arte, dibuja.py)
        f = AQUI / 'arte' / clave[7:]
        return uri(f.read_text()) if f.suffix == '.svg' else 'url("data:image/png;base64,' + base64.b64encode(f.read_bytes()).decode() + '")'
    if clave not in repl:
        raise SystemExit('falta ' + clave)
    return repl[clave]

css = re.sub(r'@@([^@]+)@@', sustituye, plantilla)
# Macros de selector (ver la cabecera de la plantilla)
MACROS = {
    '{S}': ':root[data-estilo="confeti"][data-tono="sobrio"] body:is(#cf #cf #cf #cf #cf #cf, *)',
    '{SO}': ':root[data-estilo="confeti"][data-tono="sobrio"] body[data-piel="objeto"]:is(#cf #cf #cf #cf #cf #cf, *)',
    '{SN}': ':root[data-estilo="confeti"][data-tono="sobrio"] body[data-tema="oscuro"]:is(#cf #cf #cf #cf #cf #cf, *)',
    '{C}': ':root[data-estilo="confeti"] body:is(#cf #cf #cf #cf #cf, *)',
    '{CN}': ':root[data-estilo="confeti"] body[data-tema="oscuro"]:is(#cf #cf #cf #cf #cf, *)',
    '{I}': ':root[data-estilo="confeti"] body[data-piel="interfaz"]:is(#cf #cf #cf #cf #cf, *)',
    '{IN}': ':root[data-estilo="confeti"] body[data-piel="interfaz"][data-tema="oscuro"]:is(#cf #cf #cf #cf #cf, *)',
    '{O}': ':root[data-estilo="confeti"] body[data-piel="objeto"]:is(#cf #cf #cf #cf #cf, *)',
    '{ON}': ':root[data-estilo="confeti"] body[data-piel="objeto"][data-tema="oscuro"]:is(#cf #cf #cf #cf #cf, *)',
}
for k, v in MACROS.items():
    css = css.replace(k, v)
SALIDA.write_text(css)
print(SALIDA, len(css.encode()), 'bytes')
