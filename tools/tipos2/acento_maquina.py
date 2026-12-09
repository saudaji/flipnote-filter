from math import atan2, cos, radians, sin

from fontTools.pens.recordingPen import DecomposingRecordingPen, replayRecording
from fontTools.pens.t2CharStringPen import T2CharStringPen
from fontTools.ttLib import TTFont

AGUDAS = 'ÁÉÍÓÚáéíóú'


def agudo_legible(marca):
    puntos = [punto for _, valores in marca for punto in valores]
    inicio, final = max(zip(puntos, puntos[1:] + puntos[:1]),
                       key=lambda p: (p[1][0]-p[0][0])**2+(p[1][1]-p[0][1])**2)
    if inicio[0] > final[0]:
        inicio, final = final, inicio
    inclinacion = atan2(final[1]-inicio[1], final[0]-inicio[0])
    if not 0 < inclinacion < radians(28):
        raise ValueError('El contorno superior no coincide con el agudo de origen')
    x0 = (min(x for x,y in puntos)+max(x for x,y in puntos))/2
    y0 = min(y for x,y in puntos)
    rumbo = radians(34)

    def gira(x, y):
        horizontal = ((x-x0)*cos(inclinacion)+(y-y0)*sin(inclinacion))*.78
        vertical = (y-y0)*cos(inclinacion)-(x-x0)*sin(inclinacion)
        return (x0+horizontal*cos(rumbo)-vertical*sin(rumbo),
                horizontal*sin(rumbo)+vertical*cos(rumbo))

    ajuste = y0-min(gira(*p)[1] for p in puntos)
    return [(op, tuple((x, y+ajuste) for x,y in (gira(*p) for p in coords))) for op,coords in marca]


def corrige_agudo(dibujo):
    contornos=[]
    for tramo in dibujo:
        if tramo[0]=='moveTo':
            contornos.append([])
        contornos[-1].append(tramo)
    arriba=max(range(len(contornos)), key=lambda i: min(y for _, v in contornos[i] for x,y in v))
    contornos[arriba]=agudo_legible(contornos[arriba])
    return [tramo for contorno in contornos for tramo in contorno]


def corrige_fuente(origen, salida):
    # Solo para las referencias visuales locales. Al repositorio entran contornos.
    with TTFont(origen) as fuente:
        cff = fuente['CFF '].cff.topDictIndex[0]
        glifos = fuente.getGlyphSet()
        mapa = fuente.getBestCmap()
        for letra in AGUDAS:
            nombre = mapa[ord(letra)]
            original = cff.CharStrings[nombre]
            pen = DecomposingRecordingPen(glifos)
            glifos[nombre].draw(pen)
            ancho = fuente['hmtx'][nombre][0]
            nominal = original.private.nominalWidthX
            default = original.private.defaultWidthX
            nuevo = T2CharStringPen(None if ancho==default else ancho-nominal, glifos)
            replayRecording(corrige_agudo(pen.value), nuevo)
            cff.CharStrings[nombre] = nuevo.getCharString(private=original.private, globalSubrs=original.globalSubrs)
        fuente.save(salida)
