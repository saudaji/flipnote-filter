"""Sirve el banco y las referencias locales del subdirectorio origen."""
import argparse
from functools import lru_cache
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from io import BytesIO
from pathlib import Path
import re

from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

from exporta import FUENTES


@lru_cache(maxsize=20)
def referencia(origen, nombre, postura, t):
    patron,eje,extremos,fijos=FUENTES[nombre]
    if isinstance(patron,str):
        archivo=patron.format(estilo='-Italic' if postura=='i' else '')
    else:
        archivo=patron[-1] if postura=='i' else patron[0]
    ruta=origen/archivo
    if not eje:
        return ruta.read_bytes()
    valor=extremos[0]+t*(extremos[1]-extremos[0])
    with TTFont(ruta) as font, BytesIO() as salida:
        instancia=instantiateVariableFont(font,{**fijos,eje:valor},inplace=True)
        instancia.save(salida)
        return salida.getvalue()


class Banco(SimpleHTTPRequestHandler):
    def do_GET(self):
        m=re.fullmatch(r'/referencia/([a-z-]+)/(r|i)/(\d{1,2})',self.path)
        if m is None:
            return super().do_GET()
        nombre,postura,t=m.groups()
        if nombre not in FUENTES or int(t)>50:
            return self.send_error(404)
        try:
            payload=referencia(self.origen,nombre,postura,int(t)/50)
        except FileNotFoundError:
            return self.send_error(404,'Falta una fuente original')
        self.send_response(200)
        self.send_header('Content-Type','font/otf')
        self.send_header('Content-Length',str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)


if __name__=='__main__':
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--origen',type=Path,required=True)
    cli.add_argument('--puerto',type=int,default=8816)
    args=cli.parse_args()
    Banco.origen=args.origen.resolve(strict=True)
    raiz=Path(__file__).resolve().parents[2]
    with ThreadingHTTPServer(('127.0.0.1',args.puerto),lambda *p: Banco(*p,directory=raiz)) as s:
        print(f'http://127.0.0.1:{args.puerto}/tools/tipos2/',flush=True)
        s.serve_forever()
