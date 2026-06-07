const express = require('express');
const router  = require('express').Router();
const pool    = require('../db');
const auth    = require('../middleware/auth');

router.get('/', auth, async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT * FROM projects WHERE user_id = $1 ORDER BY created_at DESC',
      [req.user.id]
    );
    return res.json({
      success: true,
      projects: result.rows || [],
    });
  } catch (err) {
    console.error('Error fetching projects:', err.message);
    return res.json({
      success: true,
      projects: [],
    });
  }
});

module.exports = router;
