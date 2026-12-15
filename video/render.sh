#!/usr/bin/env bash
# Render de un vídeo de la carpeta video/ con límites de recursos (el CT 109 es el cerebro de todo):
#   · systemd-run: CPUQuota=200 % y MemoryMax=4G   · nice/ionice al mínimo   · --concurrency=2   · de uno en uno
# Uso: bash render.sh EstiloA salida.mp4
set -euo pipefail
cd "$(dirname "$0")"
COMP="${1:?composición (EstiloA|EstiloB|EstiloC)}"; SALIDA="${2:?fichero de salida .mp4}"
CHROME=/root/.cache/ms-playwright/chromium_headless_shell-1228/chrome-headless-shell-linux64/chrome-headless-shell   # el de Playwright: no descarga otro
mkdir -p "$(dirname "$SALIDA")"
# flock: nunca dos renders a la vez
exec 9>/tmp/tresycuarto-render.lock; flock 9
TIMEFORMAT="render %R s de reloj · CPU usuario %U s · sistema %S s"
time systemd-run --quiet --scope --unit="tyc-render-$$" -p CPUQuota=200% -p MemoryMax=4G \
  nice -n 15 ionice -c3 npx remotion render src/index.ts "$COMP" "$SALIDA" \
  --concurrency=2 --browser-executable="$CHROME" --chrome-mode=headless-shell \
  --codec=h264 --crf=20 --audio-codec=aac --log=warn
