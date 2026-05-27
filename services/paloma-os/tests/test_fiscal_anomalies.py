"""
Tests para el motor de detección de anomalías fiscales.

Cada test cubre UNA heurística:
  1. FRACCIONAMIENTO_OBJETO
  2. FRACCIONAMIENTO_VALOR
  3. VALOR_JUSTO_BAJO_UMBRAL
  4. BENFORD_ANOMALO
  5. CONTRATISTA_PULPO
  6. CONTRATISTA_RECURRENTE
  7. ENTIDAD_DIRECTA_EXCESIVA
  8. VALOR_ATIPICO
  9. DURACION_ANOMALA
 10. PROVEEDOR_FANTASMA
 11. CLUSTER_VALORES
 12. CONCENTRACION_PROVEEDORES
 13. CONTRATO_ESPEJO

Plus: validación de fechas + parser UBL + validador NIT.

Sin Mongo, sin LLM, sin red.
"""
from __future__ import annotations

import sys
from pathlib import Path
from unittest.mock import MagicMock

import pytest

PROJECT_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(PROJECT_ROOT))

# Stub módulos pesados antes de importar el código fiscal
sys.modules.setdefault("features", MagicMock())
sys.modules.setdefault("features.activity_log", MagicMock(
    create_activity=lambda **kw: {"id": "test"},
    complete_activity=lambda *a, **kw: None,
))
sys.modules.setdefault("core.orchestrator_telemetry", MagicMock(emit_event=lambda x: None))


from workers.fiscal_monitor import (
    _detect_anomalies,
    _filter_invalid_dates,
    _is_valid_signing_date,
    _parse_duration_days,
    _benford_deviation,
    _jaccard,
    _text_tokens,
)
from core import fiscal_rules as fr


@pytest.fixture
def low_threshold(monkeypatch):
    """Baja el flag_threshold a 0.1 y critical a 100 para que cada heurística
    aislada dispare un flag y podamos asertir su presencia."""
    real = fr.get_rules()
    custom = dict(real)
    custom["severity"] = {"flag_threshold": 0.1, "critical_threshold": 1000.0}

    def _patched():
        return custom

    monkeypatch.setattr(fr, "get_rules", _patched)
    import workers.fiscal_monitor as fm
    monkeypatch.setattr(fm, "get_rules", _patched)
    yield


SMMLV = 1_423_500
DIRECTA_LIMIT = 88 * SMMLV  # ≈ $125.3M
ABREVIADA_LIMIT = 280 * SMMLV  # ≈ $398.6M


def _contract(**kw):
    """Crea contrato dummy con defaults razonables."""
    base = {
        "id": kw.get("id", "T-" + str(id(kw))[-6:]),
        "nombre_entidad": "MINISTERIO DE PRUEBAS",
        "documento_proveedor": "900000001",
        "proveedor_adjudicado": "EMPRESA DE PRUEBAS SAS",
        "valor_del_contrato": 50_000_000,
        "modalidad_de_contratacion": "Contratacion directa",
        "tipo_de_contrato": "Prestacion de servicios",
        "objeto_del_contrato": "Servicios profesionales especializados de apoyo",
        "fecha_de_firma": "2026-05-01",
        "duraci_n_del_contrato": "9 Mes(es)",
        "_raw_source": "secop2",
        "proceso_de_compra": "PROC-" + str(id(kw))[-4:],
    }
    base.update(kw)
    return base


# ─────────────────────────────────────────────────────────────────────────────
# Helpers internos
# ─────────────────────────────────────────────────────────────────────────────

def test_text_tokens_excluye_stopwords():
    toks = _text_tokens("Servicios profesionales para apoyo al ministerio de salud")
    # `para` y `apoyo` deberían estar; `de` `al` no
    assert "salud" in toks
    assert "de" not in toks
    assert "al" not in toks


def test_jaccard_basics():
    assert _jaccard({"a", "b", "c"}, {"a", "b", "c"}) == 1.0
    assert _jaccard({"a", "b"}, {"c", "d"}) == 0.0
    assert _jaccard({"a", "b"}, {"a", "c"}) == 1 / 3


def test_parse_duration_days_meses():
    assert _parse_duration_days("9 Mes(es)") == 270
    assert _parse_duration_days("42 Dia(s)") == 42
    assert _parse_duration_days("1 Año(s)") == 365
    assert _parse_duration_days(None) is None
    assert _parse_duration_days("texto raro") is None


def test_benford_baja_para_distribucion_uniforme():
    # 30 contratos con valores que NO siguen Benford (todos empiezan con 5)
    values = [5_000_000 + i * 1000 for i in range(30)]
    chi2 = _benford_deviation(values)
    assert chi2 > 0.1, "Benford debería detectar desviación cuando todos empiezan con 5"


def test_benford_pasa_para_distribucion_natural():
    # Valores que siguen aprox Benford (1 con frecuencia 30%, 2 con 17%, etc.)
    values = (
        [1_000_000] * 30 + [2_000_000] * 17 + [3_000_000] * 12 +
        [4_000_000] * 10 + [5_000_000] * 8 + [6_000_000] * 7 +
        [7_000_000] * 6 + [8_000_000] * 5 + [9_000_000] * 5
    )
    chi2 = _benford_deviation(values)
    assert chi2 < 0.1, f"Benford uniforme debería ser bajo, got {chi2}"


# ─────────────────────────────────────────────────────────────────────────────
# Validación de fechas
# ─────────────────────────────────────────────────────────────────────────────

def test_fecha_futura_se_rechaza():
    # Fecha 200 días en el futuro → debe rechazarse
    from datetime import datetime, timezone, timedelta
    future = (datetime.now(timezone.utc) + timedelta(days=200)).strftime("%Y-%m-%d")
    assert not _is_valid_signing_date(future, max_future_days=30, reject_pre_year=2010)


def test_fecha_pasada_antigua_se_rechaza():
    assert not _is_valid_signing_date("2005-01-01", max_future_days=30, reject_pre_year=2010)


def test_fecha_valida_pasa():
    assert _is_valid_signing_date("2026-05-01", max_future_days=30, reject_pre_year=2010)


def test_fecha_vacia_no_falla():
    # Si la fecha viene vacía, el contrato pasa (no fallar por ausencia)
    assert _is_valid_signing_date("", max_future_days=30, reject_pre_year=2010)
    assert _is_valid_signing_date(None, max_future_days=30, reject_pre_year=2010)


def test_filter_invalid_dates_cuenta_descartes():
    from datetime import datetime, timezone, timedelta
    future = (datetime.now(timezone.utc) + timedelta(days=200)).strftime("%Y-%m-%d")
    contracts = [
        _contract(id="ok-1", fecha_de_firma="2026-05-01"),
        _contract(id="bad-1", fecha_de_firma=future),
        _contract(id="bad-2", fecha_de_firma="2005-01-01"),
    ]
    clean, dropped = _filter_invalid_dates(contracts)
    assert len(clean) == 1
    assert dropped == 2
    assert clean[0]["id"] == "ok-1"


# ─────────────────────────────────────────────────────────────────────────────
# Heurísticas
# ─────────────────────────────────────────────────────────────────────────────

def _flags(contract: dict, all_recent: list[dict]) -> list[str]:
    """Helper: corre _detect_anomalies y devuelve los flags del contrato."""
    flagged = _detect_anomalies([contract], all_recent)
    if not flagged:
        return []
    return flagged[0].get("anomaly_flags", [])


def test_r5_contratista_pulpo(low_threshold):
    """Mismo NIT en >=4 entidades distintas → flag."""
    nit = "900111222"
    contracts = [
        _contract(id=f"c-{i}", nombre_entidad=f"ENTIDAD-{i}",
                  documento_proveedor=nit)
        for i in range(5)
    ]
    flags = _flags(contracts[0], contracts)
    assert any("CONTRATISTA_PULPO" in f for f in flags), f"flags={flags}"


def test_r6_contratista_recurrente(low_threshold):
    """Mismo (NIT, entidad) con ≥3 contratos → flag."""
    nit = "900222333"
    ent = "MIN DE EJEMPLO"
    contracts = [
        _contract(id=f"r-{i}", nombre_entidad=ent, documento_proveedor=nit)
        for i in range(4)
    ]
    flags = _flags(contracts[0], contracts)
    assert any("CONTRATISTA_RECURRENTE" in f for f in flags), f"flags={flags}"


def test_r7_entidad_directa_excesiva(low_threshold):
    """Entidad con >50% contratación directa en ≥4 contratos → flag."""
    ent = "MIN DIRECTA"
    contracts = (
        [_contract(id=f"d-{i}", nombre_entidad=ent,
                   modalidad_de_contratacion="Contratacion directa",
                   documento_proveedor=f"9{i:08d}") for i in range(4)]
    )
    flags = _flags(contracts[0], contracts)
    assert any("ENTIDAD_DIRECTA_EXCESIVA" in f for f in flags), f"flags={flags}"


def test_r3_valor_justo_bajo_umbral(low_threshold):
    """Valor entre 85-100% del límite de directa (~$125.3M) → flag."""
    target_value = int(DIRECTA_LIMIT * 0.92)
    c = _contract(id="vj", valor_del_contrato=target_value)
    flags = _flags(c, [c])
    assert any("VALOR_JUSTO_BAJO_UMBRAL" in f for f in flags), f"flags={flags}"


def test_r10_proveedor_fantasma(low_threshold):
    """Contrato alto valor con campos de proveedor vacíos → flag."""
    c = _contract(
        id="fant",
        valor_del_contrato=200_000_000,
        documento_proveedor="No Definido",
        proveedor_adjudicado="No Definido",
        _raw_source="secop2",
    )
    flags = _flags(c, [c])
    assert any("PROVEEDOR_FANTASMA" in f for f in flags), f"flags={flags}"


def test_r9_duracion_anomala_alta_velocidad(low_threshold):
    """$200M en 7 días → flag DURACION_ANOMALA."""
    c = _contract(
        id="dur",
        valor_del_contrato=200_000_000,
        duraci_n_del_contrato="7 Dia(s)",
    )
    flags = _flags(c, [c])
    assert any("DURACION_ANOMALA" in f for f in flags), f"flags={flags}"


def test_r11_cluster_valores(low_threshold):
    """3 contratos en la misma entidad con valor casi idéntico → flag."""
    ent = "MIN CLUSTER"
    v = 50_000_000
    contracts = [
        _contract(id=f"k-{i}", nombre_entidad=ent,
                  valor_del_contrato=v + i * 10_000,
                  documento_proveedor=f"9{i:08d}")
        for i in range(3)
    ]
    flags = _flags(contracts[0], contracts)
    assert any("CLUSTER_VALORES" in f for f in flags), f"flags={flags}"


def test_r12_concentracion_proveedores(low_threshold):
    """≥5 contratos en entidad concentrados en ≤2 proveedores → flag."""
    ent = "MIN CONCENTRADA"
    # 5 contratos repartidos entre 2 NITs
    contracts = (
        [_contract(id=f"a-{i}", nombre_entidad=ent,
                   documento_proveedor="900AAAAA") for i in range(3)]
        + [_contract(id=f"b-{i}", nombre_entidad=ent,
                     documento_proveedor="900BBBBB") for i in range(2)]
    )
    flags = _flags(contracts[0], contracts)
    assert any("CONCENTRACION_PROVEEDORES" in f for f in flags), f"flags={flags}"


def test_r1_fraccionamiento_objeto(low_threshold):
    """Mismo objeto (Jaccard>0.55), misma entidad, modalidad directa → flag."""
    ent = "MIN FRAC"
    obj = "construccion arreglo reparacion vias rurales municipio"
    contracts = [
        _contract(id="f-1", nombre_entidad=ent,
                  modalidad_de_contratacion="Contratacion directa",
                  documento_proveedor="900111111",
                  objeto_del_contrato=obj),
        _contract(id="f-2", nombre_entidad=ent,
                  modalidad_de_contratacion="Contratacion directa",
                  documento_proveedor="900222222",
                  objeto_del_contrato="construccion arreglo reparacion vias rurales"),
    ]
    flags = _flags(contracts[0], contracts)
    # Pueden disparar FRACCIONAMIENTO_OBJETO o CONTRATO_ESPEJO (similar criteria)
    assert any("FRACCIONAMIENTO_OBJETO" in f or "CONTRATO_ESPEJO" in f for f in flags), f"flags={flags}"


def test_contrato_limpio_no_genera_flags_fuertes():
    """Un solo contrato razonable no debe acumular suficiente score para flag."""
    c = _contract(id="clean", valor_del_contrato=20_000_000,
                  modalidad_de_contratacion="Licitacion publica",
                  documento_proveedor="900555444",
                  proveedor_adjudicado="EMPRESA LEGAL SAS",
                  duraci_n_del_contrato="6 Mes(es)")
    flagged = _detect_anomalies([c], [c])
    assert flagged == [], f"un contrato aislado limpio se marcó: {flagged}"


# ─────────────────────────────────────────────────────────────────────────────
# NIT validator
# ─────────────────────────────────────────────────────────────────────────────

def test_validate_nit_dian():
    from clients.dian_client import validate_nit, compute_nit_dv
    # NIT DIAN público: 800.197.268-4
    assert compute_nit_dv("800197268") == 4
    assert validate_nit("800197268-4")["valid"] is True
    assert validate_nit("800197268-9")["valid"] is False
    assert validate_nit("abc")["ok"] is False
    # Ecopetrol: 899.999.068-1
    assert compute_nit_dv("899999068") == 1


# ─────────────────────────────────────────────────────────────────────────────
# UBL parser
# ─────────────────────────────────────────────────────────────────────────────

_UBL_SAMPLE = b"""<?xml version="1.0" encoding="UTF-8"?>
<Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2"
         xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2"
         xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2">
  <cbc:ID>FE-1234</cbc:ID>
  <cbc:UUID>""" + b"a" * 96 + b"""</cbc:UUID>
  <cbc:IssueDate>2026-05-01</cbc:IssueDate>
  <cbc:DocumentCurrencyCode>COP</cbc:DocumentCurrencyCode>
  <cac:AccountingSupplierParty><cac:Party>
    <cac:PartyTaxScheme>
      <cbc:RegistrationName>EMPRESA SAS</cbc:RegistrationName>
      <cbc:CompanyID>900123456</cbc:CompanyID>
      <cac:TaxScheme><cbc:Name>IVA</cbc:Name></cac:TaxScheme>
    </cac:PartyTaxScheme>
  </cac:Party></cac:AccountingSupplierParty>
  <cac:AccountingCustomerParty><cac:Party>
    <cac:PartyTaxScheme>
      <cbc:RegistrationName>CLIENTE SAS</cbc:RegistrationName>
      <cbc:CompanyID>800987654</cbc:CompanyID>
    </cac:PartyTaxScheme>
  </cac:Party></cac:AccountingCustomerParty>
  <cac:LegalMonetaryTotal>
    <cbc:LineExtensionAmount>1000000</cbc:LineExtensionAmount>
    <cbc:TaxExclusiveAmount>1000000</cbc:TaxExclusiveAmount>
    <cbc:PayableAmount>1190000</cbc:PayableAmount>
  </cac:LegalMonetaryTotal>
  <cac:InvoiceLine>
    <cbc:ID>1</cbc:ID>
    <cbc:InvoicedQuantity>5</cbc:InvoicedQuantity>
    <cbc:LineExtensionAmount>1000000</cbc:LineExtensionAmount>
    <cac:Item><cbc:Description>Consultoria</cbc:Description></cac:Item>
    <cac:Price><cbc:PriceAmount>200000</cbc:PriceAmount></cac:Price>
  </cac:InvoiceLine>
</Invoice>"""


def test_parse_ubl_invoice_basic():
    from clients.ubl_parser import parse_ubl_invoice
    parsed = parse_ubl_invoice(_UBL_SAMPLE)
    assert parsed["doc_type"] == "Invoice"
    assert parsed["id"] == "FE-1234"
    assert parsed["issuer"]["nit"] == "900123456"
    assert parsed["customer"]["nit"] == "800987654"
    assert parsed["totals"]["total"] == 1_190_000.0
    assert len(parsed["lines"]) == 1


def test_validate_ubl_basic_ok():
    from clients.ubl_parser import validate_ubl_basic
    v = validate_ubl_basic(_UBL_SAMPLE)
    assert v["ok"] is True
    assert v["violations"] == []


def test_validate_ubl_basic_detect_missing_cufe():
    # Quitar UUID → debe reportar violación
    broken = _UBL_SAMPLE.replace(b"<cbc:UUID>" + b"a" * 96 + b"</cbc:UUID>", b"")
    from clients.ubl_parser import validate_ubl_basic
    v = validate_ubl_basic(broken)
    assert v["ok"] is False
    assert any("UUID" in x for x in v["violations"])


# ─────────────────────────────────────────────────────────────────────────────
# Config loader (hot-reload)
# ─────────────────────────────────────────────────────────────────────────────

def test_fiscal_rules_loader_devuelve_defaults():
    from core.fiscal_rules import get_rules, get_severity_thresholds
    r = get_rules()
    assert r["smmlv"]["value_cop"] > 0
    assert len(r["rule_weights"]) == 13
    flag, crit = get_severity_thresholds()
    assert flag < crit


if __name__ == "__main__":
    sys.exit(pytest.main([__file__, "-v"]))
