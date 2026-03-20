require('dotenv').config({ path: '.env' });
const { google } = require('googleapis');
async function test() {
  console.log("STARTING TEST");
  try {
    const formattedKey = process.env.PALOMA_KEY?.replace(/\\n/g, '\n').replace(/^"|"$/g, '');
    const auth = new google.auth.GoogleAuth({
      credentials: {
        client_email: process.env.PALOMA_MAIL,
        private_key: formattedKey,
      },
      scopes: ['https://www.googleapis.com/auth/spreadsheets'],
    });
    const sheets = google.sheets({ version: 'v4', auth });
    console.log("Fetching Sheets:", process.env.GOOGLE_SHEET_ID_MAIN);
    const res = await sheets.spreadsheets.values.get({
      spreadsheetId: process.env.GOOGLE_SHEET_ID_MAIN,
      range: 'Usuarios!A1:D',
    });
    console.log("SUCCESS:", res.data.values);
  } catch (e) {
    console.error("ERROR:", e);
  }
}
test();
