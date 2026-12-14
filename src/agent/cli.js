const readline = require("node:readline");
const { EnergyIntelligenceAgent } = require("./energyAgent");
const { redactSecrets } = require("../config/env");

async function runCli() {
  const args = process.argv.slice(2);
  const agent = new EnergyIntelligenceAgent();

  const connection = await agent.connect();
  const activeMode = agent._resolveProviderMode();
  console.log(`Connected to GraftCode MCP at ${connection.mcpUrl}`);
  console.log(`Active Agent Mode: ${activeMode}${activeMode === "local" ? " (fallback planner; set GEMINI_API_KEY in .env for Gemini LLM)" : ""}`);
  console.log(
    `Discovered ${connection.discoveredTools.length} MCP tools: ${connection.discoveredTools.map((t) => t.name).join(", ")}`
  );

  const singleQuery = args.join(" ").trim();
  if (singleQuery) {
    const result = await agent.ask(singleQuery);
    console.log(`\n[Mode: ${result.mode}]`);
    console.log(
      `[MCP Tools Invoked: ${result.toolCalls.map((c) => c.toolName).join(", ") || "none"}]`
    );
    console.log(`\n${result.answer}`);
    return;
  }

  console.log('\nInteractive Energy Intelligence Agent ready. Type a question or "exit".\n');
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    prompt: "energy-agent> ",
  });

  rl.prompt();
  rl.on("line", async (line) => {
    const input = line.trim();
    if (!input || input.toLowerCase() === "exit" || input.toLowerCase() === "quit") {
      rl.close();
      return;
    }

    try {
      const result = await agent.ask(input);
      console.log(
        `\n[Mode: ${result.mode} | Tools: ${result.toolCalls.map((c) => c.toolName).join(", ")}]`
      );
      console.log(`${result.answer}\n`);
    } catch (err) {
      console.error(`Error: ${redactSecrets(err.message)}\n`);
    }
    rl.prompt();
  });
}

runCli().catch((err) => {
  console.error(`Fatal agent error: ${redactSecrets(err.message)}`);
  process.exit(1);
});
