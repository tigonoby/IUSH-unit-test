#!/usr/bin/env python3
"""Extrae de los -raw.json las series de tiempo de las gráficas y las guarda en informe/datos-graficas.json.

Uso (desde la raíz del proyecto): python3 -I analisis/extraer_series.py
"""
import json
from datetime import datetime


def percentil(valores, p):
    orden = sorted(valores)
    i = p * (len(orden) - 1)
    base = int(i)
    if base + 1 >= len(orden):
        return orden[base]
    return orden[base] + (i - base) * (orden[base + 1] - orden[base])


def leer(etiqueta, ventana):
    """p95 y req/s del escenario viajeros por ventana, más la serie de heap en minutos."""
    t0, ultimo = None, 0
    duraciones, peticiones, heap = {}, {}, []
    with open(f"resultados/{etiqueta}-raw.json", encoding="utf-8") as f:
        for linea in f:
            if '"type":"Point"' not in linea:
                continue
            r = json.loads(linea)
            t = int(datetime.fromisoformat(r["data"]["time"][:19]).timestamp())
            t0 = t if t0 is None else min(t0, t)
            ultimo = max(ultimo, t - t0)
            etiquetas = r["data"].get("tags") or {}
            v = (t - t0) // ventana
            if r["metric"] == "servidor_heap_mb":
                heap.append([round((t - t0) / 60, 3), r["data"]["value"]])
            elif etiquetas.get("scenario") == "viajeros":
                if r["metric"] == "http_req_duration":
                    duraciones.setdefault(v, []).append(r["data"]["value"])
                elif r["metric"] == "http_reqs":
                    peticiones[v] = peticiones.get(v, 0) + 1
    # Se descarta la última ventana si quedó incompleta.
    completas = [v for v in sorted(duraciones) if (v + 1) * ventana <= ultimo + 1]
    return {
        "p95": [[v * ventana + ventana / 2, round(percentil(duraciones[v], 0.95), 1)] for v in completas],
        "rps": [[v * ventana + ventana / 2, round(peticiones.get(v, 0) / ventana, 1)] for v in completas],
        "heap": heap,
    }


salida = {
    "resistencia": {"heap": leer("resistencia", 30)["heap"]},
    "resistencia_corregida": {"heap": leer("resistencia-corregida", 30)["heap"]},
    "estres": leer("estres", 15),
    "estres_optimizada": leer("estres-optimizada", 15),
    "picos": leer("picos", 5),
    "quiebre": leer("punto-quiebre", 15),
}
for clave in ("estres", "estres_optimizada", "picos", "quiebre"):
    salida[clave].pop("heap")

with open("informe/datos-graficas.json", "w", encoding="utf-8") as f:
    json.dump(salida, f)
print({k: {s: len(v) for s, v in d.items()} for k, d in salida.items()})
