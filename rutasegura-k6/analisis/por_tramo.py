#!/usr/bin/env python3
"""Calcula métricas por tramo de tiempo a partir de la salida cruda de k6 (--out json o csv).

El resumen de k6 solo entrega totales de toda la prueba. Las tablas del taller piden valores
por escalón o por minuto, así que este script los calcula desde las muestras individuales.

Uso:
  python3 -I analisis/por_tramo.py resultados/estres-raw.json --tramos "E1:60-120,E2:180-240"
  python3 -I analisis/por_tramo.py resultados/resistencia-raw.json --cada 120

Los tiempos son segundos desde el inicio de la prueba. Solo usa la biblioteca estándar.
"""
import argparse
import csv
import gzip
import json
import sys
from datetime import datetime

ENDPOINTS = ["login", "buscar_rutas", "detalle_ruta", "incidentes_ruta", "eta", "reportar_incidente", "estadisticas"]
GAUGES = [
    ("servidor_memoria_rss_mb", "RSS MB"),
    ("servidor_heap_mb", "Heap MB"),
    ("servidor_entradas_cache", "Caché"),
    ("servidor_cola_pool", "Cola pool"),
    ("servidor_timeouts_pool", "Timeouts acum."),
    ("servidor_lag_event_loop_p99_ms", "Lag p99 acum. ms"),
]
METRICAS = {"http_req_duration", "http_req_failed", "http_reqs"} | {m for m, _ in GAUGES}


def percentil(valores, p):
    """Percentil con interpolación lineal, igual que k6."""
    if not valores:
        return None
    orden = sorted(valores)
    i = p * (len(orden) - 1)
    base = int(i)
    if base + 1 >= len(orden):
        return orden[base]
    return orden[base] + (i - base) * (orden[base + 1] - orden[base])


def endpoint_de(extra_tags):
    for par in (extra_tags or "").split("&"):
        if par.startswith("endpoint="):
            return par[len("endpoint="):]
    return None


def cargar(ruta):
    """Devuelve (t0, muestras), con cada muestra como (segundo, métrica, valor, escenario, endpoint)."""
    abrir = gzip.open if ruta.endswith(".gz") else open
    muestras = []
    t0 = None
    with abrir(ruta, "rt", newline="", encoding="utf-8") as f:
        if ".csv" in ruta:
            for fila in csv.DictReader(f):
                t = int(fila["timestamp"])
                t0 = t if t0 is None else min(t0, t)
                if fila["metric_name"] in METRICAS:
                    muestras.append((t, fila["metric_name"], float(fila["metric_value"]), fila.get("scenario"), endpoint_de(fila.get("extra_tags"))))
        else:
            for linea in f:
                registro = json.loads(linea)
                if registro.get("type") != "Point":
                    continue
                dato = registro["data"]
                t = int(datetime.fromisoformat(dato["time"][:19]).timestamp())
                t0 = t if t0 is None else min(t0, t)
                if registro["metric"] in METRICAS:
                    etiquetas = dato.get("tags") or {}
                    muestras.append((t, registro["metric"], float(dato["value"]), etiquetas.get("scenario"), etiquetas.get("endpoint")))
    return t0, muestras


def tramos_desde_args(args, duracion):
    if args.tramos:
        salida = []
        for parte in args.tramos.split(","):
            nombre, rango = parte.split(":")
            ini, fin = rango.split("-")
            salida.append((nombre, int(ini), int(fin)))
        return salida
    salida = []
    ini = 0
    while ini < duracion:
        fin = ini + args.cada
        salida.append((f"{ini}-{fin}s", ini, fin))
        ini = fin
    return salida


def fmt(valor):
    return "-" if valor is None else f"{valor:.0f}"


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("archivo")
    grupo = parser.add_mutually_exclusive_group(required=True)
    grupo.add_argument("--tramos", help='"nombre:ini-fin,..." en segundos desde el inicio')
    grupo.add_argument("--cada", type=int, help="ventanas fijas de N segundos")
    parser.add_argument("--escenario", default="viajeros")
    args = parser.parse_args()

    t0, muestras = cargar(args.archivo)
    if not muestras:
        sys.exit("El archivo no tiene muestras")
    duracion = max(m[0] for m in muestras) - t0 + 1
    print(f"Muestras: {len(muestras)} | duración observada: {duracion} s")

    for nombre, ini, fin in tramos_desde_args(args, duracion):
        duraciones, por_endpoint, fallas, peticiones, gauges = [], {}, [], 0, {}
        for segundo, metrica, valor, escenario, ep in muestras:
            t = segundo - t0
            if not ini <= t < fin:
                continue
            if metrica not in ("http_req_duration", "http_req_failed", "http_reqs"):
                gauges[metrica] = valor  # el archivo viene en orden de tiempo
                continue
            if escenario != args.escenario:
                continue
            if metrica == "http_req_duration":
                duraciones.append(valor)
                if ep:
                    por_endpoint.setdefault(ep, []).append(valor)
            elif metrica == "http_req_failed":
                fallas.append(valor)
            else:
                peticiones += 1

        error = 100 * sum(fallas) / len(fallas) if fallas else 0
        ventana = max(1, min(fin, duracion) - ini)
        print(f"\n[{nombre}] {ini}-{fin} s | peticiones {peticiones} | {peticiones / ventana:.1f} req/s | error {error:.2f} %")
        print(f"  {'':<20}{'n':>7}{'avg':>8}{'p50':>8}{'p95':>8}{'p99':>8}")
        grupos = [("TODOS", duraciones)] + [(ep, por_endpoint[ep]) for ep in ENDPOINTS if ep in por_endpoint]
        for etiqueta, vals in grupos:
            promedio = sum(vals) / len(vals) if vals else None
            print(
                f"  {etiqueta:<20}{len(vals):>7}{fmt(promedio):>8}{fmt(percentil(vals, .5)):>8}"
                f"{fmt(percentil(vals, .95)):>8}{fmt(percentil(vals, .99)):>8}"
            )
        estado = " | ".join(f"{titulo}: {gauges[m]:g}" for m, titulo in GAUGES if m in gauges)
        print(f"  Servidor (última muestra del tramo): {estado or 'sin muestras'}")


if __name__ == "__main__":
    main()
