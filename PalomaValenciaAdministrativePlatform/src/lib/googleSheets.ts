import { google } from 'googleapis';

export async function getGoogleSheetsClient() {
  if (!process.env.PALOMA_KEY || !process.env.PALOMA_MAIL) {
    throw new Error("Missing Google Service Account credentials in environment variables.");
  }

  // Handle possible literal '\n' escaping from .env Strings
  const formattedKey = process.env.PALOMA_KEY
      .replace(/\\n/g, '\n')
      .replace(/^"|"$/g, '');

  const auth = new google.auth.GoogleAuth({
    credentials: {
      client_email: process.env.PALOMA_MAIL,
      private_key: formattedKey,
    },
    scopes: ['https://www.googleapis.com/auth/spreadsheets'],
  });

  const client = await auth.getClient();
  const sheets = google.sheets({ version: 'v4', auth: client as any });
  
  return sheets;
}

const sanitizeId = (id: string | undefined) => id ? id.trim().replace(/^"|"$/g, '') : id;

export const MAIN_SHEET_ID = sanitizeId(process.env.GOOGLE_SHEET_ID_MAIN) || '1ExQIKrvfi8jyL4heBQJbRh_JOl5KZz5nnnq2W8TO1Bs';
export const COMMENTS_SHEET_ID = sanitizeId(process.env.GOOGLE_SHEET_ID_COMMENTS);
export const PRIVATE_NOTES_SHEET_ID = sanitizeId(process.env.GOOGLE_SHEET_ID_NOTES);
