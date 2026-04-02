import { getGoogleSheetsClient, MAIN_SHEET_ID, COMMENTS_SHEET_ID, PRIVATE_NOTES_SHEET_ID } from "./googleSheets";
import { NormalizedPoliticalRecord, mapStructureA, mapStructureB } from "./dataMapper";
import { encryptNote, decryptNote } from "./encryption";

// Re-export interface for backward compatibility if needed in old components
export type PoliticalRecord = NormalizedPoliticalRecord;

export async function getPoliticalRecordsByModule(moduleName: string): Promise<NormalizedPoliticalRecord[]> {
  try {
    const sheets = await getGoogleSheetsClient();
    if (!sheets) throw new Error("Google Sheets client not initialized.");

    const normalizedModule = moduleName.toUpperCase();
    let range = '';
    let isStructureA = false;

    if (normalizedModule === 'CAMARA' || normalizedModule === 'SENADO') {
      range = `${normalizedModule}!A2:Q`;
      isStructureA = true;
    } else if (['DIPUTADOS', 'CONCEJALES', 'EDILES'].includes(normalizedModule)) {
      range = `${normalizedModule}!A3:K`;
      isStructureA = false;
    } else {
       throw new Error("Invalid module: " + moduleName);
    }

    console.log(`[DataService] Fetching ${normalizedModule}...`);
    const response = await sheets.spreadsheets.values.get({
      spreadsheetId: MAIN_SHEET_ID,
      range,
    });

    const rows = response.data.values;
    if (!rows || rows.length === 0) {
      console.log(`[DataService] No data found for ${normalizedModule}.`);
      return [];
    }

    // Process rows
    const mapped = rows.map((row, index) => {
      // Create a synthetic stable ID if not present
      if (!row[0]) row[0] = `${normalizedModule}_idx_${index}`;
      return isStructureA ? mapStructureA(row, normalizedModule) : mapStructureB(row, normalizedModule);
    });
    const records = mapped.filter((record): record is NormalizedPoliticalRecord => record !== null);

    const nullCount = mapped.length - records.length;
    console.log(`[DataService] ${normalizedModule}: ${rows.length} rows → ${records.length} records${nullCount > 0 ? ` (${nullCount} filtrados por datos incompletos)` : ''}`);

    return records;
  } catch (error: any) {
    console.error("[DataService] Error fetching module:", moduleName, error);
    // Propagar errores de credenciales/config para que getAllRecords los detecte
    if (error?.message?.includes("credentials") || error?.message?.includes("PALOMA")) {
      throw error;
    }
    return [];
  }
}

export interface RecordInteraction {
  id: string;
  recordId: string;
  user: string;
  date: string;
  text: string;
}

async function getSheetTitle(sheets: any, spreadsheetId: string) {
  try {
    console.log(`[DataService] getSheetTitle: accessing spreadsheetId="${spreadsheetId}"`);
    const meta = await sheets.spreadsheets.get({ spreadsheetId });
    return meta.data.sheets?.[0].properties?.title || 'Sheet1';
  } catch (e: any) {
    if (e.status === 404 || e.code === 404) {
      throw new Error(`La hoja de cálculo no fue encontrada (404). Verifica que el ID sea correcto y que hayas compartido la hoja con el correo del Service Account: ${process.env.PALOMA_MAIL} dándole permisos de Editor.`);
    }
    throw e;
  }
}

export async function getRecordComments(recordId: string): Promise<RecordInteraction[]> {
  try {
    const sheets = await getGoogleSheetsClient();
    if (!COMMENTS_SHEET_ID) return [];

    const sheetName = await getSheetTitle(sheets, COMMENTS_SHEET_ID);
    const response = await sheets.spreadsheets.values.get({
      spreadsheetId: COMMENTS_SHEET_ID,
      range: `${sheetName}!A2:E`,
    });

    const rows = response.data.values || [];
    return rows
      .filter(row => row[0] === recordId)
      .map((row, idx) => ({
        id: `comment_${idx}`,
        recordId: row[0],
        user: row[1],
        date: row[2],
        text: row[3]
      }));
  } catch (e) {
    console.error("Error fetching comments:", e);
    return [];
  }
}

export async function saveRecordComment(recordId: string, user: string, text: string) {
  try {
    const sheets = await getGoogleSheetsClient();
    if (!COMMENTS_SHEET_ID) throw new Error("Comments Sheet ID not configured.");

    const sheetName = await getSheetTitle(sheets, COMMENTS_SHEET_ID);
    
    await sheets.spreadsheets.values.append({
      spreadsheetId: COMMENTS_SHEET_ID,
      range: `${sheetName}!A2:E`,
      valueInputOption: 'USER_ENTERED',
      requestBody: {
        values: [[recordId, user, new Date().toISOString(), text]]
      }
    });
    return { success: true };
  } catch (e: any) {
    console.error("Error saving comment:", e);
    return { success: false, error: e.message };
  }
}

export async function getRecordNotes(recordId: string): Promise<RecordInteraction[]> {
  try {
    const sheets = await getGoogleSheetsClient();
    if (!PRIVATE_NOTES_SHEET_ID) return [];

    const sheetName = await getSheetTitle(sheets, PRIVATE_NOTES_SHEET_ID);
    const response = await sheets.spreadsheets.values.get({
      spreadsheetId: PRIVATE_NOTES_SHEET_ID,
      range: `'${sheetName}'!A2:D`,
    });

    const rows = response.data.values || [];
    return rows
      .filter(row => row[1] === recordId) // Column B is ID_REGISTRO
      .map((row) => ({
        id: row[0], // Column A is ID_APUNTE
        recordId: row[1],
        user: "Jefe de Campaña", // Strictly for Jefe in this schema
        date: row[2], // Column C is FECHA_ACTUALIZACION
        text: decryptNote(row[3]) // Column D is CONTENIDO_CIFRADO
      }));
  } catch (e) {
    console.error("Error fetching notes:", e);
    return [];
  }
}

export async function saveRecordNote(recordId: string, user: string, text: string) {
  try {
    console.log(`[DataService] Attempting to save note for record: ${recordId}`);
    const sheets = await getGoogleSheetsClient();
    if (!PRIVATE_NOTES_SHEET_ID) throw new Error("Notes Sheet ID not configured.");

    const sheetName = await getSheetTitle(sheets, PRIVATE_NOTES_SHEET_ID);
    console.log(`[DataService] Target Sheet Name: "${sheetName}"`);
    
    const encrypted = encryptNote(text);
    const noteId = Date.now().toString(36) + Math.random().toString(36).substring(2);

    const values = [[noteId, recordId, new Date().toISOString(), encrypted]];
    console.log(`[DataService] Appending values to range: '${sheetName}'!A2:D`);

    const result = await sheets.spreadsheets.values.append({
      spreadsheetId: PRIVATE_NOTES_SHEET_ID,
      range: `'${sheetName}'!A2:D`,
      valueInputOption: 'USER_ENTERED',
      requestBody: {
        values
      }
    });
    
    console.log(`[DataService] Append successful. Updated Range: ${result.data.updates?.updatedRange}`);
    return { success: true };
  } catch (e: any) {
    console.error("[DataService] Error saving note:", e);
    // Log more details if available
    if (e.response?.data?.error) {
      console.error("[DataService] Google Sheets API Error Detail:", JSON.stringify(e.response.data.error, null, 2));
    }
    return { success: false, error: e.message };
  }
}

// --- ALL COMMENTS (for /comentarios page) ---

export async function getAllComments(): Promise<(RecordInteraction & { sheetRow: number })[]> {
  try {
    const sheets = await getGoogleSheetsClient();
    if (!COMMENTS_SHEET_ID) return [];

    const sheetName = await getSheetTitle(sheets, COMMENTS_SHEET_ID);
    const response = await sheets.spreadsheets.values.get({
      spreadsheetId: COMMENTS_SHEET_ID,
      range: `${sheetName}!A2:E`,
    });

    const rows = response.data.values || [];
    return rows.map((row, idx) => ({
      id: `comment_${idx}`,
      recordId: row[0] || '',
      user: row[1] || '',
      date: row[2] || '',
      text: row[3] || '',
      sheetRow: idx + 2,
    }));
  } catch (e) {
    console.error("Error fetching all comments:", e);
    return [];
  }
}

export async function updateRecordComment(sheetRow: number, newText: string, requestingUser: string) {
  try {
    const sheets = await getGoogleSheetsClient();
    if (!COMMENTS_SHEET_ID) throw new Error("Comments Sheet ID not configured.");

    const sheetName = await getSheetTitle(sheets, COMMENTS_SHEET_ID);

    // Validate row exists and user owns it
    const check = await sheets.spreadsheets.values.get({
      spreadsheetId: COMMENTS_SHEET_ID,
      range: `${sheetName}!A${sheetRow}:D${sheetRow}`,
    });
    const row = check.data.values?.[0];
    if (!row) throw new Error("Comentario no encontrado.");
    if (row[1] !== requestingUser) throw new Error("Solo puedes editar tus propios comentarios.");

    await sheets.spreadsheets.values.update({
      spreadsheetId: COMMENTS_SHEET_ID,
      range: `${sheetName}!D${sheetRow}`,
      valueInputOption: 'USER_ENTERED',
      requestBody: { values: [[newText]] },
    });
    return { success: true };
  } catch (e: any) {
    console.error("Error updating comment:", e);
    return { success: false, error: e.message };
  }
}

export async function getAllRecords(): Promise<NormalizedPoliticalRecord[]> {
  const modules = ['CAMARA', 'SENADO', 'DIPUTADOS', 'CONCEJALES', 'EDILES'];

  // Verificar credenciales antes de intentar (fail-fast con mensaje claro)
  if (!process.env.PALOMA_KEY || !process.env.PALOMA_MAIL) {
    throw new Error(
      "Credenciales de Google Sheets no configuradas. " +
      "Verifica las variables PALOMA_KEY y PALOMA_MAIL en el entorno."
    );
  }

  // Fetch all modules in parallel (Google Sheets API allows concurrent reads)
  const results = await Promise.allSettled(
    modules.map((mod) => getPoliticalRecordsByModule(mod))
  );

  const allRecords: NormalizedPoliticalRecord[] = [];
  const errors: string[] = [];
  results.forEach((result, i) => {
    if (result.status === 'fulfilled') {
      allRecords.push(...result.value);
    } else {
      errors.push(`${modules[i]}: ${result.reason}`);
      console.error(`[getAllRecords] Error fetching ${modules[i]}:`, result.reason);
    }
  });

  // Si todos los modulos fallaron, propagar el error para que el UI lo muestre
  if (allRecords.length === 0 && errors.length > 0) {
    throw new Error(`Error cargando datos de Google Sheets: ${errors[0]}`);
  }

  return allRecords;
}

// Global Dashboard Metrics Aggregator
export async function getGlobalMetrics() {
  const modules = ['CAMARA', 'SENADO', 'DIPUTADOS', 'CONCEJALES', 'EDILES'];
  const metrics = {
     totalRecords: 0,
     byModule: {} as Record<string, number>,
     missingParty: 0,
     missingContactNetwork: 0,
     departmentsCoverage: new Set<string>(),
  };

  // Fetch all modules in parallel - Google Sheets API handles concurrent reads
  const results = await Promise.allSettled(
    modules.map((mod) => getPoliticalRecordsByModule(mod))
  );

  results.forEach((result, i) => {
    if (result.status !== 'fulfilled') return;
    const records = result.value;
    const mod = modules[i];
    metrics.totalRecords += records.length;
    metrics.byModule[mod] = records.length;

    for (const r of records) {
      if (!r.party || r.party.trim() === '') metrics.missingParty++;
      if (!r.hasContact && !r.hasNetwork) metrics.missingContactNetwork++;
      if (r.department && r.department.trim() !== '') metrics.departmentsCoverage.add(r.department.trim());
    }
  });

  return {
    ...metrics,
    departmentsCount: metrics.departmentsCoverage.size
  };
}
