# Los 3 estilos (mismo guion, 32,1 s, 1080×1920, 30 fps)
Render en este CT con `bash render.sh EstiloX salida.mp4`: `systemd-run` con CPUQuota=200 % y MemoryMax=4G, `nice -n 15`, `ionice -c3`, `--concurrency=2`, de uno en uno (con `flock`). Carga máxima observada: 2,3 (de 8 núcleos). Los renders no tocan la GPU ni Ollama.

## A · Tipografía en movimiento — SIN voz (solo subtítulos y música)
- **Qué es:** cada frase es una escena de color de marca (tinta, naranja, crema, dorado); las palabras entran con ritmo, la clave se resalta, hay una palabra «fantasma» enorme y un reloj que gira detrás (guiño a «tres y cuarto»).
- **Herramientas:** Remotion + React, Inter, textura de grano, música sintetizada. Cero material externo.
- **Render:** 58 s · 8,4 MB.
- **Producir uno a la semana:** el más barato. Solo cambia el guion (`guion.json`) y las palabras clave de cada escena (`ESCENAS` en `EstiloA.tsx`). Unos 10 min de trabajo + 1 min de render. 0 €.

## B · Collage de archivo — CON voz (Kokoro, ef_dora)
- **Qué es:** cartas de papel con láminas y carteles de dominio público, etiquetas, sellos y cámara que se acerca y se desplaza; subtítulos en tarjeta oscura.
- **Herramientas:** Remotion, imágenes de Wikimedia Commons (dominio público, con ficha), dibujos propios en SVG, Kokoro.
- **Render:** 108 s · 20 MB.
- **Producir uno a la semana:** el más caro en trabajo: hay que buscar y comprobar imágenes con licencia para cada tema (la búsqueda de Commons se satura a ratos; `tools/descargar_imagenes.py` reintenta) y montar cada escena a mano. 30-60 min por vídeo + 2 min de render. 0 € (si se quiere material de Pexels o Pixabay, JL tendría que crear las claves gratuitas de su API).

## C · Mapa y cronología — CON voz (Kokoro, ef_dora)
- **Qué es:** la cámara viaja por un mapa de Europa (Alemania → Turín → Reus) con una línea de tiempo (1786 · XIX–XX · 13:00) y un reloj que marca la una.
- **Herramientas:** Remotion, `d3-geo` (proyección del mapa, una sola vez), Natural Earth (dominio público), Kokoro.
- **Render:** 60 s · 5,3 MB.
- **Producir uno a la semana:** el mapa se reutiliza; solo cambian las paradas de la cámara y las etiquetas. Rinde con temas de lugares y fechas; con otros temas no tiene sentido el mapa. 15-30 min + 1 min de render. 0 €.

## Pendiente / límites
- Música y naturalidad de la voz: las valora JL (no se puede juzgar «a oído» desde aquí).
- «Flujo semanal»: la voz y el audio se preparan con `tools/preparar_audio.py guion.json` (voz por frases, tiempos palabra a palabra y música); luego `render.sh`.
- Cada vídeo lleva «Fuente: …» en pantalla; la ficha completa está en `FUENTES.md`.
