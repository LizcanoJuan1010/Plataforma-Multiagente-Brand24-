from fastapi import APIRouter, HTTPException, Query, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from typing import List, Optional, Dict, Any
from datetime import datetime, timezone
import json

try:
    from db import get_db
except ImportError:
    def get_db(): return None

router = APIRouter()

# ---- Pydantic Models ----
class PatientCreate(BaseModel):
    user_id: str
    nombre: str
    edad: int
    sexo: str
    peso: float
    estatura: float
    grupo_sanguineo: str
    alergias: str
    condiciones: str
    medicamentos: str
    eps: str
    estilo_vida: str
    historial: str

class AppointmentCreate(BaseModel):
    patient_id: str
    title: str
    date: str
    specialty: str
    status: str = "pending"

class ExamCreate(BaseModel):
    patient_id: str
    title: str
    date: str
    result_summary: str
    document_url: Optional[str] = None

class PrescriptionCreate(BaseModel):
    patient_id: str
    medication: str
    dosage: str
    frequency: str
    active: bool = True

# ---- Endpoints ----

@router.get("/patients")
async def list_patients():
    db = get_db()
    if db is None:
        return JSONResponse({"error": "No database connection"}, status_code=503)
    patients = await db["health_patients"].find().to_list(50)
    for p in patients:
        p["_id"] = str(p["_id"])
    return JSONResponse(content=patients)

@router.post("/patients")
async def create_patient(data: PatientCreate):
    db = get_db()
    if db is None:
        return JSONResponse({"error": "No database connection"}, status_code=503)
    doc = data.dict()
    doc["created_at"] = datetime.now(timezone.utc).isoformat()
    await db["health_patients"].update_one(
        {"user_id": doc["user_id"]},
        {"$set": doc},
        upsert=True
    )
    return JSONResponse(content={"status": "ok", "user_id": doc["user_id"]})

@router.get("/appointments")
async def list_appointments(patient_id: Optional[str] = None):
    db = get_db()
    if db is None:
        return JSONResponse({"error": "No db"}, status_code=503)
    query = {"patient_id": patient_id} if patient_id else {}
    items = await db["health_appointments"].find(query).sort("date", 1).to_list(100)
    for item in items:
        item["_id"] = str(item["_id"])
    return JSONResponse(content=items)

@router.post("/appointments")
async def create_appointment(data: AppointmentCreate):
    db = get_db()
    if db is None:
        return JSONResponse({"error": "No db"}, status_code=503)
    doc = data.dict()
    doc["created_at"] = datetime.now(timezone.utc).isoformat()
    await db["health_appointments"].insert_one(doc)
    doc["_id"] = str(doc["_id"])
    return JSONResponse(content=doc)

@router.get("/exams")
async def list_exams(patient_id: Optional[str] = None):
    db = get_db()
    if db is None:
        return JSONResponse({"error": "No db"}, status_code=503)
    query = {"patient_id": patient_id} if patient_id else {}
    items = await db["health_exams"].find(query).sort("date", -1).to_list(100)
    for item in items:
        item["_id"] = str(item["_id"])
    return JSONResponse(content=items)

@router.post("/exams")
async def create_exam(data: ExamCreate):
    db = get_db()
    if db is None:
        return JSONResponse({"error": "No db"}, status_code=503)
    doc = data.dict()
    doc["created_at"] = datetime.now(timezone.utc).isoformat()
    await db["health_exams"].insert_one(doc)
    doc["_id"] = str(doc["_id"])
    return JSONResponse(content=doc)

@router.post("/ingest")
async def ingest_health_document(request: Request):
    """
    Endpoint inteligente para ingesta de informacion clinica, 
    parseo estructural por OCR o Firecrawl en el futuro.
    """
    # Simulacion de ingesta
    data = await request.json()
    return JSONResponse(content={"status": "ingested", "processed": True, "data": data})

@router.get("/medications")
async def list_medications(patient_id: Optional[str] = None):
    db = get_db()
    if db is None:
        return JSONResponse({"error": "No db"}, status_code=503)
    query = {"patient_id": patient_id} if patient_id else {}
    items = await db["health_prescriptions"].find(query).sort("active", -1).to_list(100)
    for item in items:
        item["_id"] = str(item["_id"])
    return JSONResponse(content=items)

@router.post("/medications")
async def create_medication(data: PrescriptionCreate):
    db = get_db()
    if db is None:
        return JSONResponse({"error": "No db"}, status_code=503)
    doc = data.dict()
    doc["created_at"] = datetime.now(timezone.utc).isoformat()
    await db["health_prescriptions"].insert_one(doc)
    doc["_id"] = str(doc["_id"])
    return JSONResponse(content=doc)
