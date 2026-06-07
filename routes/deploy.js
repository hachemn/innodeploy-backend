const express      = require('express');
const router       = express.Router();
const pool         = require('../db');
const auth         = require('../middleware/auth');
const simpleGit    = require('simple-git');
const { execSync } = require('child_process');
const fs           = require('fs');
const path         = require('path');

router.post('/', auth, async (req, res) => {
  const { name, github, type, env, replicas } = req.body;

  if (!name || !github || !type || !env || !replicas) {
    return res.status(400).json({ success: false, message: 'Missing fields' });
  }

  console.log(`📦 New deployment: ${name} → ${env}`);

  let clonePath;
  const gitopsPath = '/home/msi/innodeploy/innodeploy-gitops';
  const dockerUser = process.env.DOCKER_USERNAME || 'nourhenhachem';
  const elb        = process.env.ELB_IP || '192.168.49.2';

  try {

    // =========================
    // 1. Clone repo
    // =========================
    const repoName = github.split('/').pop().replace('.git', '');
    clonePath = `/tmp/${repoName}-${Date.now()}`;
    console.log(`🔍 Cloning ${github}...`);
    const clonePromise = simpleGit().clone(github, clonePath, ['--depth', '1']);
    const timeoutPromise = new Promise((_, reject) =>
      setTimeout(() => reject(new Error('Clone timeout')), 5 * 60 * 1000)
    );
    await Promise.race([clonePromise, timeoutPromise]);
    console.log(`✅ Repo cloned`);

    // =========================
    // 2. Detect stack
    // =========================
    let detectedType = 'unknown';
    if (fs.existsSync(`${clonePath}/package.json`))     detectedType = 'nodejs';
    if (fs.existsSync(`${clonePath}/requirements.txt`)) detectedType = 'python';
    if (fs.existsSync(`${clonePath}/index.html`) && detectedType === 'unknown') detectedType = 'react';
    const portMap = { nodejs: 3000, python: 5000, react: 80, unknown: 3000 };
    const appPort = portMap[detectedType] || 3000;
    console.log(`📦 Stack detected: ${detectedType} → port ${appPort}`);

    // =========================
    // 3. AUTO-FIX Node.js apps
    // =========================
    if (detectedType === 'nodejs' && fs.existsSync(`${clonePath}/package.json`)) {
      const pkg = JSON.parse(fs.readFileSync(`${clonePath}/package.json`, 'utf8'));
      let modified = false;

      // Fix 1: Remove engines restriction (ex: strapi node <=14)
      if (pkg.engines) {
        delete pkg.engines;
        console.log('✅ Removed engines restriction');
        modified = true;
      }

      // Fix 2: Add start command if missing
      const scripts = pkg.scripts || {};
      if (!scripts.start) {
        console.log('⚙️ No start command - auto-fixing...');

        // Install serve for static/build apps
        try {
          execSync(`cd ${clonePath} && npm install serve --save --silent`, { stdio: 'pipe' });
        } catch(e) {}

        if (scripts.build) {
          // Vue.js / React → build then serve
          pkg.scripts = pkg.scripts || {};
          pkg.scripts.start = `serve -s dist -l ${appPort}`;
          console.log(`✅ Added: serve -s dist -l ${appPort}`);
        } else {
          // Find entry point
          const entries = ['server.js', 'app.js', 'index.js', 'main.js', 'src/index.js'];
          let entry = null;
          for (const e of entries) {
            if (fs.existsSync(`${clonePath}/${e}`)) { entry = e; break; }
          }
          pkg.scripts = pkg.scripts || {};
          pkg.scripts.start = entry ? `node ${entry}` : `serve -s . -l ${appPort}`;
          console.log(`✅ Added: ${pkg.scripts.start}`);
        }
        modified = true;
      }

      if (modified) {
        fs.writeFileSync(`${clonePath}/package.json`, JSON.stringify(pkg, null, 2));
        console.log('✅ package.json updated');
      }
    }

    // =========================
    // 4. AUTO-FIX Python apps
    // =========================
    if (detectedType === 'python') {
      if (!fs.existsSync(`${clonePath}/Procfile`)) {
        const entries = ['app.py', 'main.py', 'server.py', 'run.py', 'manage.py', 'wsgi.py'];
        let entry = null;
        for (const e of entries) {
          if (fs.existsSync(`${clonePath}/${e}`)) { entry = e; break; }
        }
        if (entry) {
          const cmd = entry === 'manage.py'
            ? `gunicorn --bind 0.0.0.0:${appPort} wsgi:application`
            : `python ${entry}`;
          fs.writeFileSync(`${clonePath}/Procfile`, `web: ${cmd}`);
          console.log(`✅ Created Procfile: ${cmd}`);
        }
      }

      // Fix requirements.txt if Flask missing
      if (fs.existsSync(`${clonePath}/requirements.txt`)) {
        let reqs = fs.readFileSync(`${clonePath}/requirements.txt`, 'utf8');
        if (!reqs.includes('flask') && !reqs.includes('Flask') &&
            !reqs.includes('django') && !reqs.includes('Django')) {
          reqs += '\nflask\ngunicorn\n';
          fs.writeFileSync(`${clonePath}/requirements.txt`, reqs);
          console.log('✅ Added flask + gunicorn to requirements.txt');
        }
      }
    }

    // =========================
    // 4.5 Fix npm peer deps via nixpacks.toml
    // =========================
    if (detectedType === 'nodejs') {
      const nixpacksToml = `[phases.install]
cmds = ["npm install --legacy-peer-deps"]
`;
      fs.writeFileSync(`${clonePath}/nixpacks.toml`, nixpacksToml);
      console.log('✅ Created nixpacks.toml with legacy-peer-deps');
    }

    // =========================
    // 5. Nixpacks build
    // =========================
    console.log(`⚙️ Building with Nixpacks...`);
    const k8sName   = `${name}-dev`;
    const imageTag  = `${dockerUser}/${k8sName}:latest`;
    execSync(
      `nixpacks build ${clonePath} --name ${k8sName} --tag ${imageTag}`,
      { stdio: 'inherit' }
    );
    console.log(`✅ Image built`);

    // =========================
    // 6. Docker push
    // =========================
    console.log(`🚀 Pushing to DockerHub...`);
    execSync(`docker push ${imageTag}`, { stdio: 'inherit' });
    console.log(`✅ Image pushed`);

    // =========================
    // 7. Trivy security scan
    // =========================
    console.log(`🔍 Trivy security scan...`);
    try {
      execSync(
        `trivy image --exit-code 1 --severity CRITICAL --no-progress ${imageTag}`,
        { stdio: 'inherit' }
      );
      console.log(`✅ Trivy scan OK - no critical vulnerabilities`);
    } catch (err) {
      throw new Error('Deployment blocked: critical vulnerability detected by Trivy!');
    }

    // =========================
    // 8. Generate values.yaml
    // =========================
    const appPath = path.join(gitopsPath, 'apps', 'clients', k8sName);
    fs.mkdirSync(appPath, { recursive: true });
    const host = `${k8sName}.${elb}.nip.io`;

    const valuesYaml = `replicaCount: ${replicas}
image:
  repository: ${dockerUser}/${k8sName}
  tag: latest
  pullPolicy: IfNotPresent
service:
  type: ClusterIP
  port: 80
container:
  port: ${appPort}
ingress:
  enabled: true
  className: nginx
  hosts:
    - host: ${host}
      paths:
        - path: /
          pathType: Prefix
  tls:
    - secretName: ${k8sName}-tls
      hosts:
        - ${host}
`;
    fs.writeFileSync(path.join(appPath, 'values.yaml'), valuesYaml);
    console.log(`✅ values.yaml generated`);

    // =========================
    // 9. Generate application.yaml
    // =========================
    const applicationYaml = `apiVersion: argoproj.io/v1alpha1
kind: Application
metadata:
  name: ${k8sName}
  namespace: argocd
spec:
  project: default
  source:
    repoURL: https://github.com/hachemn/innodeploy-gitops.git
    targetRevision: HEAD
    path: helm/innodeploy-chart
    helm:
      valueFiles:
        - ../../apps/clients/${k8sName}/values.yaml
  destination:
    server: https://kubernetes.default.svc
    namespace: ${env}
  syncPolicy:
    automated:
      prune: true
      selfHeal: true
    syncOptions:
      - CreateNamespace=true
`;
    fs.writeFileSync(path.join(appPath, 'application.yaml'), applicationYaml);
    console.log(`✅ application.yaml generated`);

    // =========================
    // 10. Git push GitOps
    // =========================
    console.log(`📤 Pushing to GitOps repo...`);
    const githubToken = process.env.GITHUB_TOKEN;
    execSync(`cd ${gitopsPath} && git add .`);
    execSync(`cd ${gitopsPath} && git commit -m "deploy ${k8sName}" || true`);
    execSync(`cd ${gitopsPath} && git remote set-url origin https://${githubToken}@github.com/hachemn/innodeploy-gitops.git`);
    execSync(`cd ${gitopsPath} && GIT_TERMINAL_PROMPT=0 git push origin main`);
    console.log(`✅ GitOps updated`);

    // =========================
    // 11. kubectl apply ArgoCD
    // =========================
    try {
      execSync(`kubectl apply --validate=false -f ${appPath}/application.yaml`);
      console.log(`✅ ArgoCD application applied`);
    } catch(e) {
      console.log(`⚠️ kubectl apply failed: ${e.message}`);
    }

    // =========================
    // 12. Save to PostgreSQL
    // =========================
    const url = `https://${host}`;
    await pool.query(
      `INSERT INTO projects (name, github, type, env, replicas, status, url, image, user_id, k8s_name)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [name, github, detectedType, env, parseInt(replicas), 'Deploying', url, imageTag, req.user.id, k8sName]
    );
    console.log(`✅ Saved to database`);

    // =========================
    // 13. Cleanup
    // =========================
    fs.rmSync(clonePath, { recursive: true, force: true });

    res.json({
      success: true,
      message: `Deployment of ${name} triggered successfully`,
      details: { name, github, type: detectedType, env, replicas, url, image: imageTag }
    });

  } catch (error) {
    if (clonePath && fs.existsSync(clonePath)) {
      fs.rmSync(clonePath, { recursive: true, force: true });
    }
    console.error('❌ Deployment Error:', error.message);

    // Save failed deployment to DB
    try {
      const url = `https://${name}-dev.${elb}.nip.io`;
      await pool.query(
        `INSERT INTO projects (name, github, type, env, replicas, status, url, user_id, error_reason)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [name, github, type, env, parseInt(replicas), 'Failed', url, req.user?.id, error.message.substring(0, 200)]
      );
    } catch(dbErr) {}

    // Better error messages
let userMessage = error.message;
if (error.message.includes('duplicate key') || error.message.includes('unique_project_env')) {
  userMessage = `Project '${name}' already exists in environment '${env}'. Please use a different name.`;
}
res.status(500).json({ success: false, message: userMessage });
  }
});

module.exports = router;
