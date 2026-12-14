const {
  GoogleGenAI,
  Type,
  createUserContent,
  createModelContent,
  createPartFromFunctionResponse,
} = require("@google/genai");
const { loadEnv, redactSecrets } = require("../config/env");
const { GraftMcpClient } = require("./mcpClient");

const REGION_ALIASES = [
  { pattern: /\b(us[\s_-]?east|new york|nyc|east coast|virginia|boston)\b/i, code: "US-EAST" },
  { pattern: /\b(us[\s_-]?west|california|san francisco|la|seattle|west coast)\b/i, code: "US-WEST" },
  { pattern: /\b(eu[\s_-]?central|europe|germany|berlin|frankfurt|france|paris|eu)\b/i, code: "EU-CENTRAL" },
  { pattern: /\b(uk|united kingdom|britain|london|england)\b/i, code: "UK" },
  { pattern: /\b(in[\s_-]?west|india|mumbai|pune|maharashtra|delhi|bangalore)\b/i, code: "IN-WEST" },
  { pattern: /\b(global|world|default)\b/i, code: "GLOBAL" },
];

/**
 * AI-powered Energy Intelligence Agent connected to GraftCode Gateway over MCP.
 * Dynamically discovers backend methods via MCP `tools/list` and executes them
 * via `tools/call` using either an LLM provider from `.env` or the built-in
 * natural-language MCP planner when no external LLM key is configured.
 */
class EnergyIntelligenceAgent {
  /**
   * @param {object} [options]
   * @param {GraftMcpClient} [options.mcpClient]
   * @param {string} [options.provider] "auto" | "gemini" | "openai" | "local"
   * @param {typeof fetch} [options.fetchImpl]
   * @param {object} [options.geminiClient] Optional injected GoogleGenAI-compatible client for testing
   */
  constructor(options = {}) {
    loadEnv();
    this.mcpClient = options.mcpClient || new GraftMcpClient();
    this.provider = (
      options.provider ||
      process.env.AGENT_PROVIDER ||
      "auto"
    ).toLowerCase();
    this.fetchImpl = options.fetchImpl || globalThis.fetch;
    this.geminiClient = options.geminiClient || null;
    this.tools = [];
    this.connected = false;
  }

  /**
   * Connects to GraftCode Gateway's MCP server and discovers available tools.
   */
  async connect() {
    const session = await this.mcpClient.initialize();
    this.tools = await this.mcpClient.listTools();
    this.connected = true;
    return {
      mcpUrl: this.mcpClient.url,
      session,
      discoveredTools: this.tools.map((t) => ({
        name: t.name,
        description: t.description || "",
        parameters: Object.keys(t.inputSchema?.properties || {}),
      })),
    };
  }

  _requireTool(name) {
    const found = this.tools.find((t) => t.name === name);
    if (!found) {
      throw new Error(
        `Required MCP tool "${name}" was not discovered on ${this.mcpClient.url}. Available tools: ${this.tools.map((t) => t.name).join(", ")}`
      );
    }
    return found;
  }

  _hasUsableKey(value) {
    if (typeof value !== "string") return false;
    const trimmed = value.trim();
    if (!trimmed) return false;
    return !/^(your[_-].*|placeholder|changeme)$/i.test(trimmed);
  }

  _resolveProviderMode() {
    if (this.provider === "local") return "local";
    if (this.provider === "gemini") {
      if (!this.geminiClient && !this._hasUsableKey(process.env.GEMINI_API_KEY)) {
        throw new Error(
          "AGENT_PROVIDER=gemini requires a valid GEMINI_API_KEY in .env."
        );
      }
      return "gemini";
    }
    if (this.provider === "openai") {
      if (!this._hasUsableKey(process.env.OPENAI_API_KEY)) {
        throw new Error(
          "AGENT_PROVIDER=openai requires a valid OPENAI_API_KEY in .env."
        );
      }
      return "openai";
    }

    if (this.geminiClient || this._hasUsableKey(process.env.GEMINI_API_KEY)) {
      return "gemini";
    }
    if (this._hasUsableKey(process.env.OPENAI_API_KEY)) {
      return "openai";
    }
    return "local";
  }

  /**
   * Answers a natural-language energy query by discovering and invoking
   * GraftCode-hosted MCP tools.
   * @param {string} query
   */
  async ask(query) {
    if (typeof query !== "string" || query.trim() === "") {
      throw new Error("Query must be a non-empty natural-language string.");
    }
    if (!this.connected) {
      await this.connect();
    }

    const mode = this._resolveProviderMode();
    if (mode === "gemini") {
      return this._askWithGemini(query);
    }
    if (mode === "openai") {
      return this._askWithOpenAI(query);
    }
    return this._askWithLocalPlanner(query);
  }

  _toOpenAITools() {
    return this.tools.map((tool) => {
      const properties = {};
      const srcProps = tool.inputSchema?.properties || {};
      for (const [key, schema] of Object.entries(srcProps)) {
        properties[key] = {
          type: "string",
          description: schema.description || `Parameter ${key}`,
        };
      }
      return {
        type: "function",
        function: {
          name: tool.name,
          description: tool.description || tool.title || tool.name,
          parameters: {
            type: "object",
            properties,
            required: tool.inputSchema?.required || [],
          },
        },
      };
    });
  }

  _mapSchemaTypeToGemini(schemaType) {
    if (schemaType === "number") return Type.NUMBER;
    if (schemaType === "integer") return Type.INTEGER;
    if (schemaType === "boolean") return Type.BOOLEAN;
    if (schemaType === "array") return Type.ARRAY;
    if (schemaType === "object") return Type.OBJECT;
    return Type.STRING;
  }

  _toGeminiDeclarations() {
    return this.tools.map((tool) => {
      const properties = {};
      const srcProps = tool.inputSchema?.properties || {};
      for (const [key, schema] of Object.entries(srcProps)) {
        properties[key] = {
          type: this._mapSchemaTypeToGemini(schema?.type),
          description: schema?.description || `Argument ${key}`,
        };
      }
      const outputHint = tool.outputSchema?.description
        ? ` Output shape: ${tool.outputSchema.description}`
        : "";
      return {
        name: tool.name,
        description: `${tool.description || tool.title || tool.name}${outputHint}`,
        parameters: {
          type: Type.OBJECT,
          properties,
          required: tool.inputSchema?.required || [],
        },
      };
    });
  }

  async _askWithGemini(query) {
    const model = (process.env.GEMINI_MODEL || "gemini-2.5-flash").trim();
    const ai =
      this.geminiClient ||
      new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY.trim() });

    const contents = [{ role: "user", parts: [{ text: query }] }];
    const tools = [{ functionDeclarations: this._toGeminiDeclarations() }];
    const toolCalls = [];
    const systemInstruction =
      "You are an Energy Intelligence Agent connected to backend services through GraftCode MCP tools. Always invoke the discovered MCP tools to obtain live backend calculations rather than guessing numbers. Explain insights clearly based strictly on the tool responses.";

    for (let step = 0; step < 6; step += 1) {
      let response;
      try {
        response = await ai.models.generateContent({
          model,
          contents,
          config: {
            systemInstruction,
            tools,
          },
        });
      } catch (err) {
        throw new Error(`Gemini API error: ${redactSecrets(err.message)}`);
      }

      const candidateContent = response?.candidates?.[0]?.content;
      const fnCalls =
        response?.functionCalls && response.functionCalls.length > 0
          ? response.functionCalls
          : (candidateContent?.parts || [])
              .filter((p) => p.functionCall)
              .map((p) => p.functionCall);

      if (!fnCalls || fnCalls.length === 0) {
        const answer = (
          response?.text ||
          (candidateContent?.parts || [])
            .map((p) => p.text || "")
            .join("\n")
        ).trim();

        return {
          mode: "gemini",
          model,
          query,
          toolCalls,
          answer,
        };
      }

      if (candidateContent) {
        contents.push(candidateContent);
      } else {
        contents.push(
          createModelContent(fnCalls.map((fc) => ({ functionCall: fc })))
        );
      }

      if (!this.mcpClient.sessionId) {
        await this.mcpClient.initialize();
      }

      const turnResults = await Promise.all(
        fnCalls.map(async (fnCall) => {
          const { id, name, args } = fnCall;
          this._requireTool(name);
          const mcpResult = await this.mcpClient.callTool(name, args || {});
          const responsePayload = mcpResult.isError
            ? { error: mcpResult.rawText || "MCP tool returned an error" }
            : { result: mcpResult.data };

          const part = id
            ? createPartFromFunctionResponse(id, name, responsePayload)
            : {
                functionResponse: {
                  name,
                  response: responsePayload,
                },
              };

          return { mcpResult, part };
        })
      );

      for (const item of turnResults) {
        toolCalls.push(item.mcpResult);
      }

      contents.push(createUserContent(turnResults.map((item) => item.part)));
    }

    throw new Error("Gemini agent exceeded maximum tool-calling iterations.");
  }

  async _askWithOpenAI(query) {
    const apiKey = process.env.OPENAI_API_KEY.trim();
    const baseUrl = (
      process.env.OPENAI_BASE_URL || "https://api.openai.com/v1"
    ).replace(/\/+$/, "");
    const model = (process.env.OPENAI_MODEL || "gpt-4o-mini").trim();

    const messages = [
      {
        role: "system",
        content:
          "You are the Energy Intelligence Agent connected to GraftCode MCP tools. Use the discovered MCP tools to answer energy pricing, cost, consumption, provider comparison, and savings questions accurately.",
      },
      { role: "user", content: query },
    ];

    const toolCalls = [];

    for (let step = 0; step < 5; step += 1) {
      const res = await this.fetchImpl(`${baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages,
          tools: this._toOpenAITools(),
        }),
      });

      if (!res.ok) {
        const errText = await res.text();
        throw new Error(
          `OpenAI API error (${res.status}): ${redactSecrets(errText)}`
        );
      }

      const payload = await res.json();
      const message = payload?.choices?.[0]?.message;
      const requestedCalls = message?.tool_calls || [];

      if (requestedCalls.length === 0) {
        return {
          mode: "openai",
          query,
          toolCalls,
          answer: (message?.content || "").trim(),
        };
      }

      messages.push(message);

      for (const tc of requestedCalls) {
        const name = tc.function.name;
        this._requireTool(name);
        const args = tc.function.arguments
          ? JSON.parse(tc.function.arguments)
          : {};
        const mcpResult = await this.mcpClient.callTool(name, args);
        toolCalls.push(mcpResult);
        messages.push({
          role: "tool",
          tool_call_id: tc.id,
          content: JSON.stringify(mcpResult.data),
        });
      }
    }

    throw new Error("OpenAI agent exceeded maximum tool-calling iterations.");
  }

  _extractRegion(query) {
    for (const entry of REGION_ALIASES) {
      if (entry.pattern.test(query)) {
        return entry.code;
      }
    }
    return "US-EAST";
  }

  _extractTimeOfUse(query) {
    if (/\boff[\s_-]?peak\b/i.test(query)) return "off_peak";
    if (/\bshoulder\b/i.test(query)) return "shoulder";
    if (/\bpeak\b/i.test(query)) return "peak";
    return "standard";
  }

  _extractNumberList(query) {
    const bracketMatch = query.match(/\[([\d.,\s]+)\]/);
    if (bracketMatch) {
      return bracketMatch[1]
        .split(",")
        .map((n) => n.trim())
        .filter(Boolean)
        .join(", ");
    }
    const csvMatch = query.match(/(\d+(?:\.\d+)?(?:\s*,\s*\d+(?:\.\d+)?){1,})/);
    if (csvMatch) {
      return csvMatch[1];
    }
    return null;
  }

  _extractKwh(query, fallback = 500) {
    const match = query.match(/(\d+(?:\.\d+)?)\s*(?:kwh|kilowatt[- ]?hours?)/i);
    if (match) return Number(match[1]);
    const anyNum = query.match(/\b(\d+(?:\.\d+)?)\b/);
    return anyNum ? Number(anyNum[1]) : fallback;
  }

  _extractRate(query, fallback = 0.24) {
    const rateMatch = query.match(
      /(?:rate|paying|currently|at)\s*(?:of\s*)?[$€£₹]?\s*(\d+(?:\.\d+)?)\s*(?:\/\s*kwh|per\s*kwh)?/i
    );
    if (rateMatch) return Number(rateMatch[1]);
    const currencyMatch = query.match(/[$€£₹]\s*(\d+(?:\.\d+)?)/);
    if (currencyMatch) return Number(currencyMatch[1]);
    return fallback;
  }

  _extractPercent(query, fallback = 20) {
    const pctMatch = query.match(/(\d+(?:\.\d+)?)\s*%/);
    return pctMatch ? Number(pctMatch[1]) : fallback;
  }

  /**
   * Deterministic natural-language planner that maps energy questions onto
   * dynamically discovered MCP tools and invokes them over GraftCode MCP.
   * @param {string} query
   */
  async _askWithLocalPlanner(query) {
    const lower = query.toLowerCase();
    const region = this._extractRegion(query);
    const toolCalls = [];

    if (
      /\b(list|supported|which|what)\b.*\b(regions|markets)\b/i.test(lower)
    ) {
      this._requireTool("listSupportedRegions");
      const res = await this.mcpClient.callTool("listSupportedRegions", {});
      toolCalls.push(res);
      const regions = Array.isArray(res.data) ? res.data : [];
      return {
        mode: "local",
        query,
        toolCalls,
        answer: `Supported regional tariff markets via GraftCode MCP: ${regions.join(", ")}.`,
      };
    }

    if (/\b(spot|wholesale|current)\s+(index|price)\b/i.test(lower) && !/\b(tariff|rate|region|compare|cost|kwh)\b/i.test(lower)) {
      this._requireTool("getPrice");
      const res = await this.mcpClient.callTool("getPrice", {});
      toolCalls.push(res);
      return {
        mode: "local",
        query,
        toolCalls,
        answer: `Current wholesale spot energy price index: ${res.data} cents/kWh.`,
      };
    }

    if (
      /\b(analy[sz]e|consumption|readings|load\s+(?:profile|factor)|anomal|spike|hourly|usage\s+profile)\b/i.test(
        lower
      ) ||
      this._extractNumberList(query) !== null
    ) {
      this._requireTool("analyzeConsumption");
      const readings =
        this._extractNumberList(query) || "1.2, 1.1, 1.4, 4.9, 1.5, 1.3";
      const res = await this.mcpClient.callTool("analyzeConsumption", {
        hourlyKwhReadings: readings,
        region,
      });
      toolCalls.push(res);
      const d = res.data;
      return {
        mode: "local",
        query,
        toolCalls,
        answer: `Consumption analysis for ${d.region} (${d.readingCount} intervals): total ${d.totalKwh} kWh (avg ${d.averageKwh} kWh, peak ${d.peakKwh} kWh at index ${d.peakHourIndex}), load factor ${d.loadFactor}, estimated cost ${d.estimatedTotalCost} ${d.currency}, efficiency rating ${d.efficiencyRating}. Anomalies at indices: [${d.anomalyHourIndices.join(", ")}]. Recommendation: ${d.recommendation}`,
      };
    }

    if (/\b(save|saving|savings|reduce|shift|optimize)\b/i.test(lower)) {
      this._requireTool("estimateSavings");
      const monthlyKwh = this._extractKwh(query, 800);
      const currentRatePerKwh = this._extractRate(query, 0.25);
      const shiftablePeakPercent = this._extractPercent(query, 25);
      const res = await this.mcpClient.callTool("estimateSavings", {
        monthlyKwh,
        currentRatePerKwh,
        region,
        shiftablePeakPercent,
      });
      toolCalls.push(res);
      const d = res.data;
      return {
        mode: "local",
        query,
        toolCalls,
        answer: `Savings estimate for ${d.monthlyKwh} kWh/month in ${d.region} (current rate ${d.currentRatePerKwh} ${d.currency}/kWh, shifting ${d.shiftablePeakPercent}% peak load): current bill ~${d.currentMonthlyCost} ${d.currency}/mo; best plan "${d.recommendedPlanName}" costs ${d.recommendedPlanMonthlyCost} ${d.currency}/mo. Total estimated savings: ${d.totalEstimatedMonthlySavings} ${d.currency}/mo (${d.totalEstimatedAnnualSavings} ${d.currency}/year, ${d.savingsPercent}% reduction) and ~${d.annualCo2ReductionKg} kg CO2/year. ${d.recommendation}`,
      };
    }

    if (/\b(compare|provider|providers|plan|plans|cheapest|greenest)\b/i.test(lower)) {
      this._requireTool("compareProviders");
      const monthlyKwh = this._extractKwh(query, 650);
      const res = await this.mcpClient.callTool("compareProviders", {
        monthlyKwh,
        region,
      });
      toolCalls.push(res);
      const d = res.data;
      return {
        mode: "local",
        query,
        toolCalls,
        answer: `Provider comparison for ${d.monthlyKwh} kWh/month in ${d.region}: Cheapest plan is "${d.cheapestPlanName}" at ${d.cheapestMonthlyCost} ${d.currency}/mo; Greenest plan is "${d.greenestPlanName}" at ${d.greenestMonthlyCost} ${d.currency}/mo (switch spread: ${d.potentialSwitchSavings} ${d.currency}/mo across ${d.plans.length} plans).`,
      };
    }

    if (/\b(tariff|rates?)\b/i.test(lower) && !/\d+\s*kwh/i.test(lower)) {
      this._requireTool("getRegionalTariff");
      const res = await this.mcpClient.callTool("getRegionalTariff", {
        region,
      });
      toolCalls.push(res);
      const d = res.data;
      return {
        mode: "local",
        query,
        toolCalls,
        answer: `${d.region} sample tariff (${d.currency}/${d.unit}): base ${d.baseRatePerKwh}, peak ${d.peakRatePerKwh}, off-peak ${d.offPeakRatePerKwh}, shoulder ${d.shoulderRatePerKwh}, fixed monthly fee ${d.fixedMonthlyFee}, grid fee ${d.gridFeePerKwh}/kWh, tax ${d.taxRatePercent}%, CO2 ${d.co2KgPerKwh} kg/kWh.`,
      };
    }

    this._requireTool("calculateEnergyCost");
    const kwh = this._extractKwh(query, 250);
    const timeOfUse = this._extractTimeOfUse(query);
    const res = await this.mcpClient.callTool("calculateEnergyCost", {
      kwh,
      region,
      timeOfUse,
    });
    toolCalls.push(res);
    const d = res.data;
    return {
      mode: "local",
      query,
      toolCalls,
      answer: `Energy cost for ${d.kwh} kWh in ${d.region} (${d.timeOfUse}): total ${d.totalCost} ${d.currency} (energy ${d.energyCharge} + grid fee ${d.gridDeliveryFee} + tax ${d.taxAmount}; effective rate ${d.effectiveRatePerKwh} ${d.currency}/kWh; estimated emissions ${d.estimatedCo2Kg} kg CO2).`,
    };
  }
}

module.exports = { EnergyIntelligenceAgent };
