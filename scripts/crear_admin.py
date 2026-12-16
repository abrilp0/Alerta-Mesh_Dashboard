#!/usr/bin/env python3
"""Crea un administrador de www.alertamesh.cl, o le cambia la contraseña.

Uso, desde la raíz del proyecto:

    python scripts/crear_admin.py

Pide el correo, el nombre y la contraseña (no se ve mientras se escribe). Las credenciales
de la base de datos se leen de Vercel en el momento y no quedan guardadas en el equipo.
Requiere Node.js y tener iniciada la sesión en la CLI de Vercel (npx vercel login).
"""
import base64
import getpass
import hashlib
import os
import re
import secrets
import shutil
import ssl
import subprocess
import sys
import tempfile
import uuid

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LINKED = os.path.join(ROOT, "build", "alertamesh-demo")


def load_pymysql():
    target = os.path.join(tempfile.gettempdir(), "alertamesh-pymysql")
    sys.path.insert(0, target)
    try:
        import pymysql
    except ImportError:
        print("Instalando PyMySQL (solo la primera vez)...")
        subprocess.run([sys.executable, "-m", "pip", "install", "--quiet", "--disable-pip-version-check",
                        "--target", target, "pymysql"], check=True)
        import pymysql
    return pymysql


def database_settings():
    npx = shutil.which("npx") or sys.exit("No se encontró npx: instale Node.js.")
    if not os.path.isdir(os.path.join(LINKED, ".vercel")):
        sys.exit(f"{LINKED} no está vinculada al proyecto de Vercel.")
    print("Conectando...")
    values = {}
    with tempfile.TemporaryDirectory() as tmp:
        path = os.path.join(tmp, "env")
        result = subprocess.run(
            [npx, "--yes", "vercel@latest", "env", "pull", path, "--environment=production", "--yes", "--cwd", LINKED],
            stdin=subprocess.DEVNULL, capture_output=True,
        )
        if result.returncode != 0 or not os.path.isfile(path):
            sys.exit("No se pudieron leer las variables desde Vercel. Pruebe con: npx vercel login")
        with open(path, encoding="utf-8") as f:
            for line in f:
                key, _, value = line.strip().partition("=")
                if key.startswith("TIDB_"):
                    values[key] = value.strip('"')
    missing = [k for k in ("TIDB_HOST", "TIDB_PORT", "TIDB_USER", "TIDB_PASSWORD", "TIDB_DATABASE") if not values.get(k)]
    if missing:
        sys.exit("Faltan variables en Vercel: " + ", ".join(missing))
    return values


def ask_password():
    while True:
        first = getpass.getpass("Contraseña (mínimo 12 caracteres, no se verá al escribir): ")
        if not 12 <= len(first) <= 128:
            print(f"  Escribió {len(first)} caracteres. Debe tener entre 12 y 128.")
        elif first != getpass.getpass("Repita la contraseña: "):
            print("  Las dos contraseñas no coinciden.")
        else:
            return first


def hash_password(password):
    """Mismo formato que verifica api/email-auth-router.ts."""
    def b64(data):
        return base64.urlsafe_b64encode(data).rstrip(b"=").decode()
    salt = secrets.token_bytes(16)
    derived = hashlib.scrypt(password.encode(), salt=salt, n=16384, r=8, p=1, dklen=64)
    return f"scrypt$16384$8$1${b64(salt)}${b64(derived)}"


def main():
    pymysql = load_pymysql()
    settings = database_settings()
    db = pymysql.connect(
        host=settings["TIDB_HOST"], port=int(settings["TIDB_PORT"]), user=settings["TIDB_USER"],
        password=settings["TIDB_PASSWORD"], database=settings["TIDB_DATABASE"],
        ssl=ssl.create_default_context(), connect_timeout=20, charset="utf8mb4",
    )
    with db, db.cursor() as cur:
        cur.execute("SELECT email FROM local_auth_accounts ORDER BY id")
        existing = [row[0] for row in cur.fetchall()]
        print("\nAdministradores actuales: " + (", ".join(existing) if existing else "ninguno"))

        email = input("\nCorreo del administrador: ").strip().lower()
        if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email) or len(email) > 320:
            sys.exit("Ese correo no es válido. No se cambió nada.")

        if email in existing:
            answer = input("Ese correo ya existe. ¿Cambiarle la contraseña? (s/n): ").strip().lower()
            if answer != "s":
                sys.exit("No se cambió nada.")
            cur.execute("UPDATE local_auth_accounts SET passwordHash = %s, updatedAt = NOW() WHERE email = %s",
                        (hash_password(ask_password()), email))
            db.commit()
            print(f"\nListo: contraseña cambiada para {email}.")
            return

        name = input("Nombre (como se verá en la consola): ").strip() or email.split("@")[0]
        password_hash = hash_password(ask_password())
        cur.execute("INSERT INTO users (unionId, name, email, role) VALUES (%s, %s, %s, 'admin')",
                    (f"email:{uuid.uuid4()}", name[:255], email))
        cur.execute("INSERT INTO local_auth_accounts (userId, email, passwordHash) VALUES (%s, %s, %s)",
                    (cur.lastrowid, email, password_hash))
        db.commit()
        print(f"\nListo: {email} ya puede entrar en https://www.alertamesh.cl/login")


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        sys.exit("\nCancelado. No se cambió nada.")
