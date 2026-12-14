const fs = require("node:fs");
const path = require("node:path");

const SECRET_ENV_KEYS = new Set([
  "GEMINI_API_KEY",
  "OPENAI_API_KEY",
  "GRAFT_PROJECT_KEY",
  "GC_PROJECT_KEY",
]);

/**
 * Loads environment variables from a .env file without overriding existing
 * process.env values and without printing any secret values.
 * @param {string} [envFilePath]
 */
function loadEnv(envFilePath) {
  const targetPath =
    envFilePath || path.resolve(__dirname, "..", "..", ".env");

  if (!fs.existsSync(targetPath)) {
    return;
  }

  const content = fs.readFileSync(targetPath, "utf8");
  const lines = content.split(/\r?\n/);

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) {
      continue;
    }

    const eqIndex = line.indexOf("=");
    if (eqIndex <= 0) {
      continue;
    }

    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();

    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

/**
 * Resolves the MCP endpoint URL from .env (MCP_SERVER_URL) or mcp.json.
 * @returns {{ url: string, serverName: string, configPath: string }}
 */
function resolveMcpEndpoint() {
  loadEnv();
  const projectRoot = path.resolve(__dirname, "..", "..");
  const configPath = path.resolve(
    projectRoot,
    process.env.MCP_CONFIG_PATH || "./mcp.json"
  );
  const serverName = process.env.MCP_SERVER_NAME || "graftcode-energy-service";

  let configUrl = "";
  if (fs.existsSync(configPath)) {
    const parsed = JSON.parse(fs.readFileSync(configPath, "utf8"));
    const servers = parsed && parsed.mcpServers ? parsed.mcpServers : {};
    const entry = servers[serverName] || Object.values(servers)[0];
    if (entry && typeof entry.url === "string") {
      configUrl = entry.url.trim();
    }
  }

  const envUrl = (process.env.MCP_SERVER_URL || "").trim();
  const url = envUrl || configUrl || "http://localhost:8080/mcp";

  return { url, serverName, configPath };
}

/**
 * Redacts configured secret values from any diagnostic string before logging.
 * @param {string} text
 * @returns {string}
 */
function redactSecrets(text) {
  let safe = String(text || "");
  for (const key of SECRET_ENV_KEYS) {
    const secret = process.env[key];
    if (secret && secret.trim().length > 0) {
      safe = safe.split(secret).join("[REDACTED]");
    }
  }
  return safe;
}

/**
 * Validates GRAFT_PROJECT_KEY format (gg v1.5.2 expects `username:token`)
 * without returning or logging the key value.
 * @param {string} [rawKey]
 * @returns {{ present: boolean, validFormat: boolean, reason: string }}
 */
function validateProjectKeyFormat(rawKey = process.env.GRAFT_PROJECT_KEY) {
  const trimmed = typeof rawKey === "string" ? rawKey.trim() : "";
  if (!trimmed) {
    return {
      present: false,
      validFormat: false,
      reason: "GRAFT_PROJECT_KEY is empty; Gateway will use an ephemeral registry GUID.",
    };
  }
  const colonIdx = trimmed.indexOf(":");
  const username = colonIdx > 0 ? trimmed.slice(0, colonIdx).trim() : "";
  const token = colonIdx > 0 ? trimmed.slice(colonIdx + 1) : "";
  const hasColonPair =
    username.length > 0 && token.length > 0 && !/\s/.test(token);
  if (!hasColonPair) {
    return {
      present: true,
      validFormat: false,
      reason:
        "GRAFT_PROJECT_KEY does not match expected `username:token` format required by gg v1.5.2.",
    };
  }
  return {
    present: true,
    validFormat: true,
    reason: "GRAFT_PROJECT_KEY matches `username:token` format.",
  };
}

module.exports = {
  loadEnv,
  resolveMcpEndpoint,
  redactSecrets,
  validateProjectKeyFormat,
};
