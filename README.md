# Energy Intelligence Agent
### An MCP-Enabled AI Platform for Intelligent Energy Analysis and Optimization

<p align="center">
  <a href="https://energy-intelligence-backend-t4mn.onrender.com">
    <img src="https://img.shields.io/badge/LIVE_DEMO-Explore_Application-7CFF00?style=for-the-badge&logo=vercel&logoColor=black" alt="Live Demo">
  </a>
  <a href="https://github.com/utkarshStudio/Energy-Intelligence-Agent">
    <img src="https://img.shields.io/badge/GITHUB-Source_Code-181717?style=for-the-badge&logo=github" alt="GitHub Repository">
  </a>
</p>

---

**Track:** AI Agents & MCP  
**Problem Statement:** PS11  
**Technology Stack:** JavaScript · Node.js · Google Gemini · GraftCode Gateway · Model Context Protocol

---

## 1. Abstract

Energy Intelligence Agent is an AI-powered energy analysis platform that integrates JavaScript-based energy services with autonomous AI capabilities through the Model Context Protocol (MCP).

The system employs GraftCode Gateway to automatically expose business methods as MCP tools, enabling dynamic discovery and execution without requiring manually maintained MCP wrappers. Google Gemini serves as the reasoning engine, interpreting natural-language requests, selecting relevant tools, and coordinating their execution.

The platform provides energy cost estimation, regional tariff analysis, consumption anomaly detection, electricity provider comparison, and financial and environmental savings estimation through an integrated analytics dashboard and command-line interface.

Its central architectural contribution is the integration of stateless JavaScript business logic, automatic MCP exposure, and dynamic AI function calling within a unified application.

<img width="1920" height="1080" alt="Screenshot 2026-12-14 184138" src="https://github.com/user-attachments/assets/0c660c7d-4327-4054-adc3-e1192732654e" />

---

## 2. Problem Statement

Energy consumption analysis frequently involves fragmented data sources, complex tariff structures, and manual calculations. Understanding electricity costs, identifying inefficient consumption patterns, comparing providers, and estimating potential savings can require multiple independent tools and technical expertise.

Traditional AI integrations also introduce additional development overhead through manually maintained API controllers, duplicated business logic, and custom tool-registration layers.

There is a need for an integrated system that simplifies energy analysis while enabling AI agents to interact directly with existing business services through a standardized protocol.

## 3. Proposed Solution

Energy Intelligence Agent addresses these challenges through a modular architecture consisting of:

- A stateless JavaScript energy calculation service.
- GraftCode Gateway for automatic JavaScript-to-MCP exposure.
- A dynamically connected MCP client for tool discovery and execution.
- Google Gemini for natural-language reasoning and function calling.
- An interactive dashboard for energy analytics and AI-assisted operations.

The business logic is implemented once and exposed through GraftCode Gateway. The AI agent discovers available tools at runtime and invokes them according to the user's request.

This approach reduces integration overhead while maintaining separation between business logic, AI orchestration, and presentation.

---

## 4. Objectives

1. Develop a reusable energy calculation service using JavaScript.
2. Expose business methods automatically through GraftCode Gateway.
3. Implement dynamic MCP tool discovery and execution.
4. Integrate Google Gemini for autonomous tool selection and function calling.
5. Provide analytical capabilities for energy consumption and cost optimization.
6. Develop an interactive dashboard for monitoring and decision support.
7. Maintain modularity, input validation, and secure credential handling.

## 5. Key Technical Contributions

| Contribution | Implementation |
|---|---|
| Automatic MCP Exposure | GraftCode Gateway introspects JavaScript business methods and exposes them as MCP tools. |
| Dynamic Tool Discovery | The agent retrieves tool definitions through MCP `tools/list` rather than maintaining hardcoded schemas. |
| AI Function Calling | Gemini dynamically selects and invokes relevant energy tools. |
| Parallel Execution | Multiple tool calls within a Gemini response can execute concurrently. |
| Multi-Step Reasoning | Tool results are returned to Gemini for subsequent reasoning and execution. |
| Provider Fallback | Supports Gemini, optional OpenAI integration, and a local natural-language planner. |
| Unified Analytics | Energy calculations and AI-assisted insights are accessible through a single dashboard. |

---

## 6. System Architecture

The system follows a layered architecture that separates the presentation layer, application services, AI orchestration, MCP communication, and energy domain logic.

### Architecture Diagram

```mermaid
flowchart TB
    USER["User"]

    subgraph FRONTEND["Presentation Layer"]
        DASH["ENERGY ARC Dashboard"]
        COPILOT["AI Copilot"]
        INSPECTOR["MCP Inspector"]
    end

    subgraph APPLICATION["Application Layer"]
        SERVER["Node.js Web Server"]
        AGENT["Energy Intelligence Agent"]
        CLIENT["GraftMcpClient"]
    end

    subgraph AI["AI Reasoning Layer"]
        GEMINI["Google Gemini"]
        OPENAI["Optional OpenAI"]
        LOCAL["Local Planner"]
    end

    subgraph MCP["MCP Integration Layer"]
        GATEWAY["GraftCode Gateway"]
        TOOLS["Seven MCP Tools"]
    end

    subgraph DOMAIN["Domain Layer"]
        CALCULATOR["EnergyPriceCalculator"]
        DATA["Energy Data and Validation"]
    end

    USER --> DASH
    DASH --> SERVER
    COPILOT --> SERVER
    INSPECTOR --> SERVER

    SERVER --> AGENT
    SERVER --> CLIENT

    AGENT <--> GEMINI
    AGENT -.-> OPENAI
    AGENT -.-> LOCAL

    AGENT --> CLIENT
    CLIENT <--> GATEWAY
    GATEWAY --> TOOLS
    TOOLS --> CALCULATOR
    CALCULATOR --> DATA
```

### Application Layers

| Layer | Component | Responsibility |
|---|---|---|
| Presentation | ENERGY ARC Dashboard | Visualization and user interaction |
| Application | Node.js HTTP Server | Static content delivery and API handling |
| Intelligence | Energy Intelligence Agent | Reasoning and tool orchestration |
| AI Provider | Google Gemini | Natural-language processing and function calling |
| Integration | GraftMcpClient | MCP session management and communication |
| Gateway | GraftCode Gateway | Automatic method introspection and MCP exposure |
| Domain | EnergyPriceCalculator | Energy calculations and business logic |

### Request Execution Workflow

1. The user submits a natural-language query.
2. The web server forwards the request to the AI agent.
3. The MCP client establishes a connection with GraftCode Gateway.
4. The agent retrieves available tools using `tools/list`.
5. MCP tool schemas are translated into Gemini function declarations.
6. Gemini determines which operations are required.
7. The agent executes the selected tools through `tools/call`.
8. Results are returned to Gemini for further reasoning.
9. The final response is delivered to the user interface.

---

## 7. Technology Stack

| Category | Technology | Application |
|---|---|---|
| Programming Language | JavaScript | Business logic and application development |
| Runtime | Node.js 24 | Backend execution |
| AI Model | Google Gemini | Reasoning and function calling |
| AI SDK | `@google/genai` | Gemini API integration |
| MCP Infrastructure | GraftCode Gateway | Automatic MCP tool exposure |
| Communication Protocol | Model Context Protocol | Tool discovery and execution |
| Backend | Node.js HTTP | Application server and API bridge |
| Frontend | HTML5, CSS3, JavaScript | Interactive dashboard |
| Visualization | SVG | Analytical charts and visualizations |
| Testing | Node.js Test Runner | Unit and integration testing |
| Containerization | Docker | Gateway container configuration |

<img width="1920" height="1080" alt="Screenshot 2026-12-14 184111" src="https://github.com/user-attachments/assets/15f8407f-6e98-4d6e-98a3-3bf26e697643" />

---

## 8. Functional Modules

<img width="1920" height="1080" alt="Screenshot 2026-12-14 183911" src="https://github.com/user-attachments/assets/be4a4cbb-1047-4552-979c-4fb537ca2515" />


### 8.1 Energy Analytics

Provides analytical capabilities for understanding energy consumption patterns.

- Analysis of hourly electricity consumption.
- Identification of peak consumption intervals.
- Detection of unusual consumption patterns.
- Load factor calculation.
- Efficiency classification and recommendations.

Anomalies are identified using a threshold greater than 1.5 times the average consumption.

### 8.2 Energy Cost Intelligence

<img width="1920" height="1080" alt="Screenshot 2026-12-14 183745" src="https://github.com/user-attachments/assets/8a47b721-7537-4849-bc9e-cad639ff6726" />

Calculates estimated electricity expenses using regional tariff information.

- Energy consumption-based cost calculation.
- Regional tariff retrieval.
- Time-of-use pricing.
- Grid delivery fees and applicable taxes.
- Estimated carbon emissions.

Supported time-of-use categories include:

`standard`, `peak`, `off_peak`, and `shoulder`.

### 8.3 Market Intelligence

<img width="1920" height="1080" alt="Screenshot 2026-12-14 183831" src="https://github.com/user-attachments/assets/9bb22b88-ae44-4dc3-9af5-8c9ea9303ab1" />


Provides comparative analysis of electricity providers.

- Comparison of estimated monthly electricity costs.
- Identification of the lowest-cost provider.
- Identification of providers with higher renewable-energy shares.
- Estimation of potential switching savings.

### 8.4 Savings Optimization

Estimates financial and environmental benefits associated with electricity plan switching and peak-load shifting.

Outputs include:

- Monthly savings.
- Annual savings.
- Recommended provider.
- Savings percentage.
- Estimated annual CO₂ reduction.

### 8.5 AI Copilot

The AI Copilot enables users to interact with energy services through natural-language queries.

It uses dynamically discovered MCP tools to perform calculations and generate responses grounded in backend execution results.

<img width="1920" height="1080" alt="Screenshot 2026-12-14 183902" src="https://github.com/user-attachments/assets/4f771c76-b274-4429-bbe8-e047f8bb3490" />


### 8.6 MCP Execution Inspector

Provides visibility into MCP tool activity, including:

- Tool names and execution status.
- Request arguments and returned results.
- Execution timestamps.
- Response latency.
- Error information.

<img width="1920" height="1080" alt="Screenshot 2026-12-14 183856" src="https://github.com/user-attachments/assets/cf077130-3fde-44be-b56c-922cd35a3922" />

---

## 9. Energy Service Contract

The central business module is `EnergyPriceCalculator`, implemented in `index.js`.

It exposes seven public static methods.

| Method | Parameters | Description |
|---|---|---|
| `getPrice()` | None | Retrieves the wholesale spot price benchmark. |
| `listSupportedRegions()` | None | Returns the supported energy markets. |
| `getRegionalTariff(region)` | `region` | Retrieves regional tariff information. |
| `calculateEnergyCost(kwh, region, timeOfUse)` | `kwh`, `region`, `timeOfUse` | Calculates electricity costs and estimated emissions. |
| `analyzeConsumption(hourlyKwhReadings, region)` | `hourlyKwhReadings`, `region` | Analyzes consumption patterns and detects anomalies. |
| `compareProviders(monthlyKwh, region)` | `monthlyKwh`, `region` | Compares electricity providers based on estimated costs. |
| `estimateSavings(monthlyKwh, currentRatePerKwh, region, shiftablePeakPercent)` | Four parameters | Estimates financial savings and environmental benefits. |

### Supported Regions

The current sample dataset covers:

- US-EAST
- US-WEST
- EU-CENTRAL
- UK
- IN-WEST
- GLOBAL

**Data limitation:** Tariffs, provider plans, and related energy values are based on a documented 2026 baseline sample dataset. They are not live utility quotations or real-time market feeds.

---

## 10. AI Agent and MCP Integration

### Dynamic MCP Discovery

The MCP client initializes a Streamable HTTP session with GraftCode Gateway and retrieves available tool definitions through the standard `tools/list` operation.

The agent does not require manually maintained function schemas for the seven energy methods.

### Gemini Function Calling

The discovered MCP schemas are converted into Gemini-compatible function declarations using the Google GenAI SDK.

When Gemini requests a function call:

1. The agent identifies the requested function.
2. The corresponding MCP tool is validated.
3. The tool is executed through GraftCode Gateway.
4. The response is converted into a supported Gemini function-response format.
5. The conversation continues until Gemini generates a final response.

The implementation preserves relevant model candidate content and supports parallel execution of multiple function calls within the same response.

### Agent Execution Modes

| Provider | Description |
|---|---|
| Gemini | Primary AI reasoning and function-calling provider |
| OpenAI | Optional alternative provider integration |
| Local Planner | Rule-based natural-language intent recognition and MCP execution |

---

## 11. Project Structure

```text
js-energy-service/
│
├── index.js
│
├── internal/
│   └── energyData.js
│
├── scripts/
│   └── start-gateway.js
│
├── src/
│   ├── config/
│   │   └── env.js
│   │
│   ├── agent/
│   │   ├── mcpClient.js
│   │   ├── energyAgent.js
│   │   └── cli.js
│   │
│   └── web/
│       └── server.js
│
├── public/
│   ├── index.html
│   ├── styles.css
│   └── app.js
│
├── test/
│   ├── energyCalculator.test.js
│   └── mcpAgentIntegration.test.js
│
├── mcp.json
├── .env.example
├── .gitignore
├── .dockerignore
├── Dockerfile
├── package.json
├── package-lock.json
└── README.md
```

### Core Components

| File | Description |
|---|---|
| `index.js` | Public energy calculation service |
| `internal/energyData.js` | Regional tariff data, provider information, and validation |
| `scripts/start-gateway.js` | GraftCode Gateway initialization |
| `src/config/env.js` | Environment configuration and secret redaction |
| `src/agent/mcpClient.js` | MCP communication and session handling |
| `src/agent/energyAgent.js` | AI agent orchestration |
| `src/agent/cli.js` | Command-line interface |
| `src/web/server.js` | Web server and application API |
| `public/index.html` | Dashboard structure |
| `public/styles.css` | Interface styling |
| `public/app.js` | Dashboard interactions and visualizations |
| `test/` | Automated test suites |

---

## 12. Installation and Configuration

### Prerequisites

- Node.js 24 or compatible runtime.
- npm.
- GraftCode Gateway executable.
- Google Gemini API key.
- Git.

### Clone the Repository

```bash
git clone https://github.com/utkarshStudio/Energy-Intelligence-Agent.git

cd Energy-Intelligence-Agent
```

### Install Dependencies

```bash
npm install
```

### Configure GraftCode Gateway

Download the appropriate GraftCode Gateway executable for the operating system and place it in the project root.

On Windows, the executable should be named:

```text
gg.exe
```

### Configure Environment Variables

Create the local environment configuration:

```powershell
Copy-Item .env.example .env
```

Configure the required credentials and settings in `.env`.

Example configuration:

```env
GEMINI_API_KEY=your_gemini_api_key
GEMINI_MODEL=gemini-3.5-flash-lite
AGENT_PROVIDER=gemini

GRAFT_WS_PORT=8080
GRAFT_HTTP_PORT=8081

MCP_CONFIG_PATH=./mcp.json
MCP_SERVER_NAME=graftcode-energy-service
MCP_SERVER_URL=http://localhost:8080/mcp

WEB_PORT=3000
```

If required, configure `GRAFT_PROJECT_KEY` using the supported `username:token` format.

Credentials must remain in the local environment file and must never be committed to version control.

---

## 13. Application Execution

The local application requires separate Gateway and web server processes.

**Terminal 1 — GraftCode Gateway**

```bash
npm run graft:host
```

**Terminal 2 — Web Application**

```bash
npm run web
```

Access the dashboard:

```text
http://localhost:3000
```

**Optional — Command-Line Agent**

```bash
npm run agent -- "Calculate energy cost for 250 kWh in US-EAST during peak hours"
```

The Gateway must remain active while the dashboard or CLI uses MCP tools.

---

## 14. API Documentation

The Node.js web server provides the following application endpoints.

| HTTP Method | Endpoint | Description |
|---|---|---|
| GET | `/api/agent/status` | Retrieves Gateway connectivity, agent status, and discovered tools. |
| POST | `/api/agent/ask` | Processes a natural-language request through the AI agent. |
| POST | `/api/agent/tool` | Executes a specified MCP tool. |

### Example AI Request

**Endpoint**

```http
POST /api/agent/ask
Content-Type: application/json
```

**Request Body**

```json
{
  "query": "Calculate energy cost for 250 kWh in US-EAST during peak hours"
}
```

**Response Structure**

```json
{
  "mode": "gemini",
  "model": "gemini-3.5-flash-lite",
  "query": "Calculate energy cost for 250 kWh in US-EAST during peak hours",
  "answer": "Energy cost analysis...",
  "toolCalls": []
}
```

The response illustrates the API structure. Actual results depend on the executed MCP tools and model response.

---

## 15. Testing and Validation

The application uses the built-in Node.js testing framework.

### Test Execution

Run the complete test suite:

```bash
npm run test:all
```

Run unit tests:

```bash
npm run test:unit
```

Run integration tests:

```bash
npm run test:integration
```

Integration tests require an active GraftCode Gateway.

### Test Coverage

| Test Suite | Coverage |
|---|---|
| `energyCalculator.test.js` | Energy calculations, regional tariffs, validation, consumption analysis, provider comparison, and savings estimation |
| `mcpAgentIntegration.test.js` | Gateway connectivity, MCP discovery, tool execution, Gemini function calling, fallback behavior, and HTTP endpoints |

### Verification Results

The latest recorded verification reported:

| Metric | Result |
|---|---:|
| Total Tests | 23 |
| Passed | 23 |
| Failed | 0 |
| Skipped | 0 |

Additional live verification covered Gateway connectivity, discovery of all seven MCP tools, individual tool execution, and Gemini-based agent requests.

---

## 16. Security Considerations

The implementation incorporates several security measures:

- Environment files are excluded through `.gitignore`.
- Runtime logs redact configured secret values.
- API responses avoid exposing raw project credentials.
- Dynamic frontend content is escaped before HTML rendering.
- Static file handling includes path-traversal protection.

Additional measures are required before public production deployment:

- Restrict Gateway CORS origins.
- Implement authentication and API rate limiting.
- Secure externally accessible MCP communication using HTTPS.
- Store credentials using an appropriate secrets-management mechanism.

---

## 17. Current Limitations

The following limitations apply to the current implementation:

1. Energy tariffs and provider information use a static sample dataset rather than live utility feeds.
2. Conversation history is not automatically persisted across separate AI Copilot requests.
3. The optional OpenAI integration has not received equivalent automated testing.
4. Hosted deployment of the complete Gateway and dashboard architecture has not yet been verified.
5. Browser-level automated visual testing remains pending.

---

## 18. Future Scope

Potential enhancements include:

- Integration with real-time electricity pricing and carbon-intensity APIs.
- Persistent multi-turn conversational memory.
- Unified deployment of the Gateway and web application.
- Authentication and rate limiting for public access.
- Streaming AI responses and real-time tool execution updates.
- Expanded browser automation and end-to-end testing.
- Advanced forecasting and predictive energy optimization.

---

## 19. Conclusion

Energy Intelligence Agent demonstrates an integrated approach to combining JavaScript business services, automatic MCP exposure, and AI-driven function orchestration.

By using GraftCode Gateway to expose existing business methods as MCP tools, the system reduces the need for manually maintained integration layers. Google Gemini dynamically discovers and invokes these tools to perform energy calculations and generate analytical responses.

The resulting architecture provides a foundation for extensible AI-enabled energy analysis, combining domain-specific computation, standardized tool communication, and an interactive decision-support interface.

---

## 20. Project Information

| Attribute | Details |
|---|---|
| Project Name | Energy Intelligence Agent |
| Track | AI Agents & MCP |
| Problem Statement | PS11 |
| Runtime | Node.js |
| Programming Language | JavaScript |
| AI Provider | Google Gemini |
| MCP Infrastructure | GraftCode Gateway |
| Repository | [Energy Intelligence Agent](https://github.com/utkarshStudio/Energy-Intelligence-Agent) |
| License | Not yet specified |

**Development Initiative:** Build with GraftCode
