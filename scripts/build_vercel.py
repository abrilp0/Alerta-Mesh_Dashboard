#!/usr/bin/env python3
"""Genera el sitio estático público (demostración + página de descarga) para Vercel.

Uso, desde la raíz del proyecto:

    python scripts/build_vercel.py --apk     (sin --apk no se ofrece la descarga)
    npx vercel deploy build/alertamesh-demo --prod

El resultado NO es la central: no hay radio ni base de datos, y los datos del
dashboard son ficticios. Con --apk publica el .apk más reciente de data/app/,
que cualquiera podrá descargar.
"""
import glob
import hashlib
import json
import os
import shutil
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FRONTEND = os.path.join(ROOT, "frontend")
OUT = os.path.join(ROOT, "build", "alertamesh-demo")

ESRI = "https://server.arcgisonline.com/ArcGIS/rest/services"
VERCEL = {
    "cleanUrls": True,
    "rewrites": [
        {"source": "/api/tiles/street/:z/:x/:y.png", "destination": ESRI + "/World_Street_Map/MapServer/tile/:z/:y/:x"},
        {"source": "/api/tiles/sat/:z/:x/:y.png", "destination": ESRI + "/World_Imagery/MapServer/tile/:z/:y/:x"},
        {"source": "/api/app-info", "destination": "/app-info.json"},
    ],
    "headers": [{"source": "/(.*)", "headers": [{"key": "X-Robots-Tag", "value": "noindex"}]}],
}

STYLE = """<style>
  .demo-bar { padding: 8px 16px; background: #F7B955; color: #1B1C25; font-size: 13px; text-align: center; font-weight: 500; }
  .demo-bar a { color: #1B1C25; text-decoration: underline; }
  .demo-credit { position: absolute; z-index: 500; right: 0; top: 0; padding: 1px 6px; background: var(--rail); color: var(--muted); font-size: 10.5px; }
</style>
"""
EMERGENCY = 'En una emergencia llame al <a href="tel:131">131</a>, <a href="tel:132">132</a> o <a href="tel:133">133</a>.'


def read(path):
    with open(path, "r", encoding="utf-8") as f:
        return f.read()


def write(name, text):
    with open(os.path.join(OUT, name), "w", encoding="utf-8", newline="\n") as f:
        f.write(text)


def replace_once(text, old, new):
    if text.count(old) != 1:
        sys.exit(f"No se encontró exactamente una vez: {old!r}. Revise scripts/build_vercel.py.")
    return text.replace(old, new)


def demo_state():
    """Estado de ejemplo, producido por la misma lógica que usa la central."""
    with tempfile.TemporaryDirectory() as tmp:
        db = os.path.join(tmp, "demo.db")
        subprocess.run([sys.executable, os.path.join(ROOT, "scripts", "demo_data.py"), db], check=True)
        code = ("import json, sys; sys.path.insert(0, sys.argv[1]); from backend import operations; "
                "sys.stdout.buffer.write(json.dumps(operations.get_state(0x0A000001)).encode())")
        env = dict(os.environ, ALERTAMESH_DB_PATH=db, ALERTAMESH_SITE_NAME="Demostración")
        out = subprocess.run([sys.executable, "-c", code, ROOT], env=env, check=True, capture_output=True)
        return json.loads(out.stdout.decode())


def add_apk():
    """Copia el APK al sitio y devuelve los datos que muestra la página de descarga."""
    found = glob.glob(os.path.join(ROOT, "data", "app", "*.apk"))
    if not found:
        sys.exit("No hay ningún .apk en data/app/.")
    source = max(found, key=os.path.getmtime)
    os.makedirs(os.path.join(OUT, "descarga"))
    shutil.copy(source, os.path.join(OUT, "descarga", "AlertaMesh.apk"))
    with open(source, "rb") as f:
        content = f.read()
    return {"name": "AlertaMesh.apk", "size": len(content), "sha256": hashlib.sha256(content).hexdigest()}


def main():
    # Solo se borra el contenido generado; se conserva .vercel (vínculo con el proyecto)
    os.makedirs(OUT, exist_ok=True)
    for name in os.listdir(OUT):
        path = os.path.join(OUT, name)
        if name == ".vercel":
            continue
        shutil.rmtree(path) if os.path.isdir(path) else os.remove(path)
    shutil.copytree(os.path.join(FRONTEND, "static"), os.path.join(OUT, "static"))

    state = json.dumps(demo_state(), ensure_ascii=False).replace("</", "<\\/")
    write("static/js/demo-data.js", "window.DEMO_STATE = " + state + ";\n")
    shutil.copy(os.path.join(ROOT, "scripts", "vercel", "demo.js"), os.path.join(OUT, "static", "js", "demo.js"))

    page = read(os.path.join(FRONTEND, "index.html"))
    page = replace_once(page, "</head>", STYLE + "</head>")
    page = replace_once(page, '<div class="shell">',
                        '<div class="demo-bar">Demostración con datos ficticios: no envía ni recibe mensajes reales. '
                        + EMERGENCY + '</div>\n  <div class="shell">')
    page = replace_once(page, '<script src="/static/js/app.js',
                        '<script src="/static/js/demo-data.js"></script>\n  <script src="/static/js/demo.js"></script>\n'
                        '  <script src="/static/js/app.js')
    write("index.html", page)

    app = read(os.path.join(FRONTEND, "app.html"))
    app = replace_once(app, "</head>", STYLE + "</head>")
    app = replace_once(app, '<main class="dl">',
                       '<div class="demo-bar">Proyecto en desarrollo: todavía no es un servicio de emergencia en funcionamiento. '
                       + EMERGENCY + ' <a href="/">Ver la demostración</a></div>\n  <main class="dl">')
    app = replace_once(app, '<div class="dl__box">Si estás conectado', '<div class="dl__box" hidden>Si estás conectado')
    # Sin central no hay código QR
    app = replace_once(app, 'id="share">', 'id="share" hidden>')
    app = replace_once(app, ' src="/api/app-qr.svg"', "")
    write("app.html", app)

    apk = add_apk() if "--apk" in sys.argv[1:] else None
    config = dict(VERCEL)
    if apk:
        config["rewrites"] = VERCEL["rewrites"] + [{"source": "/descarga/apk", "destination": "/descarga/AlertaMesh.apk"}]
        config["headers"] = VERCEL["headers"] + [{"source": "/descarga/(.*)", "headers": [
            {"key": "Content-Type", "value": "application/vnd.android.package-archive"},
            {"key": "Content-Disposition", "value": 'attachment; filename="AlertaMesh.apk"'},
        ]}]
    else:
        script = read(os.path.join(OUT, "static", "js", "download.js"))
        write("static/js/download.js", replace_once(script, "La app todavía no está cargada en esta central.",
                                                    "La descarga todavía no está habilitada en este sitio."))
    write("app-info.json", json.dumps({"version": "", "apk": apk, "zip": None}))
    write("vercel.json", json.dumps(config, indent=2))
    print(f"Sitio generado en {OUT}")


if __name__ == "__main__":
    main()
