require('dotenv').config({ path: '.env' });
const { google } = require('googleapis');

async function testFetch() {
  const formattedKey = process.env.PALOMA_KEY?.replace(/\\n/g, '\n').replace(/^"|"$/g, '');
  const auth = new google.auth.GoogleAuth({
    credentials: {
      client_email: process.env.PALOMA_MAIL,
      private_key: formattedKey,
    },
    scopes: ['https://www.googleapis.com/auth/spreadsheets'],
  });
  const sheets = google.sheets({ version: 'v4', auth });
       
  for (const role of ['CAMARA', 'SENADO', 'CONCEJALES', 'EDILES', 'DIPUTADOS']) {
     console.log("Fetching", role);
     try {
       const res = await sheets.spreadsheets.values.get({
         spreadsheetId: process.env.GOOGLE_SHEET_ID_MAIN,
         range: `${role}!A2:O`,
       });
       console.log("SUCCESS", role, res.data.values?.length, "rows");
     } catch(e) {
       console.log("ERROR", role, e.message);
     }
  }
}
testFetch().then(()=>console.log("DONE"));
