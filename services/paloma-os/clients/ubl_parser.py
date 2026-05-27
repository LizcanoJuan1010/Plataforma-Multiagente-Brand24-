"""
PalomaOS — Parser de facturas electrónicas DIAN (UBL 2.1).

Extrae datos estructurados de archivos XML que cumplen el Anexo Técnico
de Factura Electrónica DIAN (UBL 2.1 + extensiones DIAN: SoftwareSecurityCode,
AuthorizationProvider, CUFE/CUDE).

Funcionalidad:
  - `parse_ubl_invoice(xml_bytes)`  → dict con campos canónicos
  - `validate_ubl_basic(xml_bytes)` → lista de problemas estructurales
                                     (campos obligatorios ausentes)
  - `extract_cufe(xml_bytes)`       → CUFE/CUDE para cross-check con
                                     `clients.dian_client.consult_cufe`

Tipos de documento soportados (root element):
  - Invoice              (factura de venta)
  - CreditNote           (nota crédito)
  - DebitNote            (nota débito)
  - AttachedDocument     (envoltorio DIAN — desempaqueta y reparsea)

Seguridad: usa `defusedxml.ElementTree` para protección contra XXE,
XML bombs y entity expansion. Si `defusedxml` no está instalado, recae
en `xml.etree.ElementTree` y emite warning.
"""
from __future__ import annotations

import base64
import logging
import re
from datetime import datetime
from typing import Any

try:
    from defusedxml import ElementTree as ET  # type: ignore
    _SAFE_XML = True
except ImportError:  # fallback inseguro pero funcional
    from xml.etree import ElementTree as ET  # type: ignore
    _SAFE_XML = False

logger = logging.getLogger("paloma.ubl_parser")

if not _SAFE_XML:
    logger.warning(
        "[UBL] defusedxml no instalado — parseando con xml.etree (vulnerable "
        "a XXE). Instala defusedxml>=0.7.1 en producción."
    )


# Namespaces UBL 2.1 + extensiones DIAN
_NS = {
    "cac": "urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2",
    "cbc": "urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2",
    "ext": "urn:oasis:names:specification:ubl:schema:xsd:CommonExtensionComponents-2",
    "sts": "dian:gov:co:facturaelectronica:Structures-2-1",
    "ds":  "http://www.w3.org/2000/09/xmldsig#",
    "xades": "http://uri.etsi.org/01903/v1.3.2#",
}

_ROOT_LOCAL = {
    "Invoice", "CreditNote", "DebitNote", "AttachedDocument",
}


def _local(tag: str) -> str:
    return tag.split("}", 1)[1] if "}" in tag else tag


def _text(el) -> str | None:
    return el.text.strip() if el is not None and el.text else None


def _safe_float(s: str | None) -> float | None:
    if not s:
        return None
    try:
        return float(s.replace(",", ""))
    except ValueError:
        return None


def _parse_root(xml_bytes: bytes):
    """Parsea el XML y devuelve el elemento raíz, desempaquetando
    AttachedDocument si es necesario."""
    if isinstance(xml_bytes, str):
        xml_bytes = xml_bytes.encode("utf-8")
    try:
        root = ET.fromstring(xml_bytes)
    except Exception as e:
        raise ValueError(f"XML mal formado: {e}") from e

    local = _local(root.tag)
    if local not in _ROOT_LOCAL:
        raise ValueError(f"Root no es UBL DIAN reconocido: {local}")

    if local == "AttachedDocument":
        # El documento real va embebido en cac:Attachment/cac:ExternalReference/cbc:Description
        # como CDATA con el XML factura escapado o en base64.
        desc = root.find(".//cac:Attachment/cac:ExternalReference/cbc:Description", _NS)
        if desc is not None and desc.text:
            payload = desc.text.strip()
            try:
                # Caso 1: el XML embebido viene escapado como CDATA-text.
                inner = ET.fromstring(payload.encode("utf-8"))
                if _local(inner.tag) in _ROOT_LOCAL:
                    return inner
            except Exception:
                pass
            try:
                # Caso 2: base64
                decoded = base64.b64decode(payload, validate=True)
                inner = ET.fromstring(decoded)
                if _local(inner.tag) in _ROOT_LOCAL:
                    return inner
            except Exception:
                pass

    return root


def extract_cufe(xml_bytes: bytes) -> str | None:
    """Devuelve el CUFE/CUDE del documento (UUID en cbc:UUID)."""
    try:
        root = _parse_root(xml_bytes)
    except ValueError:
        return None
    uuid_el = root.find("cbc:UUID", _NS)
    return _text(uuid_el)


def parse_ubl_invoice(xml_bytes: bytes) -> dict[str, Any]:
    """
    Parsea una factura electrónica UBL 2.1 DIAN.

    Returns:
        {
          "doc_type": "Invoice" | "CreditNote" | "DebitNote",
          "cufe": str,                 # cbc:UUID (CUFE o CUDE)
          "id": str,                   # número de factura
          "issue_date": "YYYY-MM-DD",
          "issue_time": str | None,
          "currency": "COP",
          "issuer": {
            "nit": str,                # documento del emisor
            "name": str,
            "tax_scheme": str,
            "city": str | None,
            "country": "CO",
          },
          "customer": {
            "nit": str | None,
            "name": str,
            "city": str | None,
          },
          "totals": {
            "subtotal": float,
            "tax": float,
            "total": float,
          },
          "tax_breakdown": [
            {"name": "IVA"|"INC"|"ICA"|..., "rate_pct": float, "amount": float}
          ],
          "lines": [
            {"id": str, "description": str, "quantity": float,
             "unit_price": float, "line_total": float}
          ],
          "payment_means": str | None,  # "Contado" / "Crédito" / código
          "due_date": "YYYY-MM-DD" | None,
        }
    """
    root = _parse_root(xml_bytes)
    doc_type = _local(root.tag)

    out: dict[str, Any] = {
        "doc_type": doc_type,
        "cufe": _text(root.find("cbc:UUID", _NS)),
        "id": _text(root.find("cbc:ID", _NS)),
        "issue_date": _text(root.find("cbc:IssueDate", _NS)),
        "issue_time": _text(root.find("cbc:IssueTime", _NS)),
        "currency": _text(root.find("cbc:DocumentCurrencyCode", _NS)) or "COP",
    }

    out["issuer"] = _parse_party(
        root.find("cac:AccountingSupplierParty/cac:Party", _NS)
    )
    out["customer"] = _parse_party(
        root.find("cac:AccountingCustomerParty/cac:Party", _NS)
    )

    out["totals"] = _parse_totals(root)
    out["tax_breakdown"] = _parse_tax_breakdown(root)
    out["lines"] = _parse_lines(root, doc_type)

    pm = root.find("cac:PaymentMeans/cbc:PaymentMeansCode", _NS)
    out["payment_means"] = _text(pm)
    due = root.find("cac:PaymentMeans/cbc:PaymentDueDate", _NS)
    out["due_date"] = _text(due)

    return out


def _parse_party(party_el) -> dict[str, Any]:
    if party_el is None:
        return {}
    out: dict[str, Any] = {}

    id_el = party_el.find(
        "cac:PartyIdentification/cbc:ID", _NS
    ) or party_el.find(
        "cac:PartyTaxScheme/cbc:CompanyID", _NS
    )
    out["nit"] = _text(id_el)

    name_el = party_el.find("cac:PartyName/cbc:Name", _NS)
    if name_el is None:
        name_el = party_el.find(
            "cac:PartyTaxScheme/cbc:RegistrationName", _NS
        )
    out["name"] = _text(name_el)

    scheme_el = party_el.find(
        "cac:PartyTaxScheme/cac:TaxScheme/cbc:Name", _NS
    )
    out["tax_scheme"] = _text(scheme_el)

    city_el = party_el.find(
        "cac:PhysicalLocation/cac:Address/cbc:CityName", _NS
    ) or party_el.find(
        "cac:PartyTaxScheme/cac:RegistrationAddress/cbc:CityName", _NS
    )
    out["city"] = _text(city_el)

    country_el = party_el.find(
        "cac:PhysicalLocation/cac:Address/cac:Country/cbc:IdentificationCode",
        _NS,
    ) or party_el.find(
        "cac:PartyTaxScheme/cac:RegistrationAddress/cac:Country/cbc:IdentificationCode",
        _NS,
    )
    out["country"] = _text(country_el)

    return out


def _parse_totals(root) -> dict[str, float | None]:
    mon = root.find("cac:LegalMonetaryTotal", _NS)
    if mon is None:
        return {"subtotal": None, "tax": None, "total": None}
    return {
        "subtotal": _safe_float(_text(mon.find("cbc:LineExtensionAmount", _NS))),
        "tax": _safe_float(_text(mon.find("cbc:TaxExclusiveAmount", _NS))),
        "total": _safe_float(_text(mon.find("cbc:PayableAmount", _NS))),
    }


def _parse_tax_breakdown(root) -> list[dict[str, Any]]:
    out = []
    for ts in root.findall("cac:TaxTotal/cac:TaxSubtotal", _NS):
        name = _text(ts.find("cac:TaxCategory/cac:TaxScheme/cbc:Name", _NS))
        rate = _safe_float(_text(ts.find("cac:TaxCategory/cbc:Percent", _NS)))
        amount = _safe_float(_text(ts.find("cbc:TaxAmount", _NS)))
        out.append({"name": name, "rate_pct": rate, "amount": amount})
    return out


def _parse_lines(root, doc_type: str) -> list[dict[str, Any]]:
    line_tag = {
        "Invoice": "cac:InvoiceLine",
        "CreditNote": "cac:CreditNoteLine",
        "DebitNote": "cac:DebitNoteLine",
    }.get(doc_type, "cac:InvoiceLine")
    qty_tag = {
        "Invoice": "cbc:InvoicedQuantity",
        "CreditNote": "cbc:CreditedQuantity",
        "DebitNote": "cbc:DebitedQuantity",
    }.get(doc_type, "cbc:InvoicedQuantity")

    lines: list[dict[str, Any]] = []
    for line in root.findall(line_tag, _NS):
        lines.append({
            "id": _text(line.find("cbc:ID", _NS)),
            "description": _text(
                line.find("cac:Item/cbc:Description", _NS)
            ),
            "quantity": _safe_float(_text(line.find(qty_tag, _NS))),
            "unit_price": _safe_float(
                _text(line.find("cac:Price/cbc:PriceAmount", _NS))
            ),
            "line_total": _safe_float(
                _text(line.find("cbc:LineExtensionAmount", _NS))
            ),
        })
    return lines


# ─────────────────────────────────────────────────────────────────────────────
# Validación básica (sin Schematron — esto es chequeo estructural)
# ─────────────────────────────────────────────────────────────────────────────

# Campos canónicos obligatorios según Anexo Técnico DIAN 1.9
_REQUIRED_FIELDS = [
    ("cufe", "UUID/CUFE ausente"),
    ("id", "Número de factura (cbc:ID) ausente"),
    ("issue_date", "Fecha de emisión ausente"),
    ("issuer.nit", "NIT emisor ausente"),
    ("customer.name", "Nombre adquiriente ausente"),
    ("totals.total", "Total a pagar ausente"),
]


def _get_path(d: dict, dotted: str):
    cur: Any = d
    for k in dotted.split("."):
        if not isinstance(cur, dict):
            return None
        cur = cur.get(k)
    return cur


def validate_ubl_basic(xml_bytes: bytes) -> dict[str, Any]:
    """
    Validación estructural mínima de una factura UBL DIAN.

    NO sustituye la validación Schematron oficial del DIAN; reporta
    campos obligatorios ausentes y formato CUFE.

    Returns:
        {
          "ok": bool,                # True si no hay errores
          "violations": [str],
          "warnings": [str],
          "doc_type": str | None,
        }
    """
    out: dict[str, Any] = {"ok": True, "violations": [], "warnings": [], "doc_type": None}
    try:
        parsed = parse_ubl_invoice(xml_bytes)
    except ValueError as e:
        out["ok"] = False
        out["violations"].append(f"estructura_invalida: {e}")
        return out

    out["doc_type"] = parsed.get("doc_type")

    for path, msg in _REQUIRED_FIELDS:
        if not _get_path(parsed, path):
            out["violations"].append(msg)

    cufe = parsed.get("cufe") or ""
    if cufe and not re.match(r"^[A-Fa-f0-9]{96}$", cufe):
        out["violations"].append(
            f"CUFE/CUDE no cumple formato 96-hex: len={len(cufe)}"
        )

    issue_date = parsed.get("issue_date")
    if issue_date:
        try:
            datetime.strptime(issue_date, "%Y-%m-%d")
        except ValueError:
            out["violations"].append(f"issue_date formato inválido: {issue_date}")

    if not parsed.get("lines"):
        out["warnings"].append("Documento sin líneas (cac:InvoiceLine vacío)")

    if parsed.get("currency") and parsed["currency"] != "COP":
        out["warnings"].append(
            f"Moneda {parsed['currency']} (no COP) — DIAN usa COP por defecto"
        )

    out["ok"] = not out["violations"]
    return out


__all__ = [
    "parse_ubl_invoice",
    "validate_ubl_basic",
    "extract_cufe",
]
