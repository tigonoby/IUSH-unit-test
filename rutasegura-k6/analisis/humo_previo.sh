#!/usr/bin/env bash
# Ejecuta la prueba de humo antes de otra prueba (README, sección 9). Cada intento parte de la API
# recién creada y deja su evidencia en resultados/. Termina en 0 con el primer intento que pasa.
#
# Uso: analisis/humo_previo.sh <etiqueta de la prueba siguiente> [intentos máximos]
set -uo pipefail

etiqueta=$1
maximo=${2:-5}
cd "$(dirname "$0")/.." || exit 1
mkdir -p analisis/consola

for intento in $(seq 1 "$maximo"); do
  docker compose up -d --force-recreate api || exit 1
  for _ in $(seq 1 60); do
    [ "$(docker inspect -f '{{.State.Health.Status}}' rutasegura-api)" = "healthy" ] && break
    timeout 1 tail -f /dev/null
  done
  registro="analisis/consola/humo-antes-de-$etiqueta-$intento.log"
  docker compose run --rm k6 run k6/00-humo.js 2>&1 |
    grep --line-buffered -v -E '\] [0-9]+(/[0-9]+)? VUs|^\s*$|running \(' > "$registro"
  codigo=${PIPESTATUS[0]}
  echo "humo antes de $etiqueta, intento $intento: codigo $codigo" | tee -a analisis/consola/humo-intentos.log
  grep -E 'NO CUMPLE' "$registro"
  [ "$codigo" -eq 0 ] && exit 0
done
exit 1
