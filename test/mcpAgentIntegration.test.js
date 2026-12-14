const test = require("node:test");
const assert = require("node:assert/strict");
const { GraftMcpClient } = require("../src/agent/mcpClient");
const { redactSecrets, validateProjectKeyFormat } = require("../src/config/env");
const { createAgentServer } = require("../src/web/server");
const { EnergyIntelligenceAgent } = require("../src/agent/energyAgent");

const EXPECTED_TOOLS = [
  "getPrice",
  "listSupportedRegions",
  "getRegionalTariff",
  "calculateEnergyCost",
  "analyzeConsumption",
  "compareProviders",
  "estimateSavings",
];

test("Gateway health check verifies /npm and /libraries UGM exposure", async () => {
  const client = new GraftMcpClient();
  const health = await client.checkGatewayHealth();

  assert.match(health.npmCommand, /^npm install --registry https:\/\/grft\.dev\//);
  assert.equal(health.libraryName, "js-energy-service");
  assert.ok(health.typeNames.includes("EnergyPriceCalculator"));
});

test("MCP client initializes session and discovers all 7 EnergyPriceCalculator tools", async () => {
  const client = new GraftMcpClient();
  const init = await client.initialize();
  assert.ok(init.sessionId, "Expected Mcp-Session-Id from GraftCode Gateway");
  assert.equal(init.serverInfo.name, "graftcode-gateway");

  const tools = await client.listTools();
  const toolNames = tools.map((t) => t.name);
  for (const expected of EXPECTED_TOOLS) {
    assert.ok(
      toolNames.includes(expected),
      `Expected MCP tool "${expected}" in tools/list, got: ${toolNames.join(", ")}`
    );
  }
});

test("MCP tools/call executes every backend method and propagates validation errors", async () => {
  const client = new GraftMcpClient();
  await client.initialize();

  const price = await client.callTool("getPrice", {});
  assert.equal(price.isError, false);
  assert.equal(typeof price.data, "number");

  const regions = await client.callTool("listSupportedRegions", {});
  assert.equal(regions.isError, false);
  assert.ok(Array.isArray(regions.data));
  assert.ok(regions.data.includes("US-EAST"));

  const tariff = await client.callTool("getRegionalTariff", { region: "UK" });
  assert.equal(tariff.isError, false);
  assert.equal(tariff.data.region, "UK");
  assert.equal(tariff.data.currency, "GBP");

  const cost = await client.callTool("calculateEnergyCost", {
    kwh: 250,
    region: "US-EAST",
    timeOfUse: "peak",
  });
  assert.equal(cost.isError, false);
  assert.equal(cost.data.totalCost, 70.29);

  const consumption = await client.callTool("analyzeConsumption", {
    hourlyKwhReadings: "1.1, 1.3, 4.9, 1.2",
    region: "UK",
  });
  assert.equal(consumption.isError, false);
  assert.equal(consumption.data.peakHourIndex, 2);
  assert.deepEqual(consumption.data.anomalyHourIndices, [2]);

  const providers = await client.callTool("compareProviders", {
    monthlyKwh: 650,
    region: "EU-CENTRAL",
  });
  assert.equal(providers.isError, false);
  assert.equal(providers.data.currency, "EUR");
  assert.ok(providers.data.plans.length >= 3);

  const savings = await client.callTool("estimateSavings", {
    monthlyKwh: 800,
    currentRatePerKwh: 0.25,
    region: "US-EAST",
    shiftablePeakPercent: 25,
  });
  assert.equal(savings.isError, false);
  assert.equal(savings.data.totalEstimatedAnnualSavings, 1450.56);

  const invalid = await client.callTool("calculateEnergyCost", {
    kwh: -10,
    region: "US-EAST",
    timeOfUse: "peak",
  });
  assert.equal(invalid.isError, true);
  assert.match(invalid.rawText, /Invalid kwh/);
});

test("EnergyIntelligenceAgent discovers MCP tools and answers natural-language queries via live MCP calls", async () => {
  const agent = new EnergyIntelligenceAgent({ provider: "local" });
  const conn = await agent.connect();
  assert.equal(conn.discoveredTools.length, 7);

  const q1 = await agent.ask("What regions are supported?");
  assert.equal(q1.toolCalls[0].toolName, "listSupportedRegions");
  assert.match(q1.answer, /US-EAST/);

  const q2 = await agent.ask(
    "Calculate energy cost for 250 kWh in US East during peak hours"
  );
  assert.equal(q2.toolCalls[0].toolName, "calculateEnergyCost");
  assert.match(q2.answer, /70\.29 USD/);

  const q3 = await agent.ask(
    "Analyze hourly consumption [1.1, 1.3, 4.9, 1.2] in UK"
  );
  assert.equal(q3.toolCalls[0].toolName, "analyzeConsumption");
  assert.match(q3.answer, /4\.9 kWh/);

  const q4 = await agent.ask(
    "Compare providers for 650 kWh per month in Germany"
  );
  assert.equal(q4.toolCalls[0].toolName, "compareProviders");
  assert.match(q4.answer, /EUR/);

  const q5 = await agent.ask(
    "How much can I save on 800 kWh/month if I am paying $0.25/kWh in US-EAST and can shift 25% of peak load?"
  );
  assert.equal(q5.toolCalls[0].toolName, "estimateSavings");
  assert.match(q5.answer, /1450\.56 USD\/year/);
});

test("EnergyIntelligenceAgent builds dynamic Gemini declarations from MCP tools/list and executes Gemini function calls via live GraftCode MCP", async () => {
  let callTurn = 0;
  let capturedToolResponses = [];
  let sawUnsupportedToolRole = false;
  let preservedThoughtSignature = false;

  const mockGeminiClient = {
    models: {
      async generateContent({ contents, config }) {
        callTurn += 1;
        if (contents.some((c) => c.role === "tool")) {
          sawUnsupportedToolRole = true;
        }

        if (callTurn === 1) {
          const declNames = config.tools[0].functionDeclarations.map((d) => d.name);
          for (const expected of EXPECTED_TOOLS) {
            assert.ok(declNames.includes(expected));
          }
          return {
            functionCalls: [
              {
                id: "call-1",
                name: "calculateEnergyCost",
                args: { kwh: 250, region: "US-EAST", timeOfUse: "peak" },
              },
              {
                id: "call-2",
                name: "compareProviders",
                args: { monthlyKwh: 650, region: "EU-CENTRAL" },
              },
            ],
            candidates: [
              {
                content: {
                  role: "model",
                  parts: [
                    {
                      thought: true,
                      text: "Thinking about energy cost and provider comparison.",
                      thoughtSignature: "sig-xyz-123",
                    },
                    {
                      functionCall: {
                        id: "call-1",
                        name: "calculateEnergyCost",
                        args: { kwh: 250, region: "US-EAST", timeOfUse: "peak" },
                      },
                    },
                    {
                      functionCall: {
                        id: "call-2",
                        name: "compareProviders",
                        args: { monthlyKwh: 650, region: "EU-CENTRAL" },
                      },
                    },
                  ],
                },
              },
            ],
          };
        }

        const modelTurn = contents.find((c) => c.role === "model");
        preservedThoughtSignature = Boolean(
          modelTurn?.parts?.some((p) => p.thoughtSignature === "sig-xyz-123")
        );

        const userToolMsg = contents.find(
          (c) => c.role === "user" && c.parts?.some((p) => p.functionResponse)
        );
        assert.ok(userToolMsg, "Expected functionResponse messages under role 'user'");
        capturedToolResponses = userToolMsg.parts.map((p) => p.functionResponse);

        const costData = capturedToolResponses[0].response.result;
        const providerData = capturedToolResponses[1].response.result;

        return {
          functionCalls: [],
          text: `Live MCP results: 250 kWh peak in ${costData.region} costs ${costData.totalCost} ${costData.currency}; cheapest EU-CENTRAL plan is ${providerData.cheapestPlanName} (${providerData.cheapestMonthlyCost} ${providerData.currency}).`,
          candidates: [
            {
              content: {
                role: "model",
                parts: [
                  {
                    text: `Live MCP results: 250 kWh peak in ${costData.region} costs ${costData.totalCost} ${costData.currency}; cheapest EU-CENTRAL plan is ${providerData.cheapestPlanName} (${providerData.cheapestMonthlyCost} ${providerData.currency}).`,
                  },
                ],
              },
            },
          ],
        };
      },
    },
  };

  const agent = new EnergyIntelligenceAgent({
    provider: "gemini",
    geminiClient: mockGeminiClient,
  });

  const res = await agent.ask(
    "What does 250 kWh peak cost in US-EAST and what is the cheapest plan for 650 kWh in EU-CENTRAL?"
  );
  assert.equal(res.mode, "gemini");
  assert.equal(sawUnsupportedToolRole, false);
  assert.equal(preservedThoughtSignature, true);
  assert.equal(res.toolCalls.length, 2);
  assert.equal(res.toolCalls[0].toolName, "calculateEnergyCost");
  assert.equal(res.toolCalls[1].toolName, "compareProviders");
  assert.equal(capturedToolResponses.length, 2);
  assert.equal(capturedToolResponses[0].id, "call-1");
  assert.equal(capturedToolResponses[0].name, "calculateEnergyCost");
  assert.equal(capturedToolResponses[0].response.result.totalCost, 70.29);
  assert.equal(capturedToolResponses[1].id, "call-2");
  assert.equal(capturedToolResponses[1].name, "compareProviders");
  assert.equal(capturedToolResponses[1].response.result.currency, "EUR");
  assert.match(res.answer, /70\.29 USD/);
  assert.match(res.answer, /268\.29 EUR/);
});

test("EnergyIntelligenceAgent handles sequential multi-turn and parallel Gemini function calls with role user only", async () => {
  let turn = 0;
  const observedRolesPerTurn = [];

  const mockGeminiClient = {
    models: {
      async generateContent({ contents }) {
        turn += 1;
        observedRolesPerTurn.push(contents.map((c) => c.role));
        assert.equal(
          contents.some((c) => c.role === "tool"),
          false,
          "Unsupported 'tool' role must never be sent to Gemini"
        );

        if (turn === 1) {
          return {
            functionCalls: [
              { id: "seq-1", name: "listSupportedRegions", args: {} },
            ],
            candidates: [
              {
                content: {
                  role: "model",
                  parts: [
                    {
                      thoughtSignature: "sig-turn-1",
                      functionCall: {
                        id: "seq-1",
                        name: "listSupportedRegions",
                        args: {},
                      },
                    },
                  ],
                },
              },
            ],
          };
        }

        if (turn === 2) {
          const regionsResp = contents[2].parts[0].functionResponse.response.result;
          assert.ok(regionsResp.includes("US-EAST"));
          assert.ok(regionsResp.includes("UK"));

          return {
            functionCalls: [
              {
                id: "par-1",
                name: "getRegionalTariff",
                args: { region: "UK" },
              },
              {
                id: "par-2",
                name: "calculateEnergyCost",
                args: { kwh: 100, region: "US-EAST", timeOfUse: "peak" },
              },
            ],
            candidates: [
              {
                content: {
                  role: "model",
                  parts: [
                    {
                      thoughtSignature: "sig-turn-2",
                      functionCall: {
                        id: "par-1",
                        name: "getRegionalTariff",
                        args: { region: "UK" },
                      },
                    },
                    {
                      functionCall: {
                        id: "par-2",
                        name: "calculateEnergyCost",
                        args: { kwh: 100, region: "US-EAST", timeOfUse: "peak" },
                      },
                    },
                  ],
                },
              },
            ],
          };
        }

        const parallelResponses = contents[4].parts.map((p) => p.functionResponse);
        assert.equal(parallelResponses.length, 2);
        assert.equal(parallelResponses[0].name, "getRegionalTariff");
        assert.equal(parallelResponses[1].name, "calculateEnergyCost");

        const ukTariff = parallelResponses[0].response.result;
        const usCost = parallelResponses[1].response.result;
        return {
          functionCalls: [],
          text: `UK currency=${ukTariff.currency}; US-EAST 100 kWh peak=${usCost.totalCost} ${usCost.currency}.`,
          candidates: [
            {
              content: {
                role: "model",
                parts: [
                  {
                    text: `UK currency=${ukTariff.currency}; US-EAST 100 kWh peak=${usCost.totalCost} ${usCost.currency}.`,
                  },
                ],
              },
            },
          ],
        };
      },
    },
  };

  const agent = new EnergyIntelligenceAgent({
    provider: "gemini",
    geminiClient: mockGeminiClient,
  });

  const res = await agent.ask(
    "Check supported regions, then check UK tariff and 100 kWh peak cost in US-EAST."
  );
  assert.equal(turn, 3);
  assert.deepEqual(observedRolesPerTurn, [
    ["user"],
    ["user", "model", "user"],
    ["user", "model", "user", "model", "user"],
  ]);
  assert.equal(res.toolCalls.length, 3);
  assert.deepEqual(
    res.toolCalls.map((tc) => tc.toolName),
    ["listSupportedRegions", "getRegionalTariff", "calculateEnergyCost"]
  );
  assert.match(res.answer, /GBP/);
  assert.match(res.answer, /USD/);
});

test("EnergyIntelligenceAgent falls back to local planner when AGENT_PROVIDER=auto and no API key is set", async () => {
  const prevGemini = process.env.GEMINI_API_KEY;
  const prevOpenAI = process.env.OPENAI_API_KEY;
  process.env.GEMINI_API_KEY = "";
  process.env.OPENAI_API_KEY = "";

  try {
    const agent = new EnergyIntelligenceAgent({ provider: "auto" });
    assert.equal(agent._resolveProviderMode(), "local");
    const res = await agent.ask("Compare providers for 650 kWh in UK");
    assert.equal(res.mode, "local");
    assert.equal(res.toolCalls[0].toolName, "compareProviders");
    assert.match(res.answer, /GBP/);
  } finally {
    if (prevGemini === undefined) {
      delete process.env.GEMINI_API_KEY;
    } else {
      process.env.GEMINI_API_KEY = prevGemini;
    }
    if (prevOpenAI === undefined) {
      delete process.env.OPENAI_API_KEY;
    } else {
      process.env.OPENAI_API_KEY = prevOpenAI;
    }
  }
});

test("redactSecrets masks configured secret values from diagnostic output", () => {
  const original = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = "test-secret-key-value";
  try {
    const masked = redactSecrets("failed with key test-secret-key-value in header");
    assert.equal(masked, "failed with key [REDACTED] in header");
  } finally {
    if (original === undefined) {
      delete process.env.GEMINI_API_KEY;
    } else {
      process.env.GEMINI_API_KEY = original;
    }
  }
});

test("validateProjectKeyFormat checks username:token structure without exposing secrets", () => {
  assert.equal(validateProjectKeyFormat("").present, false);
  assert.equal(validateProjectKeyFormat("abc123onlytoken").validFormat, false);
  assert.equal(validateProjectKeyFormat("myuser:secret-token").validFormat, true);
  assert.equal(validateProjectKeyFormat("First Last:secret.jwt.token").validFormat, true);
});

test("Dashboard server exposes status, live MCP tool calls, and agent chat without leaking secrets", async () => {
  const { server } = createAgentServer({
    agent: new EnergyIntelligenceAgent({ provider: "local" }),
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    const htmlRes = await fetch(`${baseUrl}/`);
    assert.equal(htmlRes.status, 200);
    const html = await htmlRes.text();
    assert.match(html, /Energy Intelligence Agent/);

    const statusRes = await fetch(`${baseUrl}/api/agent/status`);
    assert.equal(statusRes.status, 200);
    const status = await statusRes.json();
    assert.equal(status.connected, true);
    assert.equal(status.discoveredTools.length, 7);
    assert.equal("GEMINI_API_KEY" in status, false);
    assert.equal("GRAFT_PROJECT_KEY" in status, false);

    const toolRes = await fetch(`${baseUrl}/api/agent/tool`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        toolName: "calculateEnergyCost",
        arguments: { kwh: 250, region: "US-EAST", timeOfUse: "peak" },
      }),
    });
    assert.equal(toolRes.status, 200);
    const toolBody = await toolRes.json();
    assert.equal(toolBody.data.totalCost, 70.29);

    const invalidToolRes = await fetch(`${baseUrl}/api/agent/tool`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        toolName: "calculateEnergyCost",
        arguments: { kwh: -5, region: "US-EAST", timeOfUse: "peak" },
      }),
    });
    assert.equal(invalidToolRes.status, 400);
    const invalidBody = await invalidToolRes.json();
    assert.equal(invalidBody.isError, true);

    const askRes = await fetch(`${baseUrl}/api/agent/ask`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        query: "Compare providers for 650 kWh in EU-CENTRAL",
      }),
    });
    assert.equal(askRes.status, 200);
    const askBody = await askRes.json();
    assert.equal(askBody.toolCalls[0].toolName, "compareProviders");
    assert.match(askBody.answer, /EUR/);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("Dashboard server returns 503 offline when GraftCode Gateway is unreachable", async () => {
  const unreachableClient = new GraftMcpClient({
    url: "http://127.0.0.1:59999/mcp",
  });
  const { server } = createAgentServer({
    agent: new EnergyIntelligenceAgent({
      provider: "local",
      mcpClient: unreachableClient,
    }),
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    const statusRes = await fetch(`${baseUrl}/api/agent/status`);
    assert.equal(statusRes.status, 503);
    const statusBody = await statusRes.json();
    assert.equal(statusBody.offline, true);

    const askRes = await fetch(`${baseUrl}/api/agent/ask`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: "What is the price?" }),
    });
    assert.equal(askRes.status, 503);
    const askBody = await askRes.json();
    assert.equal(askBody.offline, true);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
