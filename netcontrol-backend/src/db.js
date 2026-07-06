const { Pool } = require('pg');
const fs = require('fs');
const path = require('path');

let pool = null;
let available = false;

async function init() {
  try {
    pool = new Pool({
      host: process.env.DB_HOST || 'localhost',
      port: parseInt(process.env.DB_PORT || '5432'),
      user: process.env.DB_USER || 'postgres',
      password: process.env.DB_PASSWORD || '',
      database: process.env.DB_NAME || 'router_zlt_x25_db',
      connectionTimeoutMillis: 3000,
    });

    await pool.query('SELECT 1'); // connectivity check

    const schemaPath = path.join(__dirname, '..', 'db.sql');
    const schema = fs.readFileSync(schemaPath, 'utf8');
    await pool.query(schema);

    available = true;
    console.log('✅ PostgreSQL imeunganishwa — vouchers/sessions zitahifadhiwa kudumu, hazitapotea backend ikizimwa.');
  } catch (err) {
    available = false;
    console.warn('⚠️  PostgreSQL HAIPATIKANI — inarudi kwenye in-memory storage (data itapotea backend ikizimwa/ikiwashwa upya).');
    console.warn('   Sababu:', err.message);
    console.warn('   Angalia .env yako (DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME) na hakikisha PostgreSQL inaendesha.');
  }
}

function isAvailable() { return available; }

function query(text, params) {
  if (!pool) throw new Error('DB pool haijaanzishwa');
  return pool.query(text, params);
}

module.exports = { init, isAvailable, query };