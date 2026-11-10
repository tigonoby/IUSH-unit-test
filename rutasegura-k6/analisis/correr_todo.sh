#!/usr/bin/env bash
# Ejecuta todas las pruebas del taller en orden, cada una con su prueba de humo previa y la API recreada.
# Deja un registro con el código de salida y el resumen de cada corrida en analisis/consola/corridas.log.
#
# Si se interrumpe, al volver a ejecutarlo omite las corridas que ya quedaron registradas como terminadas.
#
# Uso (desde la raíz del proyecto): analisis/correr_todo.sh
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1
mkdir -p analisis/consola
registro=analisis/consola/corridas.log

prueba() { # <etiqueta> <script> [VAR=valor ...]
  local etiqueta=$1 script=$2; shift 2
  if grep -q -- " | $etiqueta | " "$registro" 2>/dev/null; then return 0; fi
  bash analisis/humo_previo.sh "$etiqueta" 10 || echo "$(date -u +%FT%TZ) humo antes de $etiqueta SIN aprobar en 10 intentos" >> "$registro"
  local marca; marca=$(mktemp); local inicio; inicio=$(date -u +%FT%TZ)
  env "$@" bash analisis/correr_prueba.sh "$etiqueta" "$script"
  local resumen; resumen=$(find resultados -maxdepth 1 -name '*.txt' -newer "$marca" ! -name '*-metricas.txt' | sort | tail -1)
  rm -f "$marca"
  echo "$inicio -> $(date -u +%FT%TZ) | $etiqueta | $* | $(tail -1 "analisis/consola/$etiqueta.log") | $resumen" >> "$registro"
}

grep -q 'antes de oficial.*codigo 0' analisis/consola/humo-intentos.log 2>/dev/null || bash analisis/humo_previo.sh oficial 10
prueba carga k6/01-carga.js
LECTURAS_METRICAS=120,240,360,480,595 prueba estres k6/02-estres.js
LECTURAS_METRICAS=55,62,65,68,71,75,80,100,130,135,140,145,150,180,240,265 prueba picos k6/03-picos.js
LECTURAS_METRICAS=120,240,360,480,595 prueba resistencia k6/04-resistencia.js
LECTURAS_METRICAS=120,240,360,480,595 prueba resistencia-corregida k6/04-resistencia.js FUGA_MEMORIA=false
prueba punto-quiebre k6/05-punto-quiebre.js
LECTURAS_METRICAS=120,240,360,480,595 prueba estres-optimizada k6/02-estres.js POOL_SIZE=20 FUGA_MEMORIA=false CACHE_ESTADISTICAS=true
LECTURAS_METRICAS=175 prueba reto-sin-cache k6/06-reto-estudiante.js CACHE_ESTADISTICAS=false
LECTURAS_METRICAS=175 prueba reto-con-cache k6/06-reto-estudiante.js CACHE_ESTADISTICAS=true
docker compose down
echo "TERMINADO $(date -u +%FT%TZ)" >> "$registro"
