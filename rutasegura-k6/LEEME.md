# Taller k6 RutaSegura: solución

ASCAS12 · Santiago Gómez Cano (202220057) y Jeniffer Cano Sandoval (202220293)

Partimos del proyecto con comentarios que publicó el docente. Todas las pruebas se corrieron de nuevo sobre esa versión, en Windows 11 con Docker. No corregimos ningún defecto de la API: lo que falla se dejó fallando y está documentado en el informe.

## Entregables

| Entregable | Ubicación |
|---|---|
| Informe técnico en PDF (10 páginas) | `informe/Informe_Tecnico_RutaSegura.pdf` |
| Fuente del informe y datos de las gráficas | `informe/informe-tecnico.md`, `informe/datos-graficas.json` |
| Resultados de cada corrida (`.txt`, `.json`, `.html`) | `resultados/` |
| Script del reto | `k6/06-reto-estudiante.js` |

## Qué cambió frente al proyecto del docente

- `k6/06-reto-estudiante.js`: se resolvió el reto (escenario `pantallas`, umbrales exclusivos y `pantallaControl`).
- `informe/`, `analisis/` y este archivo son nuevos.
- `resultados/` tiene solo las corridas de este equipo.
- `api/` y el resto de `k6/`, `grafana/`, `docker-compose.yml` y `README.md` no cambiaron (salvo una línea del árbol de carpetas en el README).

## Qué hay en `analisis/`

Scripts de apoyo para repetir las corridas y calcular los valores del informe.

| Archivo | Para qué sirve |
|---|---|
| `correr_todo.sh` | Corre toda la batería en orden, con su humo previo |
| `correr_prueba.sh`, `humo_previo.sh`, `leer_metricas.sh` | Piezas que usa el anterior |
| `por_tramo.py`, `valores_informe.py` | Calculan p95 y errores por tramo o escalón desde los `-raw.json` |
| `extraer_series.py` | Extrae las series de las gráficas a `informe/datos-graficas.json` |
| `tendencia_heap.py` | Ajusta la tendencia del heap y proyecta cuándo llega a un límite |
| `efecto_eta.py` | Mide cuánto pesa ETA en la cola de latencia global |
| `estados_y_recuperacion.py` | Cuenta códigos HTTP por tramo y calcula ventanas cortas de recuperación |
| `generar_pdf.py` | Convierte `informe/informe-tecnico.md` en PDF (necesita Chrome o Edge) |
| `consola/` | `corridas.log` y `humo-intentos.log` (códigos de salida e incidentes), `entorno.txt` y el log de cada prueba |

## Evidencia por actividad

Cada prueba deja un resumen con fecha (`.txt` y `.json`). El nombre sale del script, por eso las corridas de un mismo script se distinguen por la hora.

| Actividad | Resumen | Otros archivos en `resultados/` |
|---|---|---|
| 0. Humo oficial | `humo-2026-11-04T03-58-28` | Las demás `humo-*` son las corridas previas a cada prueba |
| 2. Carga | `carga-2026-11-04T04-03-59` | `carga.html` |
| 3. Estrés | `estres-2026-11-04T04-19-16` | `estres.html`, `estres-metricas.txt` |
| 4. Picos | `picos-2026-11-04T04-29-43` | `picos.html`, `picos-metricas.txt` |
| 5. Resistencia con fuga | `resistencia-2026-11-04T04-42-55` | `resistencia.html`, `resistencia-metricas.txt` |
| 5. Resistencia corregida | `resistencia-2026-11-04T04-53-55` | `resistencia-corregida.html`, `-metricas.txt` |
| 6. Punto de quiebre | `punto-quiebre-2026-11-04T05-02-26` | `punto-quiebre.html` |
| 7. Estrés optimizado | `estres-2026-11-04T12-57-25` | `estres-optimizada.html`, `-metricas.txt` |
| 8. Reto sin caché | `reto-2026-11-04T13-03-04` | `reto-sin-cache.html`, `-metricas.txt` |
| 8. Reto con caché | `reto-2026-11-04T13-07-12` | `reto-con-cache.html`, `-metricas.txt` |

### Archivos `-raw.json`

Cada prueba también generó un `-raw.json` con las muestras individuales de k6 (`--out json`, del Anexo del taller). Pesan entre 20 y 167 MB, por eso **no están en el repositorio** (GitHub no admite archivos de más de 100 MB) y el `.gitignore` los excluye. Los scripts de `analisis/` que calculan valores por escalón dependen de ellos. Para regenerarlos hay que repetir las corridas (ver abajo).

## Cómo ejecutar

Lea `README.md`, el documento original del proyecto. Desde esta carpeta:

```bash
docker compose up -d --build api
docker compose run --rm k6 run k6/00-humo.js
```

Para repetir toda la batería desde Git Bash (cerca de 1,5 horas, con Docker y Node.js):

```bash
bash analisis/correr_todo.sh
```

Ese script omite las corridas ya anotadas en `analisis/consola/corridas.log`. Si quiere repetir todo desde cero, borre ese archivo antes.
