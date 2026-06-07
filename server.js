const express = require('express');
const cors    = require('cors');
const path    = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env.local') });

const deployRoutes   = require('./routes/deploy');
const projectRoutes  = require('./routes/projects');
const generateRoutes = require('./routes/generate');
const authRoutes     = require('./routes/auth');

const syncK8sStatus = require('./jobs/statusSync.job');

const app  = express();
const PORT = process.env.PORT || 5000;

app.use(cors({
  origin: 'http://localhost:3000',
  methods: ['GET', 'POST', 'PUT', 'DELETE'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));

app.use(express.json());

app.get('/', (req, res) => {
  res.json({ status: 'ok', message: 'InnoDeploy Backend running', version: '1.0.0' });
});

app.use('/api/deploy', deployRoutes);
app.use('/api/projects', projectRoutes);
app.use('/api/generate-dockerfile', generateRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/metrics',              require('./routes/metrics'));

app.get('/health', (req, res) => {
  res.json({ status: 'ok', message: 'InnoDeploy Backend running' });
});

// 🚀 START Kubernetes sync properly
syncK8sStatus(); // initial run
setInterval(syncK8sStatus, 30000); // every 30s

app.listen(PORT, '0.0.0.0', () => {
  console.log(`🚀 InnoDeploy Backend running on port ${PORT}`);
});

// error handling
process.on('uncaughtException', (err) => {
  console.error('❌ Uncaught Exception:', err);
});

process.on('unhandledRejection', (reason, promise) => {
  console.error('❌ Unhandled Rejection at:', promise, 'reason:', reason);
});