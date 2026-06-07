const simpleGit = require('simple-git');
const { execSync } = require('child_process');
const fs = require('fs');

exports.generateDockerfile = async (req, res) => {
  const { github, name } = req.body;

  if (!github) {
    return res.status(400).json({
      success: false,
      message: "GitHub URL is required"
    });
  }

  const repoName = name || github.split('/').pop().replace('.git', '');
  const clonePath = `/tmp/innodeploy-${repoName}-${Date.now()}`;

  try {
    console.log("🔍 Cloning repo:", github);
    await simpleGit().clone(github, clonePath);
    console.log("✅ Repo cloned");

    const output = execSync(
      `nixpacks build ${clonePath} --dockerfile`,
      { encoding: 'utf8' }
    );
    console.log("✅ Nixpacks executed");

    let type = "unknown";
    if (output.includes("node") || output.includes("npm")) type = "nodejs";
    if (output.includes("python") || output.includes("pip")) type = "python";
    if (output.includes("react") || output.includes("vite")) type = "react";

    fs.rmSync(clonePath, { recursive: true, force: true });

    return res.json({
      success: true,
      message: "Dockerfile generated successfully",
      type
    });

  } catch (error) {
    console.error("❌ Error:", error);
    return res.status(500).json({
      success: false,
      message: error.message
    });
  }
};
