#!/usr/bin/env python3
"""Calcula los valores por tramo del informe desde los -raw.json, con el mismo origen de tiempo que por_tramo.py:
segundo entero desde la primera muestra del archivo.

Uso (desde la raíz del proyecto): python -I analisis/valores_informe.py
"""
import json, sys, collections, glob, re
from datetime import datetime
sys.stdout.reconfigure(encoding='utf-8')

def pct(v, p):
    if not v:
        return None
    v = sorted(v)
    i = p * (len(v) - 1)
    b = int(i)
    return v[b] if b + 1 >= len(v) else v[b] + (i - b) * (v[b + 1] - v[b])

def cargar(fn):
    out = []
    t0 = None
    for l in open(fn, encoding='utf-8'):
        if '"type":"Point"' not in l:
            continue
        r = json.loads(l)
        t = int(datetime.fromisoformat(r['data']['time'][:19]).timestamp())
        t0 = t if t0 is None else min(t0, t)
        out.append((t, r['metric'], r['data'].get('tags') or {}, r['data']['value']))
    return [(t - t0, m, g, v) for t, m, g, v in out]

def durs(d):
    return [(t, g.get('endpoint'), v) for t, m, g, v in d if m == 'http_req_duration' and g.get('scenario') == 'viajeros']

def w(D, a, b, e=None, p=.95):
    x = [v for t, ep, v in D if a <= t < b and (e is None or ep == e)]
    return (round(pct(x, p)) if x else None, len(x))

def noks(d):
    return collections.Counter((g.get('endpoint'), g.get('status')) for t, m, g, v in d
                               if m == 'http_reqs' and g.get('scenario') == 'viajeros' and g.get('status') not in ('200', '201'))

def ajuste(S):
    x = [t / 60 for t, _ in S]
    y = [v for _, v in S]
    n = len(x)
    mx = sum(x) / n
    my = sum(y) / n
    b = sum((u - mx) * (v - my) for u, v in zip(x, y)) / sum((u - mx) ** 2 for u in x)
    a = my - b * mx
    ss = sum((v - a - b * u) ** 2 for u, v in zip(x, y))
    st = sum((v - my) ** 2 for v in y)
    return b, a, 1 - ss / st, n

# CARGA
d = cargar('resultados/carga-raw.json')
D = durs(d)
av = sum(x[2] for x in D) / len(D)
print('CARGA n', len(D), 'avg', round(av, 1))
eta = [v for _, e, v in D if e == 'eta']
print(' eta avg', round(sum(eta) / len(eta)), 'n', len(eta), '>=1000', sum(v >= 1000 for v in eta), round(100 * sum(v >= 1000 for v in eta) / len(eta), 1))
print(' >=1000 total', sum(v >= 1000 for _, _, v in D), collections.Counter(e for _, e, v in D if v >= 1000))
print(' p99 sin eta', round(pct([v for _, e, v in D if e != 'eta'], .99)))
for a, b, n in [(0, 60, 'subida'), (60, 240, 'sost'), (240, 275, 'baja')]:
    print(' ', n, 'eta p95', w(D, a, b, 'eta'), 'global p99', w(D, a, b, p=.99))
print(' no ok', noks(d), 'total', sum(1 for t, m, g, v in d if m == 'http_reqs' and g.get('scenario') == 'viajeros'))
rs = [v for t, m, g, v in d if m == 'servidor_memoria_rss_mb']
print(' RSS primero', rs[0], 'ultimo', rs[-1])
print(' Little 20.0 x avg', round(20.0 * av / 1000, 2))
print(' iter viajeros', sum(1 for t, m, g, v in d if m == 'iterations' and g.get('scenario') == 'viajeros'),
      'login n', sum(1 for _, e, _ in D if e == 'login'), 'estad n', sum(1 for _, e, _ in D if e == 'estadisticas'))

# PICOS
d = cargar('resultados/picos-raw.json')
D = durs(d)
print('PICOS')
for n, a, b in [('base', 0, 60), ('subida', 60, 70), ('pico', 70, 130), ('arranque', 70, 75), ('80-90', 80, 90), ('final', 150, 270)]:
    print(' ', n, 'p95', w(D, a, b), 'p99', w(D, a, b, p=.99), 'inc95', w(D, a, b, 'incidentes_ruta'), 'inc99', w(D, a, b, 'incidentes_ruta', .99),
          'det', w(D, a, b, 'detalle_ruta'), 'bus', w(D, a, b, 'buscar_rutas'))
print('  req/s pico', round(sum(1 for t, m, g, v in d if m == 'http_reqs' and g.get('scenario') == 'viajeros' and 70 <= t < 130) / 60, 1))
lg = sorted((t, v) for t, e, v in D if e == 'login')
print('  login n', len(lg), 'en 60-75', sum(60 <= t < 75 for t, _ in lg), 'ultimo t', round(lg[-1][0]), 'max', round(max(v for _, v in lg)))
for a in range(130, 160, 5):
    print('  win', a, w(D, a, a + 5), w(D, a, a + 5, 'incidentes_ruta'))
for l in open('resultados/picos-metricas.txt', encoding='utf-8'):
    x = json.loads(l)
    m = x['metricas']
    print('  ', x['segundo'], m['eventLoopLagMs'], m['poolBD']['enCola'], m['poolBD']['maxColaObservada'], m['memoriaMB']['rss'], m['entradasCacheBusqueda'])
print('  no ok', noks(d))
x = sorted((t, round(v)) for t, e, v in D if e == 'estadisticas' and 60 <= t < 90)
print('  estadisticas 60-90', x)

# ESTRES
d = cargar('resultados/estres-raw.json')
D = durs(d)
print('ESTRES e4 p99', w(D, 420, 480, p=.99), 'inc99', w(D, 420, 480, 'incidentes_ruta', .99), 'E1 p99', w(D, 60, 120, p=.99))
print(' status', collections.Counter(g.get('status') for t, m, g, v in d if m == 'http_reqs' and g.get('scenario') == 'viajeros'))
x = [v for t, e, v in D if 420 <= t < 480 and e == 'incidentes_ruta']
print(' E4 inc avg', round(sum(x) / len(x)))
print(' VUs t520', [v for t, m, g, v in d if m == 'vus' and 519 <= t < 521][:2])

x = [v for t, m, g, v in d if m == 'servidor_cola_pool' and 420 <= t < 480]
print(' cola monitor E4', min(x), max(x), round(sum(x) / len(x)))

# RESISTENCIA
for fn in ['resistencia', 'resistencia-corregida']:
    d = cargar(f'resultados/{fn}-raw.json')
    D = durs(d)
    print(fn.upper())
    ser = lambda M: [(t, v) for t, m, g, v in d if m == M]
    H, C, R = ser('servidor_heap_mb'), ser('servidor_entradas_cache'), ser('servidor_memoria_rss_mb')
    for mi in [0, 2, 4, 6, 8, 10]:
        s = mi * 60
        near = lambda S: min(S, key=lambda p: abs(p[0] - s))
        print('  min', mi, 'heap', near(H), 'cache', near(C)[1], 'rss', near(R)[1], 'p95 prev', w(D, s - 120, s)[0] if mi else None)
    b, a, r2, n = ajuste(H)
    print('  pendiente', round(b, 2), 'a0', round(a, 2), 'R2', round(r2, 4), 'n', n, 'min a 512', round((512 - a) / b, 1), 'min a 259', round((259 - a) / b, 1))
    b2, a2, _, _ = ajuste(R)
    print('  rss pend', round(b2, 2), 'min a 512', round((512 - a2) / b2, 1), 'rss fin', R[-1][1], 'heap fin', H[-1], 'cache fin', C[-1][1])
    print('  buscar p50 p95 p99', [round(pct([v for _, e, v in D if e == 'buscar_rutas'], q)) for q in (.5, .95, .99)], 'global p95', round(pct([v for _, _, v in D], .95)))
    print('  heap rango >2min', min(v for t, v in H if t > 120), max(v for t, v in H if t > 120), 'rss rango', min(v for t, v in R if t > 120), max(v for t, v in R if t > 120))

# QUIEBRE
d = cargar('resultados/punto-quiebre-raw.json')
D = durs(d)
fin = max(t for t, _, _ in D)
print('QUIEBRE fin', round(fin), 'tmax', round(max(t for t, *_ in d)))
for a in range(240, int(fin), 15):
    b = a + 15
    r = [g for t, m, g, v in d if m == 'http_reqs' and g.get('scenario') == 'viajeros' and a <= t < b]
    vu = [v for t, m, g, v in d if m == 'vus' and a <= t < b]
    dr = sum(v for t, m, g, v in d if m == 'dropped_iterations' and a <= t < b)
    n503 = sum(1 for g in r if g.get('status') == '503')
    e = sum(1 for g in r if g.get('status') not in ('200', '201'))
    print(' ', a, 'tasa', round(1 + 59 * (a + 7.5) / 600, 1), 'req/s', round(len(r) / 15, 1), 'vus', max(vu) if vu else None, 'drop', int(dr),
          'p95', w(D, a, b)[0], 'inc', w(D, a, b, 'incidentes_ruta')[0], 'err%', round(100 * e / max(1, len(r)), 2), '503', n503, 'n', len(r))
print(' no ok', noks(d))
print(' primer 503', min(t for t, m, g, v in d if m == 'http_reqs' and g.get('status') == '503'))
c = collections.Counter(int(t) for t, m, g, v in d if m == 'http_reqs' and g.get('scenario') == 'viajeros')
print(' max 15s', max((round(sum(c.get(s + i, 0) for i in range(15)) / 15, 1), s) for s in range(0, int(fin) - 14)))
print(' lag fin', [v for t, m, g, v in d if m == 'servidor_lag_event_loop_p99_ms'][-1], 'cola max', max(v for t, m, g, v in d if m == 'servidor_cola_pool'),
      'timeouts', max(v for t, m, g, v in d if m == 'servidor_timeouts_pool'))

# RETO
for fn in ['reto-sin-cache', 'reto-con-cache']:
    d = cargar(f'resultados/{fn}-raw.json')
    print(fn.upper())
    dv = [(g.get('endpoint'), v) for t, m, g, v in d if m == 'http_req_duration' and g.get('scenario') == 'viajeros']
    dp = [v for t, m, g, v in d if m == 'http_req_duration' and g.get('scenario') == 'pantallas']
    rp = [g.get('status') for t, m, g, v in d if m == 'http_reqs' and g.get('scenario') == 'pantallas']
    rv = [g.get('status') for t, m, g, v in d if m == 'http_reqs' and g.get('scenario') == 'viajeros']
    print('  pantallas n', len(dp), 'err', sum(s != '200' for s in rp), 'avg', round(sum(dp) / len(dp), 1), 'p50', round(pct(dp, .5)), 'p90', round(pct(dp, .9)),
          'p95', round(pct(dp, .95)), 'p99', round(pct(dp, .99)), 'max', round(max(dp)))
    sa = [v for t, m, g, v in d if m == 'http_req_duration' and g.get('scenario') == 'pantallas'][60:]
    print('  pantallas sin 60 primeras: avg', round(sum(sa) / len(sa), 1), 'ocupacion %', round(7.5 * sum(sa) / len(sa) / 10, 1))
    al = [v for _, v in dv]
    print('  viajeros n', len(al), 'p95', round(pct(al, .95)), 'p99', round(pct(al, .99)), 'err%', round(100 * sum(s not in ('200', '201') for s in rv) / len(rv), 2), collections.Counter(rv))
    for e in ['buscar_rutas', 'detalle_ruta', 'incidentes_ruta', 'reportar_incidente', 'estadisticas', 'eta', 'login']:
        x = [v for ep, v in dv if ep == e]
        print('   ', e, 'n', len(x), 'p50', round(pct(x, .5)), 'p90', round(pct(x, .9)), 'p95', round(pct(x, .95)), 'p99', round(pct(x, .99)))
    print('  dropped', sum(v for t, m, g, v in d if m == 'dropped_iterations'), open(f'resultados/{fn}-metricas.txt', encoding='utf-8').read()[:240])

# HUMO
print('HUMO')
fs = sorted(glob.glob('resultados/humo-*.txt'))
tot = collections.Counter()
pas = 0
for f in fs:
    s = open(f, encoding='utf-8').read()
    nc = re.findall(r'NO CUMPLE\s+(.+)', s)
    if not nc:
        pas += 1
    for x in nc:
        tot[x.strip()] += 1
    eta = re.search(r'\n\s+eta\s+\d+ ms\s+\d+ ms\s+(\d+) ms', s).group(1)
    print(' ', f[-28:], len(nc), re.search(r'Checks exitosos:\s+([\d.]+)', s).group(1), eta, re.search(r'Tasa de error HTTP:\s+([\d.]+)', s).group(1))
print(' n', len(fs), 'pasan', pas, tot)
