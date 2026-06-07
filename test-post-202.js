#!/usr/bin/env node
const http = require('http');
const jwt = require('jsonwebtoken');

const token = jwt.sign({ id: 8 }, 'innodeploy-secret-2026');

const data = JSON.stringify({
  name: 'node-test-' + Date.now(),
  github: 'https://github.com/nodejs/node',
  type: 'nodejs',
  env: 'dev',
  replicas: '1'
});

const options = {
  hostname: 'localhost',
  port: 5000,
  path: '/api/deploy',
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'Content-Length': data.length,
    'Authorization': `Bearer ${token}`
  }
};

const req = http.request(options, (res) => {
  console.log(`✅ Status Code: ${res.statusCode}`);
  console.log(`✅ Status Message: ${res.statusMessage}`);
  
  let body = '';
  res.on('data', chunk => body += chunk);
  res.on('end', () => {
    console.log('\nResponse Body:');
    try {
      console.log(JSON.stringify(JSON.parse(body), null, 2));
    } catch (e) {
      console.log(body);
    }
  });
});

req.on('error', (err) => {
  console.error('❌ Error:', err.message);
});

console.log('📤 Sending POST /api/deploy...');
req.write(data);
req.end();
