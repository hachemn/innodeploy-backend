const pool = require('../db');

async function initializeDatabase() {
  try {
    // Add the image column if it doesn't exist
    await pool.query(`
      ALTER TABLE projects
      ADD COLUMN IF NOT EXISTS image VARCHAR(255);
    `);
    console.log('✅ Database schema updated: image column added to projects table');
  } catch (err) {
    console.error('❌ Database migration error:', err.message);
    throw err;
  }
}

// Run migration on startup
initializeDatabase().catch(err => {
  console.error('Failed to initialize database:', err);
  process.exit(1);
});

module.exports = initializeDatabase;
