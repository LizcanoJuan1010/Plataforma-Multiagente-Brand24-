#!/usr/bin/env python3
"""
Carga masiva de libros de derecho a la KB universal de PalomaOS (Plan v1.1 - Fase 0).

Sube todo un directorio (recursivamente o no) al endpoint
POST /api/salud/rag/documentos/upload, marcando cada documento con la
categoria/agente que detecte por nombre de archivo o por flags.

Uso (dentro del container paloma-os):
    python scripts/bulk_upload_legal_books.py \\
        --dir /app/uploads/legal_books_pending \\
        --concurrency 2

Uso (host - SSH):
    # 1. Copiar archivos al VPS
    scp /local/biblioteca_legal/*.pdf root@vps:/root/PalomaPresidentialAdministrativeComplete/services/paloma-os/uploads/legal_books_pending/

    # 2. Lanzar el script dentro del container
    cd /root/PalomaPresidentialAdministrativeComplete
    docker compose -f docker-compose.prod.yml -p palomapresidentialadministrativecomplete \\
        exec paloma-os python scripts/bulk_upload_legal_books.py \\
        --dir /app/uploads/legal_books_pending \\
        --concurrency 2

Flags principales:
    --dir       Directorio a recorrer (requerido)
    --rama      Fuerza categoria para TODO el batch (override autodeteccion)
    --agentes   Lista coma-separada de agentes (default: legal_dispatcher).
                Usa 'todos' para que cualquier agente vea el material.
    --concurrency  Uploads en paralelo (2-4 recomendado)
    --recursive Recorre subdirectorios
    --done-dir  Mueve archivos exitosos a este directorio
    --dry-run   Solo lista que haria, no sube
    --ext       Extensiones permitidas (default: pdf,docx,txt,md)

Estructura recomendada para autodeteccion (no necesitas --rama si nombras asi):

    legal_books_pending/
      ├── constitucional/
      │     ├── constitucion-comentada-cepeda.pdf
      │     └── tratado-derecho-constitucional.pdf
      ├── penal/
      │     ├── codigo-penal-2025.pdf
      │     └── manual-derecho-penal-velasquez.pdf
      ├── tributario/
      │     └── estatuto-tributario-anotado-2026.pdf
      └── jurisprudencia/
            ├── sentencia-C-355-2006.pdf
            └── sentencia-SU-039-1997.pdf

Si se pasa --recursive, el nombre del SUBDIRECTORIO se usa como pista de rama
si coincide con una rama valida.
"""
from __future__ import annotations

import argparse
import asyncio
import re
import sys
from pathlib import Path
from typing import Iterable

try:
    import httpx
except ImportError:
    print("ERROR: falta httpx. Instala con: pip install httpx", file=sys.stderr)
    sys.exit(1)


API_BASE = "http://localhost:8000"   # dentro del container paloma-os
TIMEOUT = 600.0                       # libros grandes con OCR pueden demorar


# ---------------------------------------------------------------------------
# Reglas de autodeteccion
# ---------------------------------------------------------------------------
# Match por keyword en el path (filename o directorio padre).

RAMA_HINTS: dict[str, list[str]] = {
    "constitucional":     ["constituc", "tutela", "cp1991", "cp-1991", "amparo"],
    "penal":              ["penal", "cpp", "delito", "criminolog", "criminal"],
    "civil":              ["civil", "obligacion", "contrat", "sucesion", "bienes"],
    "comercial":          ["comerc", "ccom", "sociedad", "sas", "mercantil"],
    "administrativo":     ["administrativo", "cpaca", "ley-1437", "ley1437"],
    "tributario":         ["tributari", "estatuto-tributari", "dian", "iva", "renta", "impuest"],
    "laboral":            ["laboral", "cst", "trabajo", "seguridad-social", "pension"],
    "electoral":          ["electoral", "cne", "ley-996", "ley996", "ley-1475", "ley1475", "garantias"],
    "contratacion_estatal": ["contratac", "secop", "ley-80", "ley80", "ley-1150", "ley1150", "ley-2069"],
    "disciplinario":      ["disciplinari", "ley-1952", "cdu", "procuradur"],
    "ambiental":          ["ambient", "ley-99", "licencia-ambiental", "ecolog"],
    "indigena_etnico":    ["indigena", "etnico", "consulta-previa", "convenio-169", "convenio169", "narp"],
    "internacional":      ["internacional", "tratado", "viena", "exequatur"],
    "familia_menores":    ["familia", "menor", "infancia-adolescencia", "ley-1098", "ley1098", "cia"],
    "ddhh":               ["derechos-humanos", "ddhh", "cidh", "corte-idh", "interamerican"],
    "jep_transicional":   ["jep", "transicional", "ley-1820", "ley1820", "macrocaso", "amnistia"],
    "competencia_consumidor": ["competencia", "consumidor", "ley-1480", "ley1480", "sic"],
    "financiero_seguros": ["financier", "seguros", "eosf", "valores", "superfinancier"],
    "propiedad_intelectual": ["propiedad-intelectual", "marca", "patente", "autor", "habeas-data", "ley-1581", "ley1581"],
    "agrario_tierras":    ["agrari", "tierras", "ley-160", "ley160", "restituc", "baldio", "ant"],
    "urbanistico":        ["urbanistic", "pot", "ley-388", "ley388", "espacio-publico"],
    "militar_policia":    ["militar", "policia", "ley-1407", "ley1407", "ley-836", "ley836"],
    "notarial_registral": ["notarial", "registral", "snr", "escritur", "decreto-960", "decreto960"],
    "fiscal_control_juridico": ["contraloria", "responsabilidad-fiscal", "ley-610", "ley610", "control-fiscal"],
    "jurisprudencia":     ["sentencia", "auto-", "fallo", "jurisprudencia", "sala-civil", "sala-penal", "sala-laboral"],
    "doctrina_juridica":  ["manual", "tratado", "curso-", "comentar", "doctrin"],
}

RAMA_TO_AGENTS: dict[str, list[str]] = {
    "constitucional":        ["legal_constitucional"],
    "penal":                 ["legal_penal"],
    "civil":                 ["legal_civil"],
    "comercial":             ["legal_comercial_societario"],
    "administrativo":        ["legal_administrativo"],
    "tributario":            ["legal_tributario"],
    "laboral":               ["legal_laboral"],
    "electoral":             ["legal_electoral"],
    "contratacion_estatal":  ["legal_contratacion_estatal"],
    "disciplinario":         ["legal_disciplinario"],
    "ambiental":             ["legal_ambiental"],
    "indigena_etnico":       ["legal_indigena_etnico"],
    "internacional":         ["legal_internacional"],
    "familia_menores":       ["legal_familia"],
    "ddhh":                  ["legal_dd_humanos"],
    "jep_transicional":      ["legal_jep_transicional"],
    "competencia_consumidor": ["legal_competencia_consumidor"],
    "financiero_seguros":    ["legal_financiero_seguros"],
    "propiedad_intelectual": ["legal_propiedad_intelectual"],
    "agrario_tierras":       ["legal_agrario_tierras"],
    "urbanistico":           ["legal_urbanistico"],
    "militar_policia":       ["legal_militar_policia"],
    "notarial_registral":    ["legal_notarial_registral"],
    "fiscal_control_juridico": ["legal_fiscal_control"],
    # Estos los ven todos los legales:
    "jurisprudencia":        ["todos"],
    "doctrina_juridica":     ["todos"],
}


def detect_rama(path: Path) -> str:
    """Detecta rama por subdirectorio o por palabra clave en filename."""
    haystack = str(path).lower().replace("_", "-")
    # 1. Match exacto del nombre del directorio padre con una rama valida
    parent = path.parent.name.lower().replace("_", "-")
    for rama in RAMA_TO_AGENTS:
        if parent == rama.replace("_", "-") or parent == rama:
            return rama
    # 2. Match por keyword
    for rama, hints in RAMA_HINTS.items():
        if any(h in haystack for h in hints):
            return rama
    return "doctrina_juridica"


def derive_titulo(path: Path) -> str:
    name = path.stem
    name = name.replace("_", " ").replace("-", " ")
    name = re.sub(r"\s+", " ", name).strip()
    if not name:
        name = path.name
    return name.title()


def collect_files(base: Path, exts: set[str], recursive: bool) -> list[Path]:
    if recursive:
        it = base.rglob("*")
    else:
        it = base.iterdir()
    files: list[Path] = []
    for p in it:
        if p.is_file() and p.suffix.lower() in exts and not p.name.startswith("."):
            files.append(p)
    files.sort()
    return files


async def upload_one(
    client: httpx.AsyncClient,
    path: Path,
    force_rama: str | None,
    force_agentes: list[str] | None,
    done_dir: Path | None,
    dry_run: bool,
) -> tuple[bool, str]:
    rama = (force_rama or detect_rama(path)).strip()
    if force_agentes:
        agentes = force_agentes
    else:
        agentes = RAMA_TO_AGENTS.get(rama, ["legal_dispatcher"])
    titulo = derive_titulo(path)

    label = f"{path.name} -> rama={rama} agentes={agentes}"
    if dry_run:
        print(f"[DRY] {label}")
        return True, "dry-run"

    try:
        size_bytes = path.stat().st_size
    except OSError as e:
        return False, f"stat error: {e}"

    print(f"[UP ] {label} ({size_bytes/1024/1024:.1f} MB)")

    # mime mapping minimal
    suffix = path.suffix.lower()
    mime = {
        ".pdf": "application/pdf",
        ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        ".doc": "application/msword",
        ".txt": "text/plain",
        ".md": "text/markdown",
        ".csv": "text/csv",
    }.get(suffix, "application/octet-stream")

    try:
        with path.open("rb") as fh:
            files = {"file": (path.name, fh, mime)}
            data = {
                "titulo": titulo,
                "descripcion": f"Carga masiva legal — rama={rama}",
                "categoria": rama,
                "tags": rama,
                "agentes": ",".join(agentes),
            }
            resp = await client.post(
                f"{API_BASE}/api/salud/rag/documentos/upload",
                files=files, data=data, timeout=TIMEOUT,
            )
    except (httpx.RequestError, httpx.HTTPError) as e:
        return False, f"HTTP error: {e}"
    except Exception as e:
        return False, f"unexpected: {e}"

    if resp.status_code >= 400:
        return False, f"HTTP {resp.status_code}: {resp.text[:300]}"

    try:
        j = resp.json()
    except Exception:
        return False, f"invalid JSON response: {resp.text[:300]}"

    doc = j.get("documento", {})
    chunks = doc.get("total_chunks", 0)
    chars = doc.get("total_caracteres", 0)
    print(f"[OK ] {path.name}: chunks={chunks}, chars={chars}")

    # Mover a done_dir si se pidio
    if done_dir is not None:
        try:
            done_dir.mkdir(parents=True, exist_ok=True)
            target = done_dir / path.name
            # Evitar colision: append counter si existe
            i = 1
            while target.exists():
                target = done_dir / f"{path.stem}.{i}{path.suffix}"
                i += 1
            path.rename(target)
        except Exception as e:
            print(f"[WARN] No se pudo mover {path.name} a {done_dir}: {e}")

    return True, "ok"


async def main_async(args):
    base = Path(args.dir)
    if not base.exists():
        print(f"ERROR: directorio no existe: {base}", file=sys.stderr)
        sys.exit(2)

    exts = {f".{e.strip().lower().lstrip('.')}" for e in args.ext.split(",") if e.strip()}
    files = collect_files(base, exts, args.recursive)
    if not files:
        print("Sin archivos elegibles.")
        return

    print(f"== {len(files)} archivos detectados ==")

    force_agentes = None
    if args.agentes:
        force_agentes = [a.strip() for a in args.agentes.split(",") if a.strip()]

    done_dir = Path(args.done_dir) if args.done_dir else None
    sem = asyncio.Semaphore(max(1, args.concurrency))

    async with httpx.AsyncClient(timeout=TIMEOUT) as client:
        async def bound(p: Path):
            async with sem:
                return await upload_one(
                    client, p,
                    force_rama=args.rama,
                    force_agentes=force_agentes,
                    done_dir=done_dir,
                    dry_run=args.dry_run,
                )

        results = await asyncio.gather(*(bound(p) for p in files), return_exceptions=False)

    ok = sum(1 for r in results if r[0])
    errors = [(p.name, r[1]) for p, r in zip(files, results) if not r[0]]
    print(f"\n== Total: {len(files)}  OK: {ok}  ERR: {len(errors)} ==")
    for name, reason in errors[:20]:
        print(f"  - {name}: {reason}")
    if len(errors) > 20:
        print(f"  ... y {len(errors)-20} mas")
    sys.exit(0 if not errors else 1)


def main():
    ap = argparse.ArgumentParser(description="Carga masiva de libros legales a la KB universal.")
    ap.add_argument("--dir", required=True, help="Directorio con archivos a subir")
    ap.add_argument("--rama", default=None, help="Forzar rama para todo el batch (sino: autodetect)")
    ap.add_argument("--agentes", default=None, help="Override agentes coma-separados (sino: deriva de rama)")
    ap.add_argument("--concurrency", type=int, default=2, help="Uploads en paralelo (default 2)")
    ap.add_argument("--recursive", action="store_true", help="Recorrer subdirectorios")
    ap.add_argument("--done-dir", default=None, help="Mover archivos exitosos aqui (opcional)")
    ap.add_argument("--dry-run", action="store_true", help="Solo lista, no sube")
    ap.add_argument("--ext", default="pdf,docx,doc,txt,md", help="Extensiones (default: pdf,docx,doc,txt,md)")
    args = ap.parse_args()
    asyncio.run(main_async(args))


if __name__ == "__main__":
    main()
