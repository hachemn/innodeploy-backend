const { Pool } = require('pg');
require('dotenv').config();

const pool = new Pool(
  process.env.DB_URL
    ? {
        connectionString: process.env.DB_URL,
        ssl: { rejectUnauthorized: false }
      }
    : {
        host: process.env.DB_HOST || 'localhost',
        port: process.env.DB_PORT || 5432,
        database: process.env.DB_NAME || 'innodeploy',
        user: process.env.DB_USER || 'innodeploy',
        password: process.env.DB_PASSWORD || 'innodeploy123',
      }
);

pool.connect((err, client, release) => {
  if (err) {
    console.error('❌ PostgreSQL connection error:', err.message);
  } else {
    console.log('✅ PostgreSQL connected!');
    if (release) release();
  }
});

pool.on('error', (err) => {
  console.error('⚠️ Unexpected error on idle client', err);
});

module.exports = pool;
