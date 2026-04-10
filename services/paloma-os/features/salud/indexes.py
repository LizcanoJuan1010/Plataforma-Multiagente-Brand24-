"""
Salud 360 - Creacion de indices de MongoDB para el modulo de salud.
Todos los indices son idempotentes (create_index no falla si ya existe).
"""
from pymongo import ASCENDING, DESCENDING

from .alergias.indexes import ensure_allergy_indexes
from .rag.indexes import ensure_rag_indexes
from .examenes.indexes import ensure_exam_indexes
from .wearables.indexes import ensure_wearable_indexes


async def ensure_salud_indexes(db) -> None:
    """Crea todos los indices necesarios para las colecciones del modulo de salud."""
    if db is None:
        return

    # ---- salud_pacientes ----
    col = db["salud_pacientes"]
    await col.create_index(
        [("tipo_documento", ASCENDING), ("numero_documento", ASCENDING)],
        unique=True,
        name="paciente_doc_unique",
    )
    await col.create_index(
        [("estado", ASCENDING), ("creado_en", DESCENDING)],
        name="paciente_estado_creado",
    )
    await col.create_index(
        [("eliminado", ASCENDING), ("creado_en", DESCENDING)],
        name="paciente_eliminado_creado",
    )
    await col.create_index(
        [("numero_documento", ASCENDING)],
        name="paciente_numero_doc",
    )
    # Text index for search by name
    try:
        await col.create_index(
            [
                ("primer_nombre", "text"),
                ("segundo_nombre", "text"),
                ("primer_apellido", "text"),
                ("segundo_apellido", "text"),
                ("numero_documento", "text"),
            ],
            name="paciente_text_search",
            default_language="spanish",
        )
    except Exception:
        pass  # Text index may already exist

    # ---- salud_contactos ----
    col = db["salud_contactos"]
    await col.create_index(
        [("paciente_id", ASCENDING), ("eliminado", ASCENDING)],
        name="contacto_paciente",
    )
    await col.create_index(
        [("paciente_id", ASCENDING), ("es_acudiente_legal", ASCENDING)],
        name="contacto_acudiente",
    )

    # ---- salud_aseguramientos ----
    col = db["salud_aseguramientos"]
    await col.create_index(
        [("paciente_id", ASCENDING), ("vigente", ASCENDING)],
        name="aseg_paciente_vigente",
    )
    await col.create_index(
        [("paciente_id", ASCENDING), ("creado_en", DESCENDING)],
        name="aseg_paciente_creado",
    )

    # ---- salud_alergias ----
    col = db["salud_alergias"]
    await col.create_index(
        [("paciente_id", ASCENDING), ("eliminado", ASCENDING)],
        name="alergia_paciente",
    )
    await col.create_index(
        [("paciente_id", ASCENDING), ("severidad", ASCENDING)],
        name="alergia_severidad",
    )

    # ---- salud_condiciones ----
    col = db["salud_condiciones"]
    await col.create_index(
        [("paciente_id", ASCENDING), ("estado", ASCENDING)],
        name="condicion_paciente_estado",
    )
    await col.create_index(
        [("paciente_id", ASCENDING), ("eliminado", ASCENDING)],
        name="condicion_paciente",
    )

    # ---- salud_medicamentos ----
    col = db["salud_medicamentos"]
    await col.create_index(
        [("paciente_id", ASCENDING), ("estado", ASCENDING)],
        name="med_paciente_estado",
    )
    await col.create_index(
        [("paciente_id", ASCENDING), ("eliminado", ASCENDING)],
        name="med_paciente",
    )

    # ---- salud_antecedentes ----
    col = db["salud_antecedentes"]
    await col.create_index(
        [("paciente_id", ASCENDING), ("tipo", ASCENDING)],
        name="antec_paciente_tipo",
    )

    # ---- salud_consentimientos ----
    col = db["salud_consentimientos"]
    await col.create_index(
        [("paciente_id", ASCENDING), ("tipo_consentimiento", ASCENDING)],
        name="consent_paciente_tipo",
    )
    await col.create_index(
        [("paciente_id", ASCENDING), ("revocado", ASCENDING)],
        name="consent_paciente_revocado",
    )

    # ---- salud_adjuntos ----
    col = db["salud_adjuntos"]
    await col.create_index(
        [("paciente_id", ASCENDING), ("tipo_adjunto", ASCENDING)],
        name="adjunto_paciente_tipo",
    )
    await col.create_index(
        [("paciente_id", ASCENDING), ("eliminado", ASCENDING)],
        name="adjunto_paciente",
    )

    # ---- salud_auditoria ----
    col = db["salud_auditoria"]
    await col.create_index(
        [("paciente_id", ASCENDING), ("fecha", DESCENDING)],
        name="audit_paciente_fecha",
    )
    await col.create_index(
        [("paciente_id", ASCENDING), ("entidad", ASCENDING), ("fecha", DESCENDING)],
        name="audit_paciente_entidad",
    )

    print("[MongoDB] Indices del modulo Salud verificados (9 colecciones)")

    # ---- Subsistema de alergias ----
    await ensure_allergy_indexes(db)

    # ---- Subsistema RAG ----
    await ensure_rag_indexes(db)

    # ---- Subsistema Examenes ----
    await ensure_exam_indexes(db)

    # ---- Subsistema Wearables (Apple Watch + Whoop via Terra) ----
    await ensure_wearable_indexes(db)
