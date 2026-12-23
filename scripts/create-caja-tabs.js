const { GoogleSpreadsheet } = require('google-spreadsheet');
const { JWT } = require('google-auth-library');
require('dotenv').config({ path: '.env.local' });

const MOVIMIENTOS_HEADERS = [
  'ID',
  'Fecha',
  'Hora',
  'Timestamp',
  'Tipo',
  'Categoria',
  'Concepto',
  'Monto',
  'Placa_Vehiculo',
  'Info_Vehiculo',
  'Foto_URL',
  'Registrado_Por',
  'Notas_Edicion'
];

const DIARIA_HEADERS = [
  'Fecha',
  'Caja_Inicial_Auto',
  'Caja_Inicial_Manual',
  'Motivo_Ajuste',
  'Ajustado_Por',
  'Fecha_Ajuste',
  'Estado',
  'Notas_Corte',
  'Cerrado_Por',
  'Hora_Cierre',
  'Historial_Ajustes_JSON'
];

async function createCajaTabs() {
  try {
    const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
    const key = process.env.GOOGLE_PRIVATE_KEY;
    if (!email || !key) {
      console.error("No credentials found in .env.local");
      process.exit(1);
    }

    const auth = new JWT({
      email,
      key: key.replace(/\\n/g, "\n"),
      scopes: ["https://www.googleapis.com/auth/spreadsheets"],
    });

    const docId = "1Y3w26f6EVar5Tl6YfFolv3571PjjT8dbUV4ffGolO4c";
    const doc = new GoogleSpreadsheet(docId, auth);
    await doc.loadInfo();
    console.log(`Loaded Document: ${doc.title}`);

    const movSheet = doc.sheetsByTitle['CAJA_MOVIMIENTOS'];
    if (movSheet) {
      console.log("CAJA_MOVIMIENTOS already exists. Ensuring headers...");
      await movSheet.setHeaderRow(MOVIMIENTOS_HEADERS);
    } else {
      console.log("Creating CAJA_MOVIMIENTOS...");
      await doc.addSheet({ title: 'CAJA_MOVIMIENTOS', headerValues: MOVIMIENTOS_HEADERS });
    }

    const daySheet = doc.sheetsByTitle['CAJA_DIARIA'];
    if (daySheet) {
      console.log("CAJA_DIARIA already exists. Ensuring headers...");
      await daySheet.setHeaderRow(DIARIA_HEADERS);
    } else {
      console.log("Creating CAJA_DIARIA...");
      await doc.addSheet({ title: 'CAJA_DIARIA', headerValues: DIARIA_HEADERS });
    }

    console.log("Caja tabs ready!");
  } catch (error) {
    console.error("Error creating Caja tabs:", error);
    process.exit(1);
  }
}

createCajaTabs();
