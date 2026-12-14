const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");
const {
  loadEnv,
  redactSecrets,
  validateProjectKeyFormat,
} = require("../src/config/env");

function resolveGatewayBinary(rootDir) {
  const localExe = path.join(
    rootDir,
    process.platform === "win32" ? "gg.exe" : "gg"
  );
  if (fs.existsSync(localExe)) {
    return localExe;
  }
  return process.platform === "win32" ? "gg.exe" : "gg";
}

function main() {
  loadEnv();
  const rootDir = path.resolve(__dirname, "..");
  const binary = resolveGatewayBinary(rootDir);

  const wsPort = (process.env.GRAFT_WS_PORT || "8080").trim();
  const httpPort = (process.env.GRAFT_HTTP_PORT || "8081").trim();
  const gatewayName = (process.env.GRAFT_GATEWAY_NAME || "").trim();
  const corsOrigins = (process.env.GRAFT_CORS_ORIGINS || "*").trim();
  const rawProjectKey = (
    process.env.GRAFT_PROJECT_KEY ||
    process.env.GC_PROJECT_KEY ||
    ""
  ).trim();

  const args = [
    "--runtime",
    "nodejs",
    "--modules",
    ".",
    "--port",
    wsPort,
    "--httpPort",
    httpPort,
    "--corsAllowedOrigins",
    corsOrigins,
  ];

  if (gatewayName) {
    args.push("--gatewayName", gatewayName);
  }

  const keyCheck = validateProjectKeyFormat(rawProjectKey);
  if (keyCheck.present && keyCheck.validFormat) {
    args.push("--projectKey", rawProjectKey);
    console.log(
      `[Gateway] Starting GraftCode Gateway with configured GRAFT_PROJECT_KEY on WS port ${wsPort}, HTTP/MCP port ${httpPort}.`
    );
  } else {
    if (keyCheck.present && !keyCheck.validFormat) {
      console.warn(
        `[Gateway] Warning: ${keyCheck.reason} Starting standalone Gateway without --projectKey.`
      );
    } else {
      console.log(
        `[Gateway] Starting standalone GraftCode Gateway on WS port ${wsPort}, HTTP/MCP port ${httpPort}.`
      );
    }
  }

  const child = spawn(binary, args, {
    cwd: rootDir,
    stdio: ["ignore", "pipe", "pipe"],
  });

  child.stdout.on("data", (chunk) => {
    process.stdout.write(redactSecrets(chunk.toString("utf8")));
  });

  child.stderr.on("data", (chunk) => {
    process.stderr.write(redactSecrets(chunk.toString("utf8")));
  });

  child.on("error", (err) => {
    console.error(
      `[Gateway] Failed to start ${binary}: ${redactSecrets(err.message)}`
    );
    process.exit(1);
  });

  child.on("exit", (code) => {
    process.exit(code ?? 0);
  });
}

main();
