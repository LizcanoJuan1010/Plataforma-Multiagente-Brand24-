"""
Tickets de Soporte - Servicio de storage MongoDB.
"""
import uuid
from datetime import datetime, timezone
from typing import Optional

from db import get_db
from .schemas import TicketCreate, TicketStatus


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _gen_id() -> str:
    return uuid.uuid4().hex[:12]


async def create_ticket(data: TicketCreate, created_by: str) -> dict:
    db = get_db()
    if db is None:
        raise RuntimeError("MongoDB no disponible")

    ticket = {
        "id": _gen_id(),
        "title": data.title,
        "description": data.description,
        "severity": data.severity.value,
        "urgency": data.urgency.value,
        "status": TicketStatus.ABIERTO.value,
        "created_by": created_by,
        "created_at": _now(),
        "updated_at": _now(),
        "current_route": data.current_route,
        "screenshot_base64": data.screenshot_base64,
        "extra_image_base64": data.extra_image_base64,
        "environment": data.environment.model_dump() if data.environment else {},
        "assigned_to": "",
        "resolved_at": None,
        "comments": [],
        "status_history": [
            {
                "from_status": "",
                "to_status": TicketStatus.ABIERTO.value,
                "changed_by": created_by,
                "changed_at": _now(),
            }
        ],
    }

    await db["support_tickets"].insert_one(ticket)
    ticket.pop("_id", None)
    return ticket


async def get_tickets(
    status: Optional[str] = None,
    severity: Optional[str] = None,
    urgency: Optional[str] = None,
    created_by: Optional[str] = None,
    current_route: Optional[str] = None,
    skip: int = 0,
    limit: int = 50,
) -> dict:
    db = get_db()
    if db is None:
        return {"tickets": [], "total": 0}

    query: dict = {}
    if status:
        query["status"] = status
    if severity:
        query["severity"] = severity
    if urgency:
        query["urgency"] = urgency
    if created_by:
        query["created_by"] = {"$regex": created_by, "$options": "i"}
    if current_route:
        query["current_route"] = {"$regex": current_route, "$options": "i"}

    col = db["support_tickets"]
    total = await col.count_documents(query)

    cursor = col.find(
        query,
        {
            "_id": 0,
            "screenshot_base64": 0,
            "extra_image_base64": 0,
        },
    ).sort("created_at", -1).skip(skip).limit(limit)

    tickets = await cursor.to_list(length=limit)
    return {"tickets": tickets, "total": total}


async def get_ticket_by_id(ticket_id: str) -> Optional[dict]:
    db = get_db()
    if db is None:
        return None

    ticket = await db["support_tickets"].find_one(
        {"id": ticket_id}, {"_id": 0}
    )
    return ticket


async def update_ticket_status(
    ticket_id: str, new_status: str, changed_by: str
) -> Optional[dict]:
    db = get_db()
    if db is None:
        return None

    ticket = await db["support_tickets"].find_one({"id": ticket_id})
    if not ticket:
        return None

    old_status = ticket["status"]
    update_fields: dict = {
        "status": new_status,
        "updated_at": _now(),
    }
    if new_status == TicketStatus.RESUELTO.value:
        update_fields["resolved_at"] = _now()

    status_entry = {
        "from_status": old_status,
        "to_status": new_status,
        "changed_by": changed_by,
        "changed_at": _now(),
    }

    await db["support_tickets"].update_one(
        {"id": ticket_id},
        {
            "$set": update_fields,
            "$push": {"status_history": status_entry},
        },
    )

    return await get_ticket_by_id(ticket_id)


async def add_comment(
    ticket_id: str, content: str, author: str
) -> Optional[dict]:
    db = get_db()
    if db is None:
        return None

    comment = {
        "id": _gen_id(),
        "author": author,
        "content": content,
        "created_at": _now(),
    }

    result = await db["support_tickets"].update_one(
        {"id": ticket_id},
        {
            "$push": {"comments": comment},
            "$set": {"updated_at": _now()},
        },
    )
    if result.modified_count == 0:
        return None

    return comment


async def get_ticket_stats() -> dict:
    db = get_db()
    if db is None:
        return {}

    col = db["support_tickets"]
    total = await col.count_documents({})

    pipeline = [
        {"$group": {"_id": "$status", "count": {"$sum": 1}}},
    ]
    status_counts = {}
    async for doc in col.aggregate(pipeline):
        status_counts[doc["_id"]] = doc["count"]

    severity_pipeline = [
        {"$group": {"_id": "$severity", "count": {"$sum": 1}}},
    ]
    severity_counts = {}
    async for doc in col.aggregate(severity_pipeline):
        severity_counts[doc["_id"]] = doc["count"]

    return {
        "total": total,
        "by_status": status_counts,
        "by_severity": severity_counts,
    }
