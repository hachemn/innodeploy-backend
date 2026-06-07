const express = require('express');
const router = express.Router();

const generateController = require('../controllers/generate.controller');

// POST /api/generate-dockerfile
router.post('/', generateController.generateDockerfile);

module.exports = router;