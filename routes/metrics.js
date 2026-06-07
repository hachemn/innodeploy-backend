const express = require('express');
const router  = express.Router();
const auth    = require('../middleware/auth');
const axios   = require('axios');

const PROMETHEUS = 'http://localhost:9090';

router.get('/cluster', auth, async (req, res) => {
  try {
    const [cpuRes, memRes, podsRes] = await Promise.all([
      axios.get(`${PROMETHEUS}/api/v1/query?query=${encodeURIComponent('sum(rate(container_cpu_usage_seconds_total[5m]))*100')}`),
      axios.get(`${PROMETHEUS}/api/v1/query?query=${encodeURIComponent('100 * sum(container_memory_working_set_bytes) / sum(machine_memory_bytes)')}`),
      axios.get(`${PROMETHEUS}/api/v1/query?query=${encodeURIComponent('count(kube_pod_info{namespace="dev"})')}`)
    ]);
    const cpu  = parseFloat(cpuRes.data?.data?.result?.[0]?.value?.[1] || 0).toFixed(1);
    const mem  = parseFloat(memRes.data?.data?.result?.[0]?.value?.[1] || 0).toFixed(1);
    const pods = parseInt(podsRes.data?.data?.result?.[0]?.value?.[1] || 0);
    res.json({ success: true, cpu, mem, pods });
  } catch (err) {
    res.json({ success: true, cpu: '0', mem: '0', pods: 0 });
  }
});

router.get('/:name', auth, async (req, res) => {
  const { name } = req.params;
  try {
    const [cpuRes, memRes] = await Promise.all([
      axios.get(`${PROMETHEUS}/api/v1/query?query=${encodeURIComponent(`sum(rate(container_cpu_usage_seconds_total{pod=~"${name}.*",namespace="dev"}[5m]))*100`)}`),
      axios.get(`${PROMETHEUS}/api/v1/query?query=${encodeURIComponent(`sum(container_memory_usage_bytes{pod=~"${name}.*",namespace="dev"})`)}`)
    ]);
    const cpu  = parseFloat(cpuRes.data?.data?.result?.[0]?.value?.[1] || 0).toFixed(2);
    const memB = parseInt(memRes.data?.data?.result?.[0]?.value?.[1] || 0);
    const mem  = (memB / 1024 / 1024).toFixed(1) + ' MB';
    res.json({ success: true, cpu: cpu + '%', mem });
  } catch (err) {
    res.json({ success: true, cpu: '0%', mem: '0 MB' });
  }
});

module.exports = router;
