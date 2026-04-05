"""
Modulo Financiero - Indices de MongoDB.
"""
from pymongo import ASCENDING, DESCENDING


async def ensure_financiero_indexes(db) -> None:
    if db is None:
        return

    col = db["financiero_registros"]
    await col.create_index(
        [("fecha", DESCENDING)],
        name="fin_fecha_desc",
    )
    await col.create_index(
        [("tipo", ASCENDING), ("fecha", DESCENDING)],
        name="fin_tipo_fecha",
    )
    await col.create_index(
        [("estado", ASCENDING), ("fecha", DESCENDING)],
        name="fin_estado_fecha",
    )
    await col.create_index(
        [("categoria", ASCENDING), ("fecha", DESCENDING)],
        name="fin_categoria_fecha",
    )
    await col.create_index(
        [("created_by", ASCENDING)],
        name="fin_created_by",
    )

    print("[MongoDB] Indices financiero verificados")
