# Objetivos de calibración · versión 1

Desde la raíz del repositorio, con Node 22 y sus módulos de fábrica:

```sh
node tools/calibra/mide.cjs
node tools/calibra/mide.cjs --json > mediciones.json
node tools/calibra/compara.cjs /ruta/externa/objetivos.json
node tools/calibra/compara.cjs /ruta/externa/objetivos.json --json > comparacion.json
node tools/calibra/ajusta.cjs /ruta/externa/objetivos.json RETRATO400
```

## Contrato del archivo

Ver el [ejemplo con datos inventados](ejemplo-objetivos.json). La raíz contiene `version: 1` y un objeto `peliculas` indexado por identificador. Cada película lleva un objeto `objetivos` cuyas claves son rutas del catálogo de abajo. Cada ruta aparece una sola vez. Se pueden incluir solo las magnitudes con dato publicado.

| Campo por objetivo | Significado |
| --- | --- |
| `valor` | Número finito en las unidades y condiciones de esa ruta. |
| `unidad` | Cadena exacta del catálogo y de la salida de `mide --json`. |
| `tolerancia` | Número finito positivo, absoluto y en la misma unidad. En gráficas incluye incertidumbre de lectura y resolución del instrumento. |
| `fuente` | Texto obligatorio. Para datos reales, indicar título, URL, página/figura, proceso e iluminación. Conservar los nombres comerciales en el archivo externo. |
| `peso` | Opcional, finito y positivo. Por defecto vale 1. |

La comparación devuelve una fila por objetivo. El error firmado es nuestro menos objetivo. El extremo del intervalo cuenta como dentro. Un valor medido nulo conserva `error: null` y `dentro: null`. Los códigos de salida son 0 si entran todos, 1 si falta una lectura o algún objetivo queda fuera y 2 si hay un error de archivo, ruta o unidad. La salida JSON conserva la precisión de cálculo.

Para transcribir fichas por arquetipo, el orden del 1 al 16 es RETRATO400, CALIDO200, CINE500T, CALLE400, AMBAR160, CINE250D, VIVA50, REPORTAJE64, CRUZADO100, PLATA200, REVES200, PURPURA400, BNFINO100, BNCLASICO400, BNORTO80 y BNNOCHE3200. Omitir valores ausentes o incompatibles. Preservar el proceso de la referencia, en particular si cambia la polaridad al revelar. El archivo de mediciones usa estas mismas claves y proporciona valores y unidades para descubrir las rutas.

## Qué lee el instrumento

Tira neutra uniforme, luz AUTO de la película, sin filtro, empuje 0. La exposición incidente es relativa al gris lineal 0,18 bajo ese iluminante. La configuración de copia es papel normal y virado neutro. Las diapositivas se observan por transmisión. La física de la copia ajusta las ganancias de formación de tinte por película, que también intervienen en la transmisión que mide el densitómetro.

| Ruta | Unidad | Definición |
| --- | --- | --- |
| `curva.C.dmin`, `dmax` | `D` | Límites ópticos al inicio y al final del revelado. C = R/G/B en color, V en plata. D = −log₁₀(media ponderada de transmisión). En color se lee el material completo con sus absorciones cruzadas. |
| `curva.C.D@x` | `D` | Curva de la tira, después de exposición y acoplamiento entre capas. x es un decimal de −6 a +8 en log₁₀ H relativo. La salida general incluye 13 puntos de −3 a +3. Un objetivo admite otras abscisas, p. ej. `curva.R.D@-0.75`. Malla 0,025 e interpolación lineal. |
| `curva.C.gamma` | `D/logH` | Pendiente del tramo más empinado en una ventana de 0,20 log H. En diapositiva lleva signo negativo. |
| `curva.C.ci` | `D/logH` | Índice de contraste de negativos. Regla sobre ejes de igual escala con el origen en Dmín y marcas a 0,20 y 2,20 sobre la curva. Se resuelve la primera intersección válida desde el pie. Nulo en diapositiva o sin solución. |
| `curva.C.velocidad` | `logH` | Exposición relativa a Dmín + 0,10 para negativo. No hay referencia absoluta en lux·s para derivar ISO. Nulo en diapositiva. |
| `curva.C.latitud` | `EV` | Convención operativa: separación absoluta entre Dmín + 0,10 y Dmáx − 0,10 en pasos. La latitud de exposición admisible para una copia exige además un criterio de reproducción de escena. |
| `sens.C.pico/izq/der/ancho` | `nm` | Sensibilidad efectiva frente a luz monocromática. Pico muestreado cada 5 nm y dos cruces interpolados a mitad de **sensibilidad lineal** del lóbulo principal. Si la gráfica usa log₁₀ S, leer a 0,30103 por debajo del máximo. |
| `tinte.T.pico/izq/der/ancho` | `nm` | T = C, M, Y. Pico y cruces a mitad de **densidad espectral** del tinte aislado, con sus absorciones secundarias. El orden identifica la sustancia incluso si otra capa la forma. No hay rutas de tinte en plata. |
| `mascara.C` | `D` | Densidad integral de base + velo de negativo sin exponer, con los filtros del densitómetro. Incluye el soporte neutro en el proceso cruzado y el velo en plata. Nula en diapositiva. |
| `rms.F`, `rmsTotal.F` | `1000sigmaD` | Estimación de desviación estándar de densidad visual multiplicada por mil. Círculo de **48 µm de diámetro**. La primera usa D visual **neta** 1,00 sobre Dmín, la segunda D visual **total** 1,00. F = super8, super16, medio, 35mm, 6x7 o 4x5. |
| `mtf50.chico.C`, `mtf50.grande.C` | `ciclos/mm` | Frecuencia al 50 % de la gaussiana de dispersión en emulsión. Se usan las escalas de las dos ramas de formato. Grande en plata es nulo porque esa rama omite la dispersión. |
| `copia.gamma` | `logY/logH` | Pendiente secante de log₁₀ luminancia lineal entre grises de escena 0,09 y 0,36 con la ampliadora fija. Nula si no hay papel. |
| `copia.P.C` | `RGBlineal` | C = R/G/B de salida, con blanco 1 y recorte a [0,1]. P = gris18, rojo, verde, azul, cian, magenta, amarillo. Entradas lineales del cubo RGB con componentes 0 o 1, salvo el gris [0,18; 0,18; 0,18]. Se usa la referencia puntual de fábrica con LUCES. |

En las rutas con varias terminaciones separadas por barras, cada terminación es una clave distinta. Los canales, el tipo de densidad y las unidades deben coincidir con la ficha. Para las abscisas de una cuña en lux·s se necesita un anclaje de exposición declarado antes de comparar. Una gráfica de sensibilidad relativa con alturas arbitrarias sí conserva el pico y los cruces. El instrumento devuelve nulo cuando un cruce queda fuera del espectro de 380–720 nm.

**Densitometría.** El lector integra los productos espectrales tabulados de 10 en 10 nm para visual, Status M (negativo) y Status A (diapositiva), conforme al método de ISO 5-3:1995, tablas 2–4. Usa las muestras disponibles y normaliza cada canal al blanco. Las colas fuera de la malla o sin entrada numérica quedan truncadas. Es una simulación de banda limitada. La transmisión de plata se deriva de la densidad neutra de su curva. En color se mide la transmisión de la física de impresión antes de la copia, incluida la base o la inversión del material. La fuente de luz de la vista de diapositiva se divide antes de leerla.

**Granularidad.** Se localiza la exposición del parche de densidad visual indicada y se interpola la tabla de ruido del modelo en la exposición efectiva de cada capa. Se propaga la varianza con la derivada local de densidad visual respecto de cada capa, manteniendo los componentes grueso y fino compartidos y la fracción de varianza independiente. Se divide por el área circular y se aplica el aumento de cristales de los formatos que lo declaran. Es una estimación de primer orden para emulsión difusa uniforme. El modelo carece de una microfotografía física, de dispersión angular de lectura y de la correlación espacial exacta dentro del diafragma. El ruido de pantalla, la percepción de color fino y el índice de grano de impresión tienen otro protocolo.

**Nitidez.** Se resuelve exp(−2π²σ²f²) = 0,5 con σ en mm. La medición corresponde a la emulsión antes de objetivo, halo, acutancia, muestreo y copia. Cuando la ficha publica MTF completa, conservar esa diferencia en la fuente o excluir el objetivo.

## Ajuste de una película

Con un solo identificador en el archivo, `ajusta` lo selecciona. Con varios se requiere el segundo argumento. El campo opcional `parametros` de la película es una lista de coordenadas que pueden moverse. Conviene limitarla a parámetros identificables con los datos disponibles. Por defecto se ensayan los que pueden influir en las familias de medidas solicitadas.

| Coordenada | Intervalo |
| --- | --- |
| `gamma.C`, `dmin.C`, `dmax.C` | [0,15; 2,5], [0; 1,5], [0,3; 5]. Mínimo 0,25 D de recorrido. En plata, C = V mueve las tres entradas juntas. |
| `gray`, `scatter` | [−2; 2] log H del parámetro y [0,5; 15] µm, respectivamente. |
| `grain.rho.0/1/2`, `grain.sat` | [0,025; 30] cristales/µm² por subemulsión y [0; 1] de solape. |

Se minimiza la raíz de la media ponderada de ((nuestro − objetivo) / tolerancia)². El descenso por coordenadas evalúa ambos sentidos en orden fijo y reduce el paso al estancarse. Termina al agotar 120 barridos, al caer el paso relativo por debajo de 0,0001 o al llegar a error 10⁻⁹. Es una búsqueda local. Las curvas espectrales muestreadas y los tintes comunes participan en la comparación y quedan fijos durante la búsqueda. Un ajuste sin lecturas comparables se rechaza. ORTO 80 y NOCHE 3200 están protegidas por identificador.

La salida es `propuesta-<ID>.json` en el directorio de ejecución, con coordenadas antes y después, cotas, dos errores, número de evaluaciones y comparación final. Se trabaja sobre una copia de los parámetros en memoria. Una repetición idéntica reutiliza la propuesta; una propuesta previa diferente se conserva. Los archivos con fichas reales y las propuestas con sus fuentes se guardan fuera del repositorio.
