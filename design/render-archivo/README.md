# Procesar archivo · Fase 1

Desde la raíz de esta rama, sirve el código local con `python3 -m http.server 8783 --bind 127.0.0.1` y abre `http://127.0.0.1:8783/design/render-archivo/` en Chrome de escritorio. La raíz permite cargar los motores de foto de `docs/` desde el mismo origen. El servidor estándar de `docs/` puede seguir en el puerto 8782.

Genera el clip de la prueba con `sh design/render-archivo/clip.sh /tmp/flip-render-entrada.mp4`. Elige o suelta el archivo, mueve el control de tiempo, escoge DSi · STD o FILM · RETRATO 400 y renderiza. «Sin efecto» recodifica los cuadros decodificados para el control de calidad. «Guardar directo a disco» usa almacenamiento de disco del navegador para preparar el índice antes de escribir el destino. El modo de descarga en memoria limita el video codificado a 96 MiB.

Lee MP4/MOV planos con AVC o HEVC si WebCodecs acepta el perfil. Conserva una pista AAC por copia de paquetes y guarda H.264 en MP4 plano. El prototipo excluye WebM como entrada de render, otras pistas de audio, MP4 fragmentados, tamaños con dimensiones impares y varias pistas del mismo tipo. El modo FILM usa el tope de foto de 2560 px. Las cámaras con audio reactivo y los efectos de cine que simulan ventanilla y obturador quedan en el plan de Fase 2.
