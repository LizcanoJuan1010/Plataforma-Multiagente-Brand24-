"""
Tickets de Soporte - Router FastAPI.
Endpoints REST para CRUD de tickets, comentarios y cambio de estado.
"""
import logging
import traceback
from typing import Optional

from fastapi import APIRouter, HTTPException, Query

from .schemas import TicketCreate, TicketCommentCreate, TicketStatusUpdate
from .service import (
    create_ticket, get_tickets, get_ticket_by_id,
    update_ticket_status, add_comment, get_ticket_stats,
)

logger = logging.getLogger("paloma.tickets")

router = APIRouter(prefix="/api/tickets", tags=["tickets"])


# ---------- helpers ----------

async def _try_notify_email(subject: str, html: str):
    """Fire-and-forget email notification. Never raises."""
    try:
        from clients.email_service import send_email
        from config import SMTP_USER
        notify_to = SMTP_USER  # send to the admin email
        if notify_to:
            await send_email(to=notify_to, subject=subject, html=html)
    except Exception:
        logger.debug("Email notification skipped: %s", traceback.format_exc())


def _severity_color(sev: str) -> str:
    return {
        "critica": "#DC2626",
        "alta": "#EA580C",
        "media": "#CA8A04",
        "baja": "#16A34A",
    }.get(sev, "#6B7280")


# ---------- endpoints ----------

@router.post("/report")
async def api_report_ticket(data: TicketCreate, user: str = Query("usuario")):
    """Main endpoint used by the frontend bug report button."""
    try:
        ticket = await create_ticket(data, created_by=user)

        # Send email notification (fire-and-forget)
        color = _severity_color(data.severity.value)
        html = f"""
        <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;">
            <div style="background:#0f172a;color:white;padding:20px;border-radius:12px 12px 0 0;">
                <h2 style="margin:0;">Nuevo Ticket de Soporte</h2>
                <p style="margin:4px 0 0;opacity:0.7;font-size:13px;">Condor AI - Reporte de Fallo</p>
            </div>
            <div style="background:#1e293b;color:#e2e8f0;padding:20px;">
                <p><strong>Titulo:</strong> {ticket['title']}</p>
                <p><strong>Reportado por:</strong> {ticket['created_by']}</p>
                <p><strong>Ruta:</strong> {ticket.get('current_route', 'N/A')}</p>
                <p><strong>Severidad:</strong> <span style="color:{color};font-weight:bold;">{data.severity.value.upper()}</span></p>
                <p><strong>Urgencia:</strong> {data.urgency.value.upper()}</p>
                <p><strong>Descripcion:</strong></p>
                <div style="background:#0f172a;padding:12px;border-radius:8px;font-size:13px;white-space:pre-wrap;">{ticket['description']}</div>
            </div>
            <div style="background:#334155;color:#94a3b8;padding:12px;border-radius:0 0 12px 12px;font-size:11px;text-align:center;">
                Ticket #{ticket['id']} - Condor AI Platform
            </div>
        </div>
        """
        await _try_notify_email(
            subject=f"[Ticket #{ticket['id']}] {ticket['title']}",
            html=html,
        )

        return {"ok": True, "ticket": ticket}
    except Exception as e:
        logger.error("Error creando ticket: %s", e)
        raise HTTPException(status_code=500, detail=str(e))


@router.get("")
async def api_list_tickets(
    status: Optional[str] = None,
    severity: Optional[str] = None,
    urgency: Optional[str] = None,
    created_by: Optional[str] = None,
    current_route: Optional[str] = None,
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=200),
):
    result = await get_tickets(
        status=status, severity=severity, urgency=urgency,
        created_by=created_by, current_route=current_route,
        skip=skip, limit=limit,
    )
    return result


@router.get("/stats")
async def api_ticket_stats():
    return await get_ticket_stats()


@router.get("/{ticket_id}")
async def api_get_ticket(ticket_id: str):
    ticket = await get_ticket_by_id(ticket_id)
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket no encontrado")
    return ticket


@router.patch("/{ticket_id}/status")
async def api_update_status(
    ticket_id: str, data: TicketStatusUpdate, user: str = Query("admin")
):
    ticket = await update_ticket_status(ticket_id, data.status.value, user)
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket no encontrado")

    # Email notification for status change
    html = f"""
    <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;">
        <div style="background:#0f172a;color:white;padding:20px;border-radius:12px 12px 0 0;">
            <h2 style="margin:0;">Estado de Ticket Actualizado</h2>
        </div>
        <div style="background:#1e293b;color:#e2e8f0;padding:20px;">
            <p><strong>Ticket:</strong> {ticket['title']}</p>
            <p><strong>Nuevo estado:</strong> {data.status.value.upper().replace('_', ' ')}</p>
            <p><strong>Cambiado por:</strong> {user}</p>
        </div>
        <div style="background:#334155;color:#94a3b8;padding:12px;border-radius:0 0 12px 12px;font-size:11px;text-align:center;">
            Ticket #{ticket_id} - Condor AI Platform
        </div>
    </div>
    """
    await _try_notify_email(
        subject=f"[Ticket #{ticket_id}] Estado: {data.status.value}",
        html=html,
    )

    return {"ok": True, "ticket": ticket}


@router.post("/{ticket_id}/comments")
async def api_add_comment(
    ticket_id: str, data: TicketCommentCreate, user: str = Query("admin")
):
    comment = await add_comment(ticket_id, data.content, user)
    if not comment:
        raise HTTPException(status_code=404, detail="Ticket no encontrado")

    # Email notification for new comment
    ticket = await get_ticket_by_id(ticket_id)
    title = ticket["title"] if ticket else ticket_id
    html = f"""
    <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;">
        <div style="background:#0f172a;color:white;padding:20px;border-radius:12px 12px 0 0;">
            <h2 style="margin:0;">Nuevo Comentario en Ticket</h2>
        </div>
        <div style="background:#1e293b;color:#e2e8f0;padding:20px;">
            <p><strong>Ticket:</strong> {title}</p>
            <p><strong>Autor:</strong> {user}</p>
            <div style="background:#0f172a;padding:12px;border-radius:8px;font-size:13px;white-space:pre-wrap;">{data.content}</div>
        </div>
        <div style="background:#334155;color:#94a3b8;padding:12px;border-radius:0 0 12px 12px;font-size:11px;text-align:center;">
            Ticket #{ticket_id} - Condor AI Platform
        </div>
    </div>
    """
    await _try_notify_email(
        subject=f"[Ticket #{ticket_id}] Nuevo comentario: {title}",
        html=html,
    )

    return {"ok": True, "comment": comment}
