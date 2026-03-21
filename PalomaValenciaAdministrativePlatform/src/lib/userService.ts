import { getGoogleSheetsClient, MAIN_SHEET_ID } from "./googleSheets";
import bcrypt from "bcryptjs";

export interface UserAccount {
  id: string;
  email: string;
  role: 'Admin' | 'Jefe_Campana';
  passwordHash?: string;
}

export async function getUsers(): Promise<UserAccount[]> {
  try {
    const sheets = await getGoogleSheetsClient();
    const response = await sheets.spreadsheets.values.get({
      spreadsheetId: MAIN_SHEET_ID,
      range: "Usuarios!A2:D",
    });

    const rows = response.data.values || [];
    return rows.map(row => ({
      id: row[0],
      email: row[1],
      role: row[3] as any,
    }));
  } catch (e) {
    console.error("Error fetching users:", e);
    return [];
  }
}

const VALID_ROLES = ['Admin', 'Jefe_Campana'] as const;

export async function createUser(email: string, passwordPlain: string, role: string) {
  try {
    // Server-side validation
    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail || !passwordPlain || passwordPlain.length < 8) {
      throw new Error("Email y contraseña (mín. 8 caracteres) son requeridos.");
    }
    if (!VALID_ROLES.includes(role as any)) {
      throw new Error("Rol inválido. Debe ser Admin o Jefe_Campana.");
    }

    const sheets = await getGoogleSheetsClient();
    const passwordHash = await bcrypt.hash(passwordPlain, 10);
    const id = normalizedEmail.split('@')[0];

    // Check if user exists
    const users = await getUsers();
    if (users.find(u => u.email.toLowerCase() === normalizedEmail)) {
        throw new Error("El usuario ya existe.");
    }

    await sheets.spreadsheets.values.append({
      spreadsheetId: MAIN_SHEET_ID,
      range: "Usuarios!A2:D",
      valueInputOption: "RAW",
      requestBody: {
        values: [[id, normalizedEmail, passwordHash, role]]
      }
    });

    return { success: true };
  } catch (e: any) {
    console.error("Error creating user:", e);
    return { success: false, error: e.message };
  }
}

export async function deleteUser(email: string) {
  // To delete in Sheets, we usually have to find the row index.
  // For now, let's just implement soft delete or a warning that it's manual in sheets if many rows.
  // Actually, let's try to find the row and clear it if possible, or just note it.
  return { success: false, error: "Eliminación directa de filas en Sheets requiere búsqueda por índice; se recomienda hacerlo manual en la hoja por ahora." };
}
