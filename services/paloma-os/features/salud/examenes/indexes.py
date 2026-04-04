"""
Examenes Medicos - Creacion de indices de MongoDB para el subsistema de examenes.
Todos los indices son idempotentes (create_index no falla si ya existe).
"""
from pymongo import ASCENDING, DESCENDING


async def ensure_exam_indexes(db) -> None:
    """Crea todos los indices necesarios para las colecciones del subsistema de examenes."""
    if db is None:
        return

    # ---- salud_exam_categories ----
    col = db["salud_exam_categories"]
    await col.create_index(
        [("codigo", ASCENDING)],
        unique=True,
        name="exam_cat_codigo_unique",
    )

    # ---- salud_exam_types ----
    col = db["salud_exam_types"]
    await col.create_index(
        [("codigo", ASCENDING)],
        unique=True,
        name="exam_type_codigo_unique",
    )
    await col.create_index(
        [("categoria_codigo", ASCENDING)],
        name="exam_type_categoria",
    )
    try:
        await col.create_index(
            [("nombre", "text"), ("codigo", "text")],
            name="exam_type_text_search",
            default_language="spanish",
        )
    except Exception:
        pass

    # ---- salud_exam_parameter_catalog ----
    col = db["salud_exam_parameter_catalog"]
    await col.create_index(
        [("codigo", ASCENDING)],
        unique=True,
        name="exam_param_codigo_unique",
    )
    await col.create_index(
        [("categoria_examen", ASCENDING)],
        name="exam_param_categoria",
    )
    try:
        await col.create_index(
            [("nombre", "text"), ("codigo", "text"), ("abreviatura", "text")],
            name="exam_param_text_search",
            default_language="spanish",
        )
    except Exception:
        pass

    # ---- salud_medical_exams ----
    col = db["salud_medical_exams"]
    await col.create_index(
        [("paciente_id", ASCENDING), ("eliminado", ASCENDING), ("creado_en", DESCENDING)],
        name="exam_paciente_creado",
    )
    await col.create_index(
        [("paciente_id", ASCENDING), ("categoria_codigo", ASCENDING), ("eliminado", ASCENDING)],
        name="exam_paciente_categoria",
    )
    await col.create_index(
        [("paciente_id", ASCENDING), ("estado", ASCENDING), ("eliminado", ASCENDING)],
        name="exam_paciente_estado",
    )
    await col.create_index(
        [("paciente_id", ASCENDING), ("tipo_examen_codigo", ASCENDING), ("eliminado", ASCENDING)],
        name="exam_paciente_tipo",
    )

    # ---- salud_exam_results ----
    col = db["salud_exam_results"]
    await col.create_index(
        [("examen_id", ASCENDING), ("creado_en", ASCENDING)],
        name="exam_result_examen",
    )
    await col.create_index(
        [("paciente_id", ASCENDING), ("parametro_codigo", ASCENDING), ("creado_en", DESCENDING)],
        name="exam_result_paciente_param",
    )
    await col.create_index(
        [("examen_id", ASCENDING), ("validado", ASCENDING)],
        name="exam_result_validado",
    )
    await col.create_index(
        [("paciente_id", ASCENDING), ("creado_en", DESCENDING)],
        name="exam_result_paciente_creado",
    )

    # ---- salud_exam_files ----
    col = db["salud_exam_files"]
    await col.create_index(
        [("examen_id", ASCENDING), ("creado_en", ASCENDING)],
        name="exam_file_examen",
    )
    await col.create_index(
        [("paciente_id", ASCENDING)],
        name="exam_file_paciente",
    )

    # ---- salud_exam_alerts ----
    col = db["salud_exam_alerts"]
    await col.create_index(
        [("examen_id", ASCENDING), ("creado_en", DESCENDING)],
        name="exam_alert_examen",
    )
    await col.create_index(
        [("paciente_id", ASCENDING), ("resuelta", ASCENDING), ("creado_en", DESCENDING)],
        name="exam_alert_paciente_activas",
    )
    await col.create_index(
        [("paciente_id", ASCENDING), ("severidad", ASCENDING)],
        name="exam_alert_paciente_severidad",
    )

    # ---- salud_exam_audit ----
    col = db["salud_exam_audit"]
    await col.create_index(
        [("examen_id", ASCENDING), ("fecha", DESCENDING)],
        name="exam_audit_examen",
    )
    await col.create_index(
        [("paciente_id", ASCENDING), ("fecha", DESCENDING)],
        name="exam_audit_paciente",
    )

    # ---- salud_exam_appointment_relations ----
    col = db["salud_exam_appointment_relations"]
    await col.create_index(
        [("examen_id", ASCENDING)],
        name="rel_examen",
    )
    await col.create_index(
        [("cita_id", ASCENDING)],
        name="rel_cita",
    )
    await col.create_index(
        [("paciente_id", ASCENDING)],
        name="rel_paciente",
    )

    print("[MongoDB] Indices del subsistema Examenes verificados (9 colecciones)")
