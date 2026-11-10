#!/usr/bin/env python3
"""Mide cuánto pesa ETA en la cola de latencia global de una corrida de k6.

Uso: python3 -I analisis/efecto_eta.py resultados/carga-raw.csv.gz
"""
import csv
import gzip
import sys


def percentil(valores, p):
    orden = sorted(valores)
    i = p * (len(orden) - 1)
    base = int(i)
    if base + 1 >= len(orden):
        return orden[base]
    return orden[base] + (i - base) * (orden[base + 1] - orden[base])


todos, eta, resto = [], [], []
with gzip.open(sys.argv[1], "rt", newline="", encoding="utf-8") as f:
    for fila in csv.DictReader(f):
        if fila["metric_name"] != "http_req_duration" or fila["scenario"] != "viajeros":
            continue
        valor = float(fila["metric_value"])
        todos.append(valor)
        (eta if "endpoint=eta" in fila["extra_tags"] else resto).append(valor)

print(f"peticiones: {len(todos)} | ETA: {len(eta)} ({100 * len(eta) / len(todos):.1f} % del tráfico)")
print(f"global:  p95={percentil(todos, .95):.0f} p99={percentil(todos, .99):.0f} máx={max(todos):.0f}")
print(f"sin ETA: p95={percentil(resto, .95):.0f} p99={percentil(resto, .99):.0f} máx={max(resto):.0f}")
print(f"solo ETA: p50={percentil(eta, .5):.0f} p95={percentil(eta, .95):.0f} promedio={sum(eta) / len(eta):.0f}")

lentas = sum(1 for v in eta if v >= 1000)
mayores = sum(1 for v in todos if v >= 1000)
print(f"ETA >= 1000 ms: {lentas} de {len(eta)} ({100 * lentas / len(eta):.1f} %)")
print(f"peticiones globales >= 1000 ms: {mayores}, de las cuales ETA: {lentas}")
