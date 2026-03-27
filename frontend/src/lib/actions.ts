"use server";

import {
  getPoliticalRecordsByModule,
  getGlobalMetrics,
  getRecordComments,
  saveRecordComment,
  getRecordNotes,
  saveRecordNote,
  getAllComments,
  updateRecordComment,
  getAllRecords,
  PoliticalRecord
} from './dataService';
import { getUsers, createUser } from './userService';
import { getServerSession } from "next-auth/next";
import { authOptions } from "./auth";
import { createUserSchema } from "./validations";

async function getSession() {
  return await getServerSession(authOptions);
}

export async function fetchRecordsByModuleAction(module: string): Promise<PoliticalRecord[]> {
  try {
    const records = await getPoliticalRecordsByModule(module);
    return records;
  } catch (error) {
    console.error(`Failed to fetch records for ${module}:`, error);
    return [];
  }
}

export async function fetchGlobalMetricsAction() {
  try {
    const metrics = await getGlobalMetrics();
    return metrics;
  } catch (error) {
    console.error("Failed to fetch global metrics:", error);
    return null;
  }
}

// --- INTERACTIONS ---

export async function fetchCommentsAction(recordId: string) {
  return await getRecordComments(recordId);
}

export async function saveCommentAction(recordId: string, text: string) {
  const session = await getSession();
  if (!session?.user) throw new Error("Unauthorized");
  
  return await saveRecordComment(recordId, session.user.name || session.user.email || "Unknown", text);
}

export async function fetchNotesAction(recordId: string) {
  const session = await getSession();
  // Strictly enforce Campaign Lead role for reading notes
  if (session?.user?.role !== 'Jefe_Campana') {
    throw new Error("Acceso Denegado: Rol de Jefe de Campaña requerido para ver notas privadas.");
  }
  return await getRecordNotes(recordId);
}

export async function savePrivateNoteAction(recordId: string, text: string) {
  const session = await getSession();
  // Strictly enforce Campaign Lead role for saving notes
  if (session?.user?.role !== 'Jefe_Campana') {
    throw new Error("Acceso Denegado: Rol de Jefe de Campaña requerido para guardar notas privadas.");
  }
  
  return await saveRecordNote(recordId, session.user.name || session.user.email || "Unknown", text);
}

// --- COMENTARIOS PAGE ---

export async function fetchAllCommentsAction() {
  return await getAllComments();
}

export async function fetchAllRecordsAction() {
  return await getAllRecords();
}

export async function updateCommentAction(sheetRow: number, newText: string) {
  const session = await getSession();
  if (!session?.user) throw new Error("Unauthorized");
  const userName = session.user.name || session.user.email || "Unknown";
  return await updateRecordComment(sheetRow, newText, userName);
}

// --- USER MANAGEMENT ---

export async function fetchUsersAction() {
  const session = await getSession();
  // Admin role is NOT allowed to manage or even view users list per new request
  if (session?.user?.role !== 'Jefe_Campana') {
    throw new Error("Acceso Denegado: Solo el Jefe de Campaña puede gestionar usuarios.");
  }
  return await getUsers();
}

export async function createNewUserAction(email: string, pass: string, role: string) {
  const session = await getSession();
  if (session?.user?.role !== 'Jefe_Campana') {
    throw new Error("Acceso Denegado: Solo el Jefe de Campaña puede crear usuarios.");
  }

  // Server-side validation (never trust client-only validation)
  const validation = createUserSchema.safeParse({ email, password: pass, role });
  if (!validation.success) {
    return { success: false, error: validation.error.issues[0]?.message || "Datos inválidos" };
  }

  return await createUser(email, pass, role);
}
