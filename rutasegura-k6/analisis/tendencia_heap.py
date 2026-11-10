#!/usr/bin/env python3
"""Ajusta una recta al heap muestreado por el monitor de k6 y proyecta cuándo alcanza un límite.

Uso: python3 -I analisis/tendencia_heap.py resultados/resistencia-raw.json 259 512
"""
import json
import sys
from datetime import datetime

puntos = []
with open(sys.argv[1], encoding="utf-8") as f:
    for linea in f:
        r = json.loads(linea)
        if r.get("type") == "Point" and r["metric"] == "servidor_heap_mb":
            puntos.append((datetime.fromisoformat(r["data"]["time"][:19]).timestamp(), r["data"]["value"]))

t0 = puntos[0][0]
x = [(t - t0) / 60 for t, _ in puntos]
y = [v for _, v in puntos]
n = len(x)
mx, my = sum(x) / n, sum(y) / n
pendiente = sum((a - mx) * (b - my) for a, b in zip(x, y)) / sum((a - mx) ** 2 for a in x)
corte = my - pendiente * mx
r2 = 1 - sum((b - (pendiente * a + corte)) ** 2 for a, b in zip(x, y)) / sum((b - my) ** 2 for b in y)

print(f"muestras {n} | pendiente {pendiente:.2f} MB/min | corte {corte:.1f} MB | R2 {r2:.4f}")
print(f"heap mínimo {min(y):.0f} | máximo {max(y):.0f} | último {y[-1]:.0f} MB")
if pendiente > 0.5:
    for limite in sys.argv[2:]:
        print(f"alcanza {limite} MB en el minuto {(float(limite) - corte) / pendiente:.1f}")
else:
    print("sin tendencia de crecimiento relevante")
