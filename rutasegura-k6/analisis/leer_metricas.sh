#!/usr/bin/env bash
# Consulta /metricas en los segundos indicados y guarda cada lectura en resultados/<etiqueta>-metricas.txt.
# Equivale a la consulta manual que pide el taller al final de cada escalón: solo lee.
# El segundo 0 es el primer login de la prueba.
#
# Uso: analisis/leer_metricas.sh <etiqueta> "120,240,360,480,595"
set -uo pipefail

etiqueta=$1
IFS=, read -ra segundos <<< "$2"
salida="resultados/$etiqueta-metricas.txt"
: > "$salida"

# Node en lugar de jq: jq no viene con Git Bash en Windows.
extraer() {
  node -e 'let d="";process.stdin.on("data",c=>d+=c).on("end",()=>{const m=JSON.parse(d);console.log(JSON.stringify(eval(process.argv[1])(m)))})' "$1"
}

until [ "$(curl -s --max-time 3 http://localhost:3000/metricas | extraer 'm=>m.sesionesActivas||0')" -gt 0 ] 2>/dev/null; do
  sleep 0.5
done
inicio=$(date +%s)

for s in "${segundos[@]}"; do
  espera=$((inicio + s - $(date +%s)))
  [ "$espera" -gt 0 ] && sleep "$espera"
  lectura=$(curl -s --max-time 10 http://localhost:3000/metricas | extraer '({peticionesAtendidas,memoriaMB,eventLoopLagMs,poolBD,entradasCacheBusqueda,totalIncidentes})=>({peticionesAtendidas,memoriaMB,eventLoopLagMs,poolBD,entradasCacheBusqueda,totalIncidentes})')
  echo "{\"segundo\":$s,\"real\":$(($(date +%s) - inicio)),\"metricas\":${lectura:-null}}" >> "$salida"
done
