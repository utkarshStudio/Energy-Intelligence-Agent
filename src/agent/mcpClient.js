const { resolveMcpEndpoint, redactSecrets } = require("../config/env");

/**
 * Lightweight MCP Streamable HTTP client for GraftCode Gateway (/mcp).
 * Discovers and invokes backend methods exposed automatically by `gg`
 * without custom REST wrappers or manual tool server glue code.
 */
class GraftMcpClient {
  /**
   * @param {object} [options]
   * @param {string} [options.url]
   * @param {string} [options.clientName]
   * @param {string} [options.clientVersion]
   * @param {typeof fetch} [options.fetchImpl]
   */
  constructor(options = {}) {
    const resolved = resolveMcpEndpoint();
    this.url = options.url || resolved.url;
    this.serverName = resolved.serverName;
    this.configPath = resolved.configPath;
    this.clientName = options.clientName || "graftcode-energy-agent";
    this.clientVersion = options.clientVersion || "1.0.0";
    this.fetchImpl = options.fetchImpl || globalThis.fetch;
    this.sessionId = null;
    this.protocolVersion = null;
    this.serverInfo = null;
    this._requestCounter = 0;
  }

  _nextId() {
    this._requestCounter += 1;
    return this._requestCounter;
  }

  _buildHeaders() {
    const headers = {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
    };
    if (this.sessionId) {
      headers["Mcp-Session-Id"] = this.sessionId;
    }
    return headers;
  }

  async _parseResponse(res) {
    const contentType = (res.headers.get("content-type") || "").toLowerCase();
    const rawText = await res.text();

    if (!res.ok) {
      throw new Error(
        `MCP HTTP ${res.status} from ${this.url}: ${redactSecrets(rawText)}`
      );
    }

    if (!rawText.trim()) {
      return null;
    }

    if (contentType.includes("text/event-stream")) {
      const dataLines = rawText
        .split(/\r?\n/)
        .filter((line) => line.startsWith("data:"))
        .map((line) => line.slice(5).trim())
        .filter(Boolean);
      if (dataLines.length === 0) {
        return null;
      }
      return JSON.parse(dataLines[dataLines.length - 1]);
    }

    return JSON.parse(rawText);
  }

  async _rpc(method, params = {}) {
    const payload = {
      jsonrpc: "2.0",
      id: this._nextId(),
      method,
      params,
    };

    const res = await this.fetchImpl(this.url, {
      method: "POST",
      headers: this._buildHeaders(),
      body: JSON.stringify(payload),
    });

    const sid = res.headers.get("mcp-session-id");
    if (sid) {
      this.sessionId = sid;
    }

    const body = await this._parseResponse(res);
    if (body && body.error) {
      throw new Error(
        `MCP RPC error (${body.error.code}): ${body.error.message}`
      );
    }
    return body ? body.result : null;
  }

  async _notify(method, params) {
    const payload = params
      ? { jsonrpc: "2.0", method, params }
      : { jsonrpc: "2.0", method };

    const res = await this.fetchImpl(this.url, {
      method: "POST",
      headers: this._buildHeaders(),
      body: JSON.stringify(payload),
    });

    if (!res.ok && res.status !== 202 && res.status !== 204) {
      const errText = await res.text();
      throw new Error(
        `MCP notification ${method} failed (${res.status}): ${redactSecrets(errText)}`
      );
    }
  }

  /**
   * Checks GraftCode Gateway readiness (/npm and /libraries) on the same host/port.
   * @returns {Promise<{ origin: string, npmCommand: string, libraryName: string, typeNames: string[] }>}
   */
  async checkGatewayHealth() {
    const origin = new URL(this.url).origin;

    const npmRes = await this.fetchImpl(`${origin}/npm`);
    if (!npmRes.ok) {
      throw new Error(`Gateway /npm returned HTTP ${npmRes.status}`);
    }
    const npmCommand = (await npmRes.text()).trim();

    const libRes = await this.fetchImpl(`${origin}/libraries`);
    if (!libRes.ok) {
      throw new Error(`Gateway /libraries returned HTTP ${libRes.status}`);
    }
    const libraries = await libRes.json();
    const firstLib = Array.isArray(libraries) && libraries[0] ? libraries[0] : null;
    const libraryName =
      firstLib && Array.isArray(firstLib.payload) ? firstLib.payload[1] : "unknown";
    const typeNames =
      firstLib && Array.isArray(firstLib.payload)
        ? firstLib.payload
            .filter((item) => item && item.unifiedGraftModelType === "TYPE_DEF")
            .map((item) => item.payload[1])
        : [];

    return { origin, npmCommand, libraryName, typeNames };
  }

  /**
   * Initializes an MCP session with GraftCode Gateway.
   */
  async initialize() {
    const result = await this._rpc("initialize", {
      protocolVersion: "2025-03-26",
      capabilities: {},
      clientInfo: {
        name: this.clientName,
        version: this.clientVersion,
      },
    });

    this.protocolVersion = result?.protocolVersion || "unknown";
    this.serverInfo = result?.serverInfo || {};
    await this._notify("notifications/initialized");

    return {
      sessionId: this.sessionId,
      protocolVersion: this.protocolVersion,
      serverInfo: this.serverInfo,
      capabilities: result?.capabilities || {},
    };
  }

  /**
   * Discovers all exposed backend methods via MCP tools/list.
   * @returns {Promise<Array<{ name: string, title?: string, description?: string, inputSchema?: object, outputSchema?: object }>>}
   */
  async listTools() {
    if (!this.sessionId) {
      await this.initialize();
    }
    const result = await this._rpc("tools/list", {});
    return Array.isArray(result?.tools) ? result.tools : [];
  }

  /**
   * Invokes an exposed backend method via MCP tools/call.
   * @param {string} name
   * @param {Record<string, unknown>} [args]
   */
  async callTool(name, args = {}) {
    if (!this.sessionId) {
      await this.initialize();
    }
    const result = await this._rpc("tools/call", {
      name,
      arguments: args,
    });

    const rawText =
      result?.content && Array.isArray(result.content) && result.content[0]
        ? result.content[0].text
        : "";
    const isError = Boolean(result?.isError);

    let parsed = rawText;
    if (!isError && typeof rawText === "string") {
      try {
        const firstPass = JSON.parse(rawText);
        if (typeof firstPass === "string") {
          try {
            parsed = JSON.parse(firstPass);
          } catch {
            parsed = firstPass;
          }
        } else {
          parsed = firstPass;
        }
      } catch {
        parsed = rawText;
      }
    }

    return {
      toolName: name,
      arguments: args,
      isError,
      rawText,
      data: parsed,
      structuredContent: result?.structuredContent,
    };
  }
}

module.exports = { GraftMcpClient };
