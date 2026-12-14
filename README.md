# AI-Powered Energy Intelligence Agent (GraftCode + Gemini + MCP)

**Track 1: AI Agents & MCP — Problem Statement PS11**

An AI-powered Energy Intelligence platform built with **JavaScript**, **Node.js**, **Google Gemini (`@google/genai`)**, **GraftCode Gateway (`gg`)**, and the **Model Context Protocol (MCP)**. All energy calculations live in a single stateless Node.js module (`EnergyPriceCalculator` in `index.js`) and are exposed automatically as native MCP tools by GraftCode Gateway—with **zero custom REST controllers for business methods, zero duplicate calculation logic, and zero manual MCP tool wrappers**.

---

## Architecture

```text
+-------------------------------------------------------------------+
|  Browser Dashboard (public/index.html, styles.css, app.js)        |
|  - Cost, Consumption, Providers & Savings Cards (via MCP calls)   |
|  - Natural-Language AI Chat + Live MCP Tool Execution Inspector   |
+---------------------------------+---------------------------------+
                                  | HTTP (localhost:3000)
                                  v
+-------------------------------------------------------------------+
|  Thin Agent UI Bridge (src/web/server.js)                         |
|  - GET  /api/agent/status -> live MCP tools/list & health         |
|  - POST /api/agent/ask    -> EnergyIntelligenceAgent.ask(query)   |
|  - POST /api/agent/tool   -> GraftMcpClient.callTool(name, args)  |
+---------------------------------+---------------------------------+
                                  |
                                  v
+-------------------------------------------------------------------+
|  EnergyIntelligenceAgent (src/agent/energyAgent.js)               |
|  1. Connects via GraftMcpClient & discovers tools (tools/list)    |
|  2. Converts MCP schemas -> Gemini functionDeclarations           |
|  3. Gemini (@google/genai) chooses & invokes tools autonomously   |
|     (or falls back to local NL planner when API key is unset)     |
|  4. Sends role: "user" functionResponse parts back to Gemini      |
+---------------------------------+---------------------------------+
                                  | MCP Streamable HTTP (POST /mcp)
                                  | Configured via mcp.json / .env
                                  v
+-------------------------------------------------------------------+
|  GraftCode Gateway (scripts/start-gateway.js -> gg.exe)           |
|  - Analyzes JS module (UGM) & serves Vision /libraries /npm /ws   |
|  - Automatically exposes all 7 static methods at /mcp             |
+---------------------------------+---------------------------------+
                                  | Direct Node.js Runtime Invocation
                                  v
+-------------------------------------------------------------------+
|  EnergyPriceCalculator (index.js + internal/energyData.js)        |
|  - 7 stateless public static methods + validation                 |
|  - Documented 2026 baseline sample tariffs & provider plans       |
+-------------------------------------------------------------------+
```

### AI Agent Flow (Dynamic MCP + Gemini)
1. **Dynamic Discovery:** On `connect()`, `GraftMcpClient` initializes a Streamable HTTP session (`Mcp-Session-Id`) with `http://localhost:8080/mcp` (resolved from `mcp.json` / `.env`) and calls `tools/list`. Zero tool schemas are hardcoded in the agent or dashboard.
2. **Gemini Function Calling (`@google/genai`):** `EnergyIntelligenceAgent` maps the discovered MCP tools into Gemini `functionDeclarations` and calls `ai.models.generateContent(...)`.
3. **Live MCP Execution:** Whenever Gemini emits one or more `functionCall` parts, the agent preserves `candidateContent` (including `thoughtSignature`), executes each tool via `tools/call` on GraftCode Gateway, and sends all results back using `@google/genai` `createUserContent` / `createPartFromFunctionResponse` (`role: "user"`).
4. **Local Planner Fallback:** If `AGENT_PROVIDER=auto` and no external LLM API key is configured, the agent falls back to its built-in natural-language planner while still executing live MCP `tools/call` requests.

---

## Project Structure

```text
js-energy-service/
├── index.js                         # Public GraftCode contract (7 EnergyPriceCalculator static methods)
├── internal/
│   └── energyData.js                # Unexported sample tariffs, providers, CO2 factors & validation
├── scripts/
│   └── start-gateway.js             # Env-aware GraftCode Gateway launcher (validates GRAFT_PROJECT_KEY)
├── src/
│   ├── config/
│   │   └── env.js                   # .env loader, mcp.json resolver, secret redaction & key format check
│   ├── agent/
│   │   ├── mcpClient.js             # Streamable HTTP MCP client (initialize, tools/list, tools/call)
│   │   ├── energyAgent.js           # AI Energy Intelligence Agent (Gemini / OpenAI / local NL planner)
│   │   └── cli.js                   # One-shot & interactive CLI runner
│   └── web/
│       └── server.js                # Static dashboard server + thin /api/agent/* bridge
├── public/
│   ├── index.html                   # Responsive Energy Intelligence Dashboard
│   ├── styles.css                   # Modern CSS Grid/Flexbox + :user-invalid accessible styling
│   └── app.js                       # Interactive MCP cards, AI chat & live MCP Tool Trace UI
├── test/
│   ├── energyCalculator.test.js     # 12 unit tests for all backend methods & validation errors
│   └── mcpAgentIntegration.test.js  # 9 integration tests (Gateway, MCP, Gemini loop, Web server)
├── mcp.json                         # Standard MCP configuration (http://localhost:8080/mcp)
├── .env.example                     # Safe environment template (no secrets)
├── .gitignore                       # Excludes .env, gg.exe, .graftcode/, node_modules/, logs
├── .dockerignore                    # Excludes .env, gg.exe, .graftcode/, node_modules/, logs
├── Dockerfile                       # Container build for Node.js + GraftCode Gateway
└── package.json
```

---

## Backend Service Contract (`EnergyPriceCalculator`)

| Method | Parameters | Description |
| :--- | :--- | :--- |
| `getPrice()` | *(none)* | Baseline wholesale spot energy price index (`number`, cents/kWh). |
| `listSupportedRegions()` | *(none)* | JSON array string of supported markets (`US-EAST`, `US-WEST`, `EU-CENTRAL`, `UK`, `IN-WEST`, `GLOBAL`). |
| `getRegionalTariff(region)` | `region: string` | Documented sample tariff rates, fixed fees, tax, and CO2 intensity. |
| `calculateEnergyCost(kwh, region, timeOfUse)` | `kwh: number`, `region: string`, `timeOfUse: string` | Cost breakdown across `standard`, `peak`, `off_peak`, and `shoulder` rates plus CO2 kg. |
| `analyzeConsumption(hourlyKwhReadings, region)` | `hourlyKwhReadings: string \| number[]`, `region: string` | Load factor, peak/min interval, `> 1.5x` average anomaly detection, and efficiency rating. |
| `compareProviders(monthlyKwh, region)` | `monthlyKwh: number`, `region: string` | Ranks regional plans by estimated monthly cost and highlights cheapest vs. greenest plans. |
| `estimateSavings(monthlyKwh, currentRatePerKwh, region, shiftablePeakPercent)` | `monthlyKwh: number`, `currentRatePerKwh: number`, `region: string`, `shiftablePeakPercent: number` | Monthly/annual savings and CO2 reduction from plan switching and peak load shifting. |

---

## Setup & Deployment Instructions

### 1. Install Dependencies & Local Gateway (`gg`)
```bash
npm install
```
Download `gg.exe` (Windows) or `gg` (macOS/Linux) into `js-energy-service/` from `grft-dev/graftcode-gateway` releases:
- **Windows (PowerShell):**
  ```powershell
  $rel = Invoke-RestMethod -Uri 'https://api.github.com/repos/grft-dev/graftcode-gateway/releases/latest'
  $asset = $rel.assets | Where-Object { $_.name -eq 'gg_windows_amd64.zip' } | Select-Object -First 1
  curl.exe -sSL $asset.browser_download_url -o "$env:TEMP\gg.zip"
  Expand-Archive -Path "$env:TEMP\gg.zip" -DestinationPath "$env:TEMP\gg_extract" -Force
  Copy-Item (Get-ChildItem "$env:TEMP\gg_extract" -Recurse -Filter 'gg.exe' | Select-Object -First 1).FullName -Destination .\gg.exe -Force
  ```
- **macOS / Linux:**
  ```bash
  curl -fsSL grft.dev/get/gg | sh
  ```

### 2. Configure `.env`
Copy `.env.example` to `.env` and populate your credentials:
```powershell
Copy-Item .env.example .env
```
- `GEMINI_API_KEY`: Google AI Studio key (`https://aistudio.google.com/apikey`).
- `GEMINI_MODEL`: e.g., `gemini-3.5-flash-lite` or `gemini-2.5-flash`.
- `AGENT_PROVIDER`: `gemini` (or `auto` to fall back to `local` when no key is set).
- `GRAFT_PROJECT_KEY` *(optional)*: From `https://portal.graftcode.com`. Note that `gg v1.5.2` requires `username:token` format (`--projectKey username:token`). `scripts/start-gateway.js` validates this format before passing `--projectKey` and safely starts in standalone mode if omitted or malformed.
- `WEB_PORT`: Dashboard port (default `3000`).

### 3. Hosted / Docker Gateway Execution
- **Local Managed Launch:**
  ```bash
  npm run graft:host
  ```
- **Docker Build & Run** (`.dockerignore` prevents `.env` or `gg.exe` from entering the image):
  ```bash
  docker build -t js-energy-service .
  docker run --rm -p 8080:80 -p 8081:81 -e GC_PROJECT_KEY="<username:token>" js-energy-service
  ```

---

## Demonstration Instructions

1. **Terminal 1 — Start GraftCode Gateway:**
   ```bash
   npm run graft:host
   ```
   Verify `http://localhost:8080/npm` returns `200` and `http://localhost:8080/mcp` is active.

2. **Terminal 2 — Start the Energy Intelligence Dashboard:**
   ```bash
   npm run web
   ```
   Open `http://localhost:3000` in your browser:
   - Confirm the top status pills show **MCP Connected**, **Agent: gemini (...)**, **Spot Index**, and all 7 discovered tools from `tools/list`.
   - Test the four interactive tabs (**Cost Calculator**, **Consumption Analysis**, **Provider Comparison**, **Savings Estimator**) and watch the **Live MCP Tool Execution Trace** log every `tools/call` request/response.
   - Click a prompt chip or type a multi-part question in **AI Energy Intelligence Chat** (for example: *"First check the regional tariff for IN-WEST, then calculate peak cost for 300 kWh in IN-WEST, and also compare providers for 650 kWh in EU-CENTRAL."*). Notice Gemini invokes multiple MCP tools and displays the invoked tool badges directly in the reply.

3. **Optional — CLI Demonstration:**
   ```bash
   node src/agent/cli.js "Analyze hourly readings 1.1, 1.3, 4.9, 1.2 in UK and estimate annual savings on 800 kWh/month in US-EAST if paying 0.25/kWh with 25% shiftable peak load."
   ```

---

## Testing

Run the full test suite (requires GraftCode Gateway running on `http://localhost:8080` for integration tests):
```bash
npm run test:all
```
- `npm run test:unit`: Runs 12 backend unit tests for `EnergyPriceCalculator`.
- `npm run test:integration`: Runs 9 integration tests covering Gateway `/npm` & `/libraries`, MCP `tools/list` & `tools/call`, Gemini `role: "user"` multi-call & `thoughtSignature` regression checks, `local` fallback, `validateProjectKeyFormat`, secret redaction, and dashboard HTTP endpoints.
