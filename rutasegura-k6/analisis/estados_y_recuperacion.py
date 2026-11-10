#!/usr/bin/env python3
"""Cuenta códigos HTTP por tramo y endpoint, y muestra p95 y errores en ventanas cortas.

Uso: python3 -I analisis/estados_y_recuperacion.py resultados/estres-raw.json \
       --tramos "E1:60-120,E2:180-240" --ventanas 460-600 --paso 10
"""
import argparse
import collections
import json
from datetime import datetime


def percentil(valores, p):
    if not valores:
        return None
    orden = sorted(valores)
    i = p * (len(orden) - 1)
    base = int(i)
    if base + 1 >= len(orden):
        return orden[base]
    return orden[base] + (i - base) * (orden[base + 1] - orden[base])


parser = argparse.ArgumentParser()
parser.add_argument("archivo")
parser.add_argument("--tramos", required=True)
parser.add_argument("--ventanas", required=True)
parser.add_argument("--paso", type=int, default=10)
args = parser.parse_args()

t0 = None
duraciones = []
with open(args.archivo, encoding="utf-8") as f:
    for linea in f:
        r = json.loads(linea)
        if r.get("type") != "Point":
            continue
        t = int(datetime.fromisoformat(r["data"]["time"][:19]).timestamp())
        t0 = t if t0 is None else min(t0, t)
        etiquetas = r["data"].get("tags") or {}
        if r["metric"] == "http_req_duration" and etiquetas.get("scenario") == "viajeros":
            duraciones.append((t, r["data"]["value"], etiquetas.get("endpoint"), etiquetas.get("status")))

for parte in args.tramos.split(","):
    nombre, rango = parte.split(":")
    ini, fin = map(int, rango.split("-"))
    conteo = collections.Counter()
    for t, _, ep, status in duraciones:
        if ini <= t - t0 < fin:
            conteo[(ep, status)] += 1
    no_ok = {k: v for k, v in sorted(conteo.items()) if k[1] not in ("200", "201")}
    print(f"[{nombre}] total {sum(conteo.values())} | no exitosas: {no_ok or 'ninguna'}")

ini, fin = map(int, args.ventanas.split("-"))
print(f"\nVentanas de {args.paso} s: t | n | p95 | p95 incidentes | no exitosas")
for v in range(ini, fin, args.paso):
    filas = [d for d in duraciones if v <= d[0] - t0 < v + args.paso]
    vals = [d[1] for d in filas]
    inc = [d[1] for d in filas if d[2] == "incidentes_ruta"]
    malas = sum(1 for d in filas if d[3] not in ("200", "201"))
    p95, p95i = percentil(vals, 0.95), percentil(inc, 0.95)
    print(f"{v:>4} | {len(filas):>4} | {p95 or 0:>6.0f} | {p95i or 0:>6.0f} | {malas}")
