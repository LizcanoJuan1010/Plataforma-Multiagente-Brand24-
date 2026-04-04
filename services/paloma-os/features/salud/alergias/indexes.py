"""
Alergias - Creacion de indices de MongoDB para el subsistema de alergias.
Todos los indices son idempotentes (create_index no falla si ya existe).
"""
from pymongo import ASCENDING, DESCENDING


async def ensure_allergy_indexes(db) -> None:
    """Crea todos los indices necesarios para las colecciones del subsistema de alergias."""
    if db is None:
        return

    # ---- salud_allergy_types ----
    col = db["salud_allergy_types"]
    await col.create_index(
        [("codigo", ASCENDING)],
        unique=True,
        name="allergy_type_codigo_unique",
    )

    # ---- salud_allergen_substances ----
    col = db["salud_allergen_substances"]
    await col.create_index(
        [("codigo", ASCENDING)],
        unique=True,
        name="substance_codigo_unique",
    )
    await col.create_index(
        [("tipo_alergia", ASCENDING), ("grupo", ASCENDING)],
        name="substance_tipo_grupo",
    )
    await col.create_index(
        [("nivel_riesgo_base", ASCENDING)],
        name="substance_riesgo",
    )
    # Text index for search
    try:
        await col.create_index(
            [
                ("nombre_principal", "text"),
                ("nombre_cientifico", "text"),
                ("grupo", "text"),
            ],
            name="substance_text_search",
            default_language="spanish",
        )
    except Exception:
        pass  # Text index may already exist

    # ---- salud_allergen_aliases ----
    col = db["salud_allergen_aliases"]
    await col.create_index(
        [("sustancia_codigo", ASCENDING)],
        name="alias_sustancia",
    )
    await col.create_index(
        [("alias", ASCENDING)],
        name="alias_nombre",
    )
    # Text index for alias search
    try:
        await col.create_index(
            [("alias", "text")],
            name="alias_text_search",
            default_language="spanish",
        )
    except Exception:
        pass

    # ---- salud_allergen_components ----
    col = db["salud_allergen_components"]
    await col.create_index(
        [("sustancia_codigo", ASCENDING)],
        name="component_sustancia",
    )
    await col.create_index(
        [("sustancia_codigo", ASCENDING), ("causa_reaccion", ASCENDING)],
        name="component_sustancia_reaccion",
    )

    # ---- salud_reaction_types ----
    col = db["salud_reaction_types"]
    await col.create_index(
        [("codigo", ASCENDING)],
        unique=True,
        name="reaction_type_codigo_unique",
    )

    # ---- salud_patient_allergies ----
    col = db["salud_patient_allergies"]
    await col.create_index(
        [("paciente_id", ASCENDING), ("eliminado", ASCENDING)],
        name="pat_allergy_paciente",
    )
    await col.create_index(
        [("paciente_id", ASCENDING), ("sustancia_codigo", ASCENDING), ("eliminado", ASCENDING)],
        name="pat_allergy_paciente_sustancia",
    )
    await col.create_index(
        [("paciente_id", ASCENDING), ("estado", ASCENDING), ("eliminado", ASCENDING)],
        name="pat_allergy_paciente_estado",
    )
    await col.create_index(
        [("paciente_id", ASCENDING), ("severidad", ASCENDING), ("eliminado", ASCENDING)],
        name="pat_allergy_paciente_severidad",
    )
    await col.create_index(
        [("paciente_id", ASCENDING), ("creado_en", DESCENDING)],
        name="pat_allergy_paciente_creado",
    )

    print("[MongoDB] Indices del subsistema Alergias verificados (6 colecciones)")
