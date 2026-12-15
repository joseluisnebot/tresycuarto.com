# Vídeo de tresycuarto (Remotion)
Plantillas de vídeo vertical para las redes. Prototipo del 15/12/2026: ver `NOTAS_ESTILOS.md` y `FUENTES.md`.

```bash
cd video && npm install
# 1. Guion en guion.json (cada frase con su fuente). Voz, tiempos y música (usa /root/tts-venv y /root/tts-models):
/root/tts-venv/bin/python tools/preparar_audio.py guion.json
# 2. Imágenes con licencia libre (no se suben al repo; la ficha queda en public/img/atribuciones.json):
python3 tools/descargar_imagenes.py "consulta" prefijo 3
ffmpeg -y -f lavfi -i "color=c=gray:s=540x960,noise=alls=60:allf=t+u" -frames:v 1 public/img/grano.png
node tools/mapa.mjs            # mapa del estilo C (necesita assets/descargas/countries.geo.json, Natural Earth)
# 3. Render con límites de recursos (CPU 200 %, 4 GB, de uno en uno):
bash render.sh EstiloA ../output/prototipos/A.mp4
```
No se suben: `node_modules`, `public/audio` (se genera), `public/img/*.jpg`, `assets/descargas`. Los MP4 van a `output/prototipos/` (ignorado).
