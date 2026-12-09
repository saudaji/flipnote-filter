"""Extrae contornos y métricas de las fuentes OFL en una carpeta local.

Uso: python3 tools/tipos2/exporta.py ORIGEN docs/tipos
Requiere fontTools y hb-shape. No instala fuentes ni hace peticiones de red.
"""
import argparse
import base64
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
import string
import subprocess

from fontTools.pens.basePen import BasePen
from fontTools.pens.recordingPen import replayRecording
from fontTools.ttLib import TTFont

from acento_maquina import AGUDAS, corrige_agudo


# Eje expuesto (antes de los extremos) y los ejes secundarios fijados al dibujo de FLIP.
FUENTES = {
    'bodoni-moda': ('BodoniModa{estilo}[opsz,wght].ttf', 'wght', (400,800), {'opsz':22}),
    'cormorant-garamond': ('CormorantGaramond{estilo}[wght].ttf', 'wght', (400,700), {}),
    'fraunces': ('Fraunces{estilo}[SOFT,WONK,opsz,wght].ttf', 'wght', (400,800), {'opsz':48,'SOFT':25,'WONK':1}),
    'newsreader': ('Newsreader{estilo}[opsz,wght].ttf', 'wght', (400,750), {'opsz':28}),
    'hanken-grotesk': ('HankenGrotesk{estilo}[wght].ttf', 'wght', (350,750), {}),
    'saira': ('Saira{estilo}[wdth,wght].ttf', 'wght', (400,850), {'wdth':56}),
    'anybody': ('Anybody{estilo}[wdth,wght].ttf', 'wght', (400,800), {'wdth':130}),
    'maquina': (('Compagnon-Roman.otf','Compagnon-LightItalic.otf'), None, (), {}),
    'shantell-sans': ('ShantellSans{estilo}[BNCE,INFM,SPAC,wght].ttf', 'wght', (400,750), {'BNCE':0,'INFM':25,'SPAC':0}),
    'sixtyfour': (('Sixtyfour[BLED,SCAN].ttf',), 'SCAN', (85,-42), {'BLED':12}),
    'rubik-spray-paint': (('RubikSprayPaint-Regular.ttf',), None, (), {}),
    'grenze-gotisch': (('GrenzeGotisch[wght].ttf',), 'wght', (400,900), {}),
    'pilowlava': (('Pilowlava-Regular.otf',), None, (), {}),
    'trickster': (('Trickster-Reg.ttf',), None, (), {}),
}
CARACTERES = ''.join(map(chr, [*range(32,127),*range(160,256)])) + '‘’‚“”„–—…←↑→↓↔'
PARES = string.ascii_letters+string.digits+'.,:;!?«»¿¡‘’“”ÁÉÍÓÚÜÑáéíóúüñ'
CODIGOS = {'moveTo':1,'lineTo':2,'qCurveTo':3,'curveTo':4,'closePath':5}


class Contorno(BasePen):
    def __init__(self, glifos):
        super().__init__(glifos)
        self.tramos=[]

    def _moveTo(self, p): self.tramos.append(('moveTo',(p,)))
    def _lineTo(self, p): self.tramos.append(('lineTo',(p,)))
    def _qCurveToOne(self, p, q): self.tramos.append(('qCurveTo',(p,q)))
    def _curveToOne(self, p, q, r): self.tramos.append(('curveTo',(p,q,r)))
    def _closePath(self): self.tramos.append(('closePath',()))
    def _endPath(self): self._closePath()


def varint(destino, numero):
    # Zigzag firmado. Cada grupo guarda siete bits y un bit de continuación.
    valor = numero * 2 if numero >= 0 else -numero*2-1
    while valor >= 128:
        destino.append(128 | valor & 127)
        valor >>= 7
    destino.append(valor)


def cadena(data):
    return base64.b64encode(data).decode('ascii')


def codifica_tramos(primero, ultimo, delta, líneas):
    data=bytearray()
    previo=(0,0)
    for (codigo,puntos),(otro_code,otros) in zip(primero,ultimo,strict=True):
        if (codigo,len(puntos))!=(otro_code,len(otros)):
            raise ValueError('Másteres sin correspondencia de tramos')
        if líneas:
            if codigo!=CODIGOS['lineTo']:
                raise ValueError('El formato poligonal solo admite líneas')
        else:
            data.append(codigo)
        for (x,y),(u,v) in zip(puntos,otros,strict=True):
            varint(data,x-previo[0]); varint(data,y-previo[1]); previo=(x,y)
            if delta:
                varint(data,u-x); varint(data,v-y)
    return cadena(data)


def contornos(tramos):
    for codigo, coords in tramos:
        if codigo==CODIGOS['moveTo']:
            (x,y),=coords
            forma=[]
        elif codigo==CODIGOS['closePath']:
            yield x,y,forma
        else:
            forma.append((codigo,[(a-x,b-y) for a,b in coords]))


def codifica_glifo(primero, ultimo, delta, formas, líneas):
    datos=bytearray()
    varint(datos,primero[0])
    if delta:
        varint(datos,ultimo[0]-primero[0])
    for (x,y,a),(u,v,b) in zip(contornos(primero[1]),contornos(ultimo[1]),strict=True):
        clave=codifica_tramos(a,b,delta,líneas)
        varint(datos,formas.setdefault(clave,len(formas)))
        varint(datos,x); varint(datos,y)
        if delta:
            varint(datos,u-x); varint(datos,v-y)
    return cadena(datos)


def reduce_trayecto(puntos, tolerancia):
    if len(puntos)<=2:
        return puntos
    x,y=puntos[0]
    a,b=puntos[-1][0]-x,puntos[-1][1]-y
    largo=a*a+b*b
    máximo=0
    corte=0
    for i,(u,v) in enumerate(puntos[1:-1],1):
        u,v=u-x,v-y
        t=max(0,min(1,(a*u+b*v)/largo)) if largo else 0
        d=(u-t*a)**2+(v-t*b)**2
        if d>máximo:
            corte,máximo=i,d
    if máximo<=tolerancia**2:
        return [puntos[0],puntos[-1]]
    return reduce_trayecto(puntos[:corte+1],tolerancia)[:-1]+reduce_trayecto(puntos[corte:],tolerancia)


def aligera_aerosol(dibujo, tolerancia=1.15):
    """El aerosol es poligonal. Reduce aristas sin tirar islotes ni perforaciones."""
    salida=[]
    for x,y,forma in contornos(dibujo):
        puntos=[(0,0)]+[p for _,pts in forma for p in pts]
        if len(puntos)<5 or any(op!=CODIGOS['lineTo'] for op,_ in forma):
            breve=forma
        else:
            mitad=max(range(1,len(puntos)),key=lambda i: puntos[i][0]**2+puntos[i][1]**2)
            ida=reduce_trayecto(puntos[:mitad+1],tolerancia)
            vuelta=reduce_trayecto(puntos[mitad:]+[(0,0)],tolerancia)
            reducida=ida+vuelta[1:-1]
            breve=[(CODIGOS['lineTo'],[p]) for p in reducida[1:]] if len(reducida)>=3 else forma
        salida.append((CODIGOS['moveTo'],[(x,y)]))
        salida.extend((op,[(a+x,b+y) for a,b in pts]) for op,pts in breve)
        salida.append((CODIGOS['closePath'],[]))
    return salida


def formas(archivo, ejes, lineas):
    variaciones = ','.join(f'{clave}={n}' for clave,n in ejes.items())
    exe=['hb-shape',str(archivo),'--text-file=-','--no-glyph-names','--output-format=json',
         '--font-size=1000','--language=es','--features=-liga,-clig,-dlig,-calt']
    if variaciones:
        exe.append(f'--variations={variaciones}')
    salida=subprocess.run(exe,input='\n'.join(lineas)+'\n',text=True,encoding='utf-8',check=True,capture_output=True)
    return [json.loads(linea) for linea in salida.stdout.splitlines()]


def recolecta(archivo, eje, extremos, fijos, nombre):
    variable = bool(eje)
    líneas=nombre=='rubik-spray-paint'
    monoespaciada=nombre in {'maquina','sixtyfour'}
    with TTFont(archivo) as fuente:
        mapa=fuente.getBestCmap()
        letras=[c for c in CARACTERES if ord(c) in mapa and c!='\u00ad']
        posibles=[c for c in PARES if c in letras]
        parejas=[] if monoespaciada else [a+b for a in posibles for b in posibles]
        factor=1000/fuente['head'].unitsPerEm
        galeria=[]
        for posicion in extremos if variable else [None]:
            ejes={**fijos,**({eje:posicion} if variable else {})}
            resultado=formas(archivo,ejes,letras+parejas)
            inicial=dict(zip(letras,resultado[:len(letras)],strict=True))
            celda=inicial[' '][0]['ax'] if monoespaciada else None
            glifos=fuente.getGlyphSet(location=ejes)
            trazos={}
            for letra, shape in inicial.items():
                if len(shape)!=1 or shape[0]['g']==0:
                    raise ValueError(f'Glifo simple no disponible para {nombre} {letra!r}')
                glifo=fuente.getGlyphName(shape[0]['g'])
                pen=Contorno(glifos)
                glifos[glifo].draw(pen)
                dibujo=pen.tramos
                if nombre=='maquina' and letra in AGUDAS:
                    dibujo=corrige_agudo(dibujo)
                avance=shape[0]['ax']
                centrado=(celda-avance)/2 if monoespaciada else 0
                dibujo=[(CODIGOS[op],[(round(x*factor+centrado),round(y*factor)) for x,y in puntos]) for op,puntos in dibujo]
                if líneas:
                    dibujo=aligera_aerosol(dibujo)
                trazos[letra]=(celda if monoespaciada else avance,dibujo)
            ajustes={}
            for par, shape in zip(parejas,resultado[len(letras):],strict=True):
                if len(shape)==2:
                    delta=shape[0]['ax']-inicial[par[0]][0]['ax']+shape[1]['dx']
                    if delta:
                        ajustes[par]=delta
            galeria.append((trazos,ajustes))

    pares={}
    for par in sorted(set().union(*(a for _,a in galeria))):
        valores=[a.get(par,0) for _,a in galeria]
        pares[par]=valores if variable and valores[0]!=valores[-1] else valores[0]
    codigos=[]
    diccionario={}
    for letra in letras:
        try:
            codigos.append(codifica_glifo(galeria[0][0][letra],galeria[-1][0][letra],variable,diccionario,líneas))
        except ValueError as error:
            raise ValueError(f'{nombre} {archivo.name} {letra!r}: {error}') from error
    return {'c':''.join(letras), 'g':codigos, 'p':list(diccionario), 'k':pares, **({'l':True} if líneas else {})}


def exporta(origen, destino, familia):
    nombre,(patron,eje,extremos,fijos)=familia
    archivos=[patron.format(estilo=s) for s in ('','-Italic')] if isinstance(patron,str) else patron
    valor={'v':1,'e':bool(eje),'r':recolecta(origen/archivos[0],eje,extremos,fijos,nombre)}
    if len(archivos)>1:
        valor['i']=recolecta(origen/archivos[1],eje,extremos,fijos,nombre)
    salida=destino/(nombre+'.json')
    salida.write_text(json.dumps(valor,ensure_ascii=False,separators=(',',':'))+'\n',encoding='utf-8')
    return salida.name,salida.stat().st_size


if __name__=='__main__':
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument('origen',type=Path)
    cli.add_argument('destino',type=Path)
    args=cli.parse_args()
    args.destino.mkdir(parents=True,exist_ok=True)
    with ThreadPoolExecutor(max_workers=4) as pool:
        for nombre,peso in pool.map(lambda familia: exporta(args.origen,args.destino,familia), FUENTES.items()):
            print(nombre,peso,flush=True)
