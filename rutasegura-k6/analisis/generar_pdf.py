#!/usr/bin/env python3
"""Convierte un .md del informe en PDF con Chrome sin interfaz e inserta las gráficas ({{grafica:nombre}}).

Uso (desde la raíz del proyecto):
  python3 -I analisis/generar_pdf.py informe/informe-tecnico.md informe/Informe_Tecnico_RutaSegura.pdf [--tamano 9.2]
"""
import argparse
import html
import json
import pathlib
import re
import shutil
import subprocess
import tempfile

# Paleta en blanco, negro y gris: la segunda serie de cada gráfica se distingue con línea punteada.
AZUL = "#555555"
NARANJA = "#000000"
TINTA = "#000000"
TINTA_2 = "#444444"
REJILLA = "#dddddd"
SUPERFICIE = "#ffffff"


def ticks(maximo, n=5):
    paso_base = maximo / n
    magnitud = 10 ** len(str(int(paso_base))) / 10 if paso_base >= 1 else 1
    for m in (1, 2, 2.5, 5, 10):
        paso = m * magnitud
        if paso >= paso_base:
            break
    salida, v = [], 0
    while v <= maximo + 1e-9:
        salida.append(v)
        v += paso
    if salida[-1] < maximo:
        salida.append(v)
    return salida


def linea(series, ancho, alto, x_titulo, y_titulo, x_max, referencias=(), bandas=(), etiquetas_x=None, y_max=None):
    """Gráfica de líneas en SVG. series = [(nombre, color, [[x, y], ...]), ...]"""
    iz, de, ar, ab = 44, 12, 22 if bandas else 10, 30
    ancho_p, alto_p = ancho - iz - de, alto - ar - ab
    tope = y_max or max(max(p[1] for p in s[2]) for s in series) * 1.05
    marcas_y = ticks(tope)
    tope = marcas_y[-1]
    px = lambda x: iz + x / x_max * ancho_p
    py = lambda y: ar + alto_p - y / tope * alto_p
    p = [f'<svg viewBox="0 0 {ancho} {alto}" role="img" aria-label="{html.escape(y_titulo)} frente a {html.escape(x_titulo)}" xmlns="http://www.w3.org/2000/svg" font-family="Liberation Sans, Arial, sans-serif">']
    for inicio, fin, texto in bandas:
        p.append(f'<text x="{(px(inicio) + px(fin)) / 2:.1f}" y="{ar - 8}" font-size="9" fill="{TINTA_2}" text-anchor="middle">{html.escape(texto)}</text>')
        p.append(f'<line x1="{px(inicio):.1f}" x2="{px(inicio):.1f}" y1="{ar}" y2="{ar + alto_p}" stroke="{REJILLA}" stroke-width="1"/>')
    for m in marcas_y:
        p.append(f'<line x1="{iz}" x2="{ancho - de}" y1="{py(m):.1f}" y2="{py(m):.1f}" stroke="{REJILLA}" stroke-width="1"/>')
        p.append(f'<text x="{iz - 6}" y="{py(m) + 3:.1f}" font-size="9" fill="{TINTA_2}" text-anchor="end">{m:g}</text>')
    for x, texto in etiquetas_x:
        p.append(f'<text x="{px(x):.1f}" y="{ar + alto_p + 13}" font-size="9" fill="{TINTA_2}" text-anchor="middle">{texto}</text>')
    p.append(f'<text x="{iz + ancho_p / 2}" y="{alto - 3}" font-size="9.5" fill="{TINTA_2}" text-anchor="middle">{html.escape(x_titulo)}</text>')
    p.append(f'<text transform="translate(10 {ar + alto_p / 2}) rotate(-90)" font-size="9.5" fill="{TINTA_2}" text-anchor="middle">{html.escape(y_titulo)}</text>')
    for valor, texto in referencias:
        p.append(f'<line x1="{iz}" x2="{ancho - de}" y1="{py(valor):.1f}" y2="{py(valor):.1f}" stroke="{TINTA_2}" stroke-width="1" stroke-dasharray="4 3"/>')
        p.append(f'<text x="{iz + 5}" y="{py(valor) - 4:.1f}" font-size="9" fill="{TINTA_2}" paint-order="stroke" stroke="{SUPERFICIE}" stroke-width="3">{html.escape(texto)}</text>')
    for _, color, puntos in series:
        trazo = " ".join(f"{px(x):.1f},{py(y):.1f}" for x, y in puntos)
        punteada = ' stroke-dasharray="6 3"' if color == AZUL else ""
        p.append(f'<polyline points="{trazo}" fill="none" stroke="{color}" stroke-width="2"{punteada} stroke-linejoin="round" stroke-linecap="round"/>')
    p.append("</svg>")
    leyenda = ""
    if len(series) > 1:
        partes = "".join(
            f'<span class="ley"><i style="border-top:3px {"dashed" if color == AZUL else "solid"} {color}"></i>{html.escape(nombre)}</span>' for nombre, color, _ in series
        )
        leyenda = f'<div class="leyenda">{partes}</div>'
    return leyenda + "".join(p)


def figura(cuerpo, texto):
    return f'<figure>{cuerpo}<figcaption>{texto}</figcaption></figure>'


def graficas(datos):
    salida = {}
    bandas_estres = [(0, 120, "20 VUs"), (120, 240, "50"), (240, 360, "100"), (360, 480, "150"), (480, 600, "10")]
    minutos = [(m * 60, str(m)) for m in range(0, 11, 2)]
    salida["heap"] = figura(
        linea(
            [("Con fuga", NARANJA, datos["resistencia"]["heap"]), ("FUGA_MEMORIA=false", AZUL, datos["resistencia_corregida"]["heap"])],
            680, 150, "Minuto de la prueba", "Heap usado (MB)", 10,
            referencias=[(259, "Límite de heap de Node en el contenedor: 259 MB")],
            etiquetas_x=[(m, str(m)) for m in range(0, 11, 2)], y_max=300,
        ),
        "Figura 3. Heap usado contra el tiempo, con 30 usuarios. Muestras del monitor cada 5 s.",
    )
    salida["estres"] = figura(
        linea(
            [("Configuración por defecto", NARANJA, datos["estres"]["p95"]), ("Optimizada (Actividad 7)", AZUL, datos["estres_optimizada"]["p95"])],
            680, 160, "Minuto de la prueba; arriba, usuarios virtuales de cada escalón", "p95 global (ms)", 600,
            referencias=[(800, "SLO: p95 < 800 ms")], bandas=bandas_estres, etiquetas_x=minutos,
        ),
        "Figura 1. p95 global en ventanas de 15 s durante la prueba de estrés, antes y después de las mejoras.",
    )
    salida["picos"] = figura(
        linea(
            [("p95", NARANJA, datos["picos"]["p95"])],
            680, 140, "Segundo de la prueba; arriba, usuarios virtuales", "p95 global (ms)", 270,
            referencias=[(800, "SLO: p95 < 800 ms")],
            bandas=[(0, 60, "5 VUs"), (60, 70, ""), (70, 130, "150 VUs"), (130, 140, ""), (140, 270, "5 VUs")],
            etiquetas_x=[(s, str(s)) for s in range(0, 271, 30)],
        ),
        "Figura 2. p95 global en ventanas de 5 s durante la prueba de picos.",
    )
    q = datos["quiebre"]
    marcas = [(s, str(s)) for s in range(0, 421, 60)]
    izq = linea([("p95", NARANJA, q["p95"])], 335, 150, "Segundo de la prueba", "p95 global (ms)", 420,
                referencias=[(800, "SLO: 800 ms")], etiquetas_x=marcas)
    der = linea([("req/s", AZUL, q["rps"])], 335, 150, "Segundo de la prueba", "Rendimiento (req/s)", 420, etiquetas_x=marcas)
    salida["quiebre"] = figura(
        f'<div class="dos">{izq}{der}</div>',
        "Figura 4. Prueba de punto de quiebre en ventanas de 15 s: tiempo de respuesta (izquierda) y rendimiento (derecha).",
    )
    return salida


def en_linea(texto):
    t = html.escape(texto, quote=False)
    t = re.sub(r"`([^`]+)`", r"<code>\1</code>", t)
    t = re.sub(r"\*\*([^*]+)\*\*", r"<strong>\1</strong>", t)
    t = re.sub(r"(?<!\*)\*([^*\s][^*]*)\*(?!\*)", r"<em>\1</em>", t)
    return t


def a_html(md, figuras):
    salida, parrafo = [], []
    lineas = md.splitlines()

    def cerrar():
        if parrafo:
            salida.append(f"<p>{en_linea(' '.join(parrafo))}</p>")
            parrafo.clear()

    i = 0
    while i < len(lineas):
        l = lineas[i]
        if l.startswith("```"):
            cerrar()
            bloque = []
            i += 1
            while not lineas[i].startswith("```"):
                bloque.append(lineas[i])
                i += 1
            salida.append(f"<pre>{html.escape(chr(10).join(bloque), quote=False)}</pre>")
        elif m := re.match(r"\{\{grafica:(\w+)\}\}", l):
            cerrar()
            salida.append(figuras[m.group(1)])
        elif m := re.match(r"(#{1,4}) (.*)", l):
            cerrar()
            n = len(m.group(1))
            salida.append(f"<h{n}>{en_linea(m.group(2))}</h{n}>")
        elif l.startswith("|"):
            cerrar()
            filas = []
            while i < len(lineas) and lineas[i].startswith("|"):
                filas.append([c.strip() for c in lineas[i].strip().strip("|").split("|")])
                i += 1
            i -= 1
            cabeza = "".join(f"<th>{en_linea(c)}</th>" for c in filas[0])
            cuerpo = "".join("<tr>" + "".join(f"<td>{en_linea(c)}</td>" for c in f) + "</tr>" for f in filas[2:])
            salida.append(f"<table><thead><tr>{cabeza}</tr></thead><tbody>{cuerpo}</tbody></table>")
        elif l.startswith("- "):
            cerrar()
            items = []
            while i < len(lineas) and (lineas[i].startswith("- ") or lineas[i].startswith("  ")):
                if lineas[i].startswith("- "):
                    items.append(lineas[i][2:])
                else:
                    items[-1] += " " + lineas[i].strip()
                i += 1
            i -= 1
            salida.append("<ul>" + "".join(f"<li>{en_linea(x)}</li>" for x in items) + "</ul>")
        elif re.match(r"\d+\. ", l):
            cerrar()
            items = []
            while i < len(lineas) and re.match(r"\d+\. ", lineas[i]):
                items.append(re.sub(r"^\d+\. ", "", lineas[i]))
                i += 1
            i -= 1
            salida.append("<ol>" + "".join(f"<li>{en_linea(x)}</li>" for x in items) + "</ol>")
        elif not l.strip():
            cerrar()
        else:
            parrafo.append(l.strip())
        i += 1
    cerrar()
    return "\n".join(salida)


CSS = """
@page { size: Letter; margin: 13mm 14mm 12mm; }
* { box-sizing: border-box; }
body { font-family: 'Liberation Sans', Arial, sans-serif; font-size: TAMANOpt; line-height: 1.32; color: #000; margin: 0; background: #fff; }
h1 { font-size: 17pt; margin: 0 0 2pt; color: #000; }
h2 { font-size: 11.5pt; margin: 9pt 0 3pt; color: #000; border-bottom: 1px solid #888; padding-bottom: 1.5pt; break-after: avoid; }
h3 { font-size: 10pt; margin: 6pt 0 2pt; break-after: avoid; }
h4 { font-size: 9.5pt; margin: 5pt 0 1pt; break-after: avoid; }
p { margin: 0 0 3.5pt; orphans: 2; widows: 2; }
p:has(+ table), p:has(+ pre), p:has(+ ul) { break-after: avoid; }
ul, ol { margin: 0 0 3.5pt; padding-left: 13pt; }
li { margin-bottom: 1pt; }
code { font-family: 'Liberation Mono', 'DejaVu Sans Mono', monospace; font-size: .88em; background: #eeeeee; padding: 0 1.5pt; border-radius: 2px; overflow-wrap: anywhere; }
pre { font-family: 'Liberation Mono', 'DejaVu Sans Mono', monospace; font-size: .8em; background: #eeeeee; padding: 4pt 6pt; margin: 0 0 4pt; border-radius: 3px; white-space: pre-wrap; overflow-wrap: anywhere; break-inside: avoid; line-height: 1.25; }
table { width: 100%; border-collapse: collapse; margin: 2pt 0 5pt; font-size: .9em; break-inside: avoid; }
thead { display: table-header-group; }
th { background: #e6e6e6; text-align: left; padding: 1.8pt 3.5pt; border: 1px solid #888; font-weight: 700; }
td { padding: 1.6pt 3.5pt; border: 1px solid #bbb; vertical-align: top; }
tr { break-inside: avoid; }
figure { margin: 3pt 0 6pt; break-inside: avoid; }
figure svg { width: 100%; height: auto; display: block; }
figcaption { font-size: .85em; color: #444; margin-top: 1pt; }
.dos { display: grid; grid-template-columns: 1fr 1fr; gap: 8pt; }
.leyenda { display: flex; gap: 12pt; font-size: .9em; color: #444; margin-bottom: 1pt; }
.ley i { display: inline-block; width: 14pt; height: 0; margin-right: 4pt; vertical-align: middle; }
"""


def chrome():
    """Ubica Chrome o Edge en Linux y en Windows."""
    candidatos = [
        shutil.which("google-chrome"),
        shutil.which("chrome"),
        r"C:\Program Files\Google\Chrome\Application\chrome.exe",
        r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
    ]
    return next(c for c in candidatos if c and pathlib.Path(c).exists())


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("entrada")
    parser.add_argument("salida")
    parser.add_argument("--tamano", default="9.2")
    args = parser.parse_args()

    datos = json.loads(pathlib.Path("informe/datos-graficas.json").read_text(encoding="utf-8"))
    md = pathlib.Path(args.entrada).read_text(encoding="utf-8")
    titulo = re.search(r"^# (.*)$", md, re.M).group(1)
    cuerpo = a_html(md, graficas(datos))
    documento = (
        f'<!doctype html><html lang="es"><head><meta charset="utf-8"><title>{html.escape(titulo)}</title>'
        f"<style>{CSS.replace('TAMANO', args.tamano)}</style></head><body>{cuerpo}</body></html>"
    )
    destino = pathlib.Path(args.salida).resolve()
    with tempfile.TemporaryDirectory() as tmp:
        origen = pathlib.Path(tmp) / "doc.html"
        origen.write_text(documento, encoding="utf-8")
        subprocess.run(
            [chrome(), "--headless=new", "--disable-gpu", "--no-pdf-header-footer", "--allow-file-access-from-files",
             f"--user-data-dir={tmp}/perfil", f"--print-to-pdf={destino}", origen.as_uri()],
            check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=120,
        )
    # Chrome escribe un nodo /Pages con /Count en texto plano; no hace falta pdfinfo.
    conteos = re.findall(rb"/Type\s*/Pages.*?/Count\s+(\d+)|/Count\s+(\d+).*?/Type\s*/Pages", destino.read_bytes(), re.S)
    print(destino.name, "generado; páginas:", max((int(a or b) for a, b in conteos), default="ver en un visor"))


if __name__ == "__main__":
    main()
