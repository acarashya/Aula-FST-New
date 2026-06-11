require('dotenv').config();
const { Client } = require('pg');

async function alter() {
  const client = new Client({ 
    connectionString: process.env.DATABASE_URL.split('?')[0],
    ssl: { rejectUnauthorized: false }
  });
  
  try {
    await client.connect();
    console.log("Connected to PostgreSQL");

    await client.query(`
      ALTER TABLE bookings ADD COLUMN IF NOT EXISTS dokumen_storage TEXT;
    `);
    console.log("Table altered successfully");
  } catch (e) {
    console.error("Error altering DB:", e);
  } finally {
    await client.end();
  }
}

alter();
