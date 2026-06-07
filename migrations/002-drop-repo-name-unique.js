const pool = require('../db');

async function dropRepoNameUnique() {
  try {
    // Drop the unique constraint on repo_name to allow same repo deployed multiple times
    await pool.query(`
      ALTER TABLE projects
      DROP CONSTRAINT IF EXISTS projects_repo_name_key;
    `);
    console.log('✅ Removed unique constraint on repo_name - same repo can be deployed multiple times');
  } catch (err) {
    console.error('❌ Migration error:', err.message);
    throw err;
  }
}

module.exports = dropRepoNameUnique;
