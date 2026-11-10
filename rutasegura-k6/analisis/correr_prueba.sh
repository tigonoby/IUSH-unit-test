#!/usr/bin/env bash
# Ejecuta una prueba como indica el taller: API reiniciada, panel web y reporte HTML en resultados/.
# Exporta las muestras con --out json (Anexo del taller) para calcular valores por escalón.
#
# Uso:  analisis/correr_prueba.sh <etiqueta> <script.js> [argumentos de k6]
#       analisis/correr_prueba.sh carga k6/01-carga.js
#       LECTURAS_METRICAS=120,240,360,480,595 analisis/correr_prueba.sh estres k6/02-estres.js
#       POOL_SIZE=20 FUGA_MEMORIA=false analisis/correr_prueba.sh estres-opt k6/02-estres.js
set -uo pipefail

etiqueta=$1
script=$2
shift 2
cd "$(dirname "$0")/.." || exit 1

# --force-recreate borra el estado en memoria y aplica las variables de entorno actuales.
docker compose up -d --force-recreate api || exit 1
for _ in $(seq 1 60); do
  [ "$(docker inspect -f '{{.State.Health.Status}}' rutasegura-api)" = "healthy" ] && break
  timeout 1 tail -f /dev/null
done

export K6_WEB_DASHBOARD=true
export K6_WEB_DASHBOARD_EXPORT="resultados/$etiqueta.html"

# LECTURAS_METRICAS: segundos en los que se consulta /metricas. Solo lee, no cambia nada en la API.
lector=""
if [ -n "${LECTURAS_METRICAS:-}" ]; then
  bash analisis/leer_metricas.sh "$etiqueta" "$LECTURAS_METRICAS" &
  lector=$!
fi

mkdir -p analisis/consola
docker compose run --rm --service-ports k6 run "--out=json=resultados/$etiqueta-raw.json" "$@" "$script" 2>&1 |
  grep --line-buffered -v -E '\] [0-9]+(/[0-9]+)? VUs|^\s*$|running \(' |
  tee "analisis/consola/$etiqueta.log"
codigo=${PIPESTATUS[0]}
[ -n "$lector" ] && wait "$lector"

reinicios=$(docker inspect -f '{{.RestartCount}}' rutasegura-api)
echo "codigo de salida k6: $codigo | reinicios de la API: $reinicios" | tee -a "analisis/consola/$etiqueta.log"
