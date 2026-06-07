const pool = require('../db');
const { execSync } = require('child_process');

async function syncK8sStatus() {
  try {
    console.log('🔄 Syncing Kubernetes statuses...');

    const result = await pool.query(
      'SELECT id, name, env, k8s_name FROM projects'
    );

    for (const project of result.rows) {
      const { id, name, env, k8s_name } = project;

      let status = 'Deploying';
      let error_reason = null;

      try {
        const output = execSync(
          `kubectl get pods -n ${env} -l app.kubernetes.io/instance=${k8s_name || name + '-' + env} --no-headers`,
          { encoding: 'utf8' }
        ).trim();

        if (!output) {
          status = 'Pending';
        }
        else if (output.includes('Running') && output.includes('1/1')) {
          status = 'Running';
        }
        else if (output.includes('CrashLoopBackOff')) {
          status = 'CrashLoop';

          try {
            const podName = output.split(' ')[0];

            const logs = execSync(
              `kubectl logs ${podName} -n ${env} --tail=10`,
              { encoding: 'utf8' }
            ).trim();

            error_reason = logs.split('\n').slice(-1)[0] || 'CrashLoopBackOff';
          } catch {
            error_reason = 'CrashLoopBackOff';
          }
        }
        else if (output.includes('ImagePullBackOff') || output.includes('ErrImagePull')) {
          status = 'Failed';
          error_reason = 'ImagePullBackOff';
        }

      } catch (err) {
        if (err.message.includes('No resources found')) {
          status = 'Pending';
        } else {
          status = 'Failed';
          error_reason = err.message.substring(0, 100);
        }
      }

      await pool.query(
        'UPDATE projects SET status=$1, error_reason=$2 WHERE id=$3',
        [status, error_reason, id]
      );

      console.log(`✅ ${name} → ${status}${error_reason ? ' (' + error_reason + ')' : ''}`);
    }

    console.log('✅ Sync completed');

  } catch (err) {
    console.error('❌ Kubernetes sync error:', err.message);
  }
}

module.exports = {
  syncK8sStatus
};
