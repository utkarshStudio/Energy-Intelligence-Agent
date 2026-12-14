const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { EnergyIntelligenceAgent } = require("../agent/energyAgent");
const {
  loadEnv,
  redactSecrets,
  validateProjectKeyFormat,
} = require("../config/env");

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
};

function isTransportError(err) {
  const msg = String(err?.message || "");
  return /fetch failed|ECONNREFUSED|ECONNRESET|ETIMEDOUT|ENOTFOUND|MCP HTTP 5\d\d/i.test(
    msg
  );
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(body);
}

function readJsonBody(req, maxBytes = 256 * 1024) {
  return new Promise((resolve, reject) => {
    let total = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error("Request body too large."));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8").trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error("Invalid JSON request body."));
      }
    });
    req.on("error", (err) => reject(err));
  });
}

/**
 * Creates the Energy Intelligence dashboard HTTP server wired directly to
 * EnergyIntelligenceAgent and GraftMcpClient (no duplicate business logic).
 * @param {object} [options]
 * @param {EnergyIntelligenceAgent} [options.agent]
 * @param {string} [options.publicDir]
 */
function createAgentServer(options = {}) {
  loadEnv();
  const agent = options.agent || new EnergyIntelligenceAgent();
  const publicDir =
    options.publicDir || path.resolve(__dirname, "..", "..", "public");

  const server = http.createServer(async (req, res) => {
    try {
      const reqUrl = new URL(req.url || "/", "http://localhost");
      const pathname = reqUrl.pathname;

      if (req.method === "GET" && pathname === "/api/agent/status") {
        const connection = await agent.connect();
        let gatewayHealth = null;
        try {
          gatewayHealth = await agent.mcpClient.checkGatewayHealth();
        } catch {
          gatewayHealth = null;
        }
        const mode = agent._resolveProviderMode();
        const projectKeyStatus = validateProjectKeyFormat();

        sendJson(res, 200, {
          connected: true,
          mcpUrl: connection.mcpUrl,
          mode,
          model:
            mode === "gemini"
              ? (process.env.GEMINI_MODEL || "gemini-2.5-flash").trim()
              : mode === "openai"
              ? (process.env.OPENAI_MODEL || "gpt-4o-mini").trim()
              : "local-planner",
          discoveredTools: connection.discoveredTools,
          gateway: gatewayHealth
            ? {
                libraryName: gatewayHealth.libraryName,
                typeNames: gatewayHealth.typeNames,
              }
            : null,
          projectKeyConfigured: projectKeyStatus.present,
          projectKeyValidFormat: projectKeyStatus.validFormat,
          checkedAt: new Date().toISOString(),
        });
        return;
      }

      if (req.method === "POST" && pathname === "/api/agent/ask") {
        const body = await readJsonBody(req);
        const query = typeof body.query === "string" ? body.query.trim() : "";
        if (!query) {
          sendJson(res, 400, { error: "Please enter a non-empty question." });
          return;
        }

        let result;
        try {
          result = await agent.ask(query);
        } catch (err) {
          if (isTransportError(err)) {
            agent.connected = false;
            agent.mcpClient.sessionId = null;
            sendJson(res, 503, {
              offline: true,
              error: redactSecrets(
                "GraftCode Gateway is unreachable. Start it with `npm run graft:host` and retry."
              ),
            });
            return;
          }
          throw err;
        }

        sendJson(res, 200, {
          mode: result.mode,
          model: result.model || null,
          query: result.query,
          answer: result.answer,
          toolCalls: (result.toolCalls || []).map((tc) => ({
            toolName: tc.toolName,
            arguments: tc.arguments,
            isError: tc.isError,
            data: tc.data,
          })),
        });
        return;
      }

      if (req.method === "POST" && pathname === "/api/agent/tool") {
        const body = await readJsonBody(req);
        const toolName =
          typeof body.toolName === "string" ? body.toolName.trim() : "";
        const args =
          body.arguments && typeof body.arguments === "object"
            ? body.arguments
            : {};

        if (!toolName) {
          sendJson(res, 400, { error: "toolName is required." });
          return;
        }

        if (!agent.connected) {
          await agent.connect();
        }
        agent._requireTool(toolName);

        let result;
        try {
          result = await agent.mcpClient.callTool(toolName, args);
        } catch (err) {
          // If Gateway restarted with a new session, reconnect once and retry
          try {
            agent.connected = false;
            agent.mcpClient.sessionId = null;
            await agent.connect();
            agent._requireTool(toolName);
            result = await agent.mcpClient.callTool(toolName, args);
          } catch (retryErr) {
            if (isTransportError(retryErr)) {
              agent.connected = false;
              agent.mcpClient.sessionId = null;
              sendJson(res, 503, {
                offline: true,
                error: redactSecrets(
                  "GraftCode Gateway is unreachable. Start it with `npm run graft:host` and retry."
                ),
              });
              return;
            }
            throw retryErr;
          }
        }

        sendJson(res, result.isError ? 400 : 200, {
          toolName: result.toolName,
          arguments: result.arguments,
          isError: result.isError,
          data: result.data,
          rawText: result.rawText,
        });
        return;
      }

      if (req.method === "GET") {
        const safePath =
          pathname === "/" ? "/index.html" : path.posix.normalize(pathname);
        if (safePath.includes("..")) {
          sendJson(res, 403, { error: "Forbidden." });
          return;
        }
        const filePath = path.join(publicDir, safePath.slice(1));
        if (!filePath.startsWith(publicDir) || !fs.existsSync(filePath)) {
          sendJson(res, 404, { error: "Not found." });
          return;
        }
        const ext = path.extname(filePath).toLowerCase();
        res.writeHead(200, {
          "Content-Type": MIME_TYPES[ext] || "application/octet-stream",
        });
        fs.createReadStream(filePath).pipe(res);
        return;
      }

      sendJson(res, 405, { error: "Method not allowed." });
    } catch (err) {
      const offline = isTransportError(err);
      sendJson(res, offline ? 503 : 500, {
        offline,
        error: redactSecrets(err.message || "Unexpected server error."),
      });
    }
  });

  return { server, agent };
}

if (require.main === module) {
  loadEnv();
  const port = Number(process.env.WEB_PORT || 3000);
  const { server } = createAgentServer();
  server.listen(port, () => {
    console.log(
      `Energy Intelligence Dashboard listening at http://localhost:${port}`
    );
  });
}

module.exports = { createAgentServer };
