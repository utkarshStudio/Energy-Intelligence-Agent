const STATUS_POLL_INTERVAL_MS = 5000;
const TELEMETRY_POLL_INTERVAL_MS = 15000;

const state = {
  connectionStatus: "connecting", // "connecting" | "live" | "offline"
  connected: false,
  activeView: "overview",
  telemetryChartMode: "wave", // "wave" | "bar"
  regions: [],
  activeRegion: "US-EAST",
  discoveredTools: [],
  traceCount: 0,
  mode: "auto",
  model: "--",
  projectKeyValidFormat: false,
  mcpUrl: "http://localhost:8080/mcp",
  lastSyncedAt: null,
  cache: {
    spotPrice: null,
    tariff: null,
    cost: null,
    consumption: null,
    consumptionReadings: "",
    providers: null,
    savings: null,
  },
};

const gatewayStatusEl = document.getElementById("gateway-status");
const liveClockEl = document.getElementById("live-clock");
const lastSyncLabelEl = document.getElementById("last-sync-label");
const llmStatusEl = document.getElementById("llm-status");
const dockModelPillEl = document.getElementById("dock-model-pill");
const projectKeyStatusEl = document.getElementById("project-key-status");
const spotValueEl = document.getElementById("spot-value");
const mcpEndpointLabelEl = document.getElementById("mcp-endpoint-label");
const discoveredToolsEl = document.getElementById("discovered-tools-list");
const toolsCountBadgeEl = document.getElementById("tools-count-badge");
const optimizerToolsPillEl = document.getElementById("optimizer-tools-pill");
const chatModeBadgeEl = document.getElementById("chat-mode-badge");
const traceCountBadgeEl = document.getElementById("trace-count-badge");
const traceLogEl = document.getElementById("mcp-trace-log");
const chatMessagesEl = document.getElementById("chat-messages");
const offlineBannerEl = document.getElementById("offline-banner");
const offlineTitleEl = document.getElementById("offline-title");
const offlineDetailEl = document.getElementById("offline-detail");
const retryConnectBtnEl = document.getElementById("retry-connect-btn");
const clearCacheBtnEl = document.getElementById("clear-cache-btn");
const globalRegionSelectEl = document.getElementById("global-region-select");
const themeToggleBtnEl = document.getElementById("theme-toggle-btn");
const themeToggleLabelEl = document.getElementById("theme-toggle-label");
const floatingCopilotBtnEl = document.getElementById("floating-copilot-launcher");

let traceInitialized = false;
let savingsDebounceTimer = null;
let connectInFlight = false;
let statusPollInFlight = false;
let telemetryRefreshInFlight = false;
let lastTelemetryRefreshAt = 0;

function escapeHtml(text) {
  return String(text ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function formatLocalTime(date = new Date()) {
  return date.toLocaleTimeString([], {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function updateLiveClockDisplay() {
  const nowStr = formatLocalTime(new Date());
  if (liveClockEl) liveClockEl.textContent = nowStr;
}

function startLiveClock() {
  updateLiveClockDisplay();
  setInterval(updateLiveClockDisplay, 1000);
}

function markSyncedTimestamp() {
  const nowStr = formatLocalTime(new Date());
  state.lastSyncedAt = nowStr;
  if (gatewayStatusEl && state.connectionStatus === "live") {
    gatewayStatusEl.setAttribute("title", `GraftCode MCP connected · Synced at ${nowStr}`);
  }
  if (lastSyncLabelEl) {
    lastSyncLabelEl.textContent = `Last sync: ${nowStr}`;
  }
}

function getActiveTheme() {
  try {
    const stored = localStorage.getItem("color-scheme");
    if (stored === "light" || stored === "dark") {
      return stored;
    }
  } catch {}
  return "dark";
}

function applyColorScheme(storedValue) {
  const target = storedValue === "light" || storedValue === "dark" ? storedValue : "dark";
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) meta.setAttribute("content", target);
  document.documentElement.dataset.theme = target;

  const isDark = target === "dark";
  themeToggleLabelEl.textContent = isDark ? "DARK" : "LIGHT";
  themeToggleBtnEl.setAttribute("aria-checked", isDark ? "true" : "false");
  const label = isDark
    ? "Dark mode active. Switch to light mode"
    : "Light mode active. Switch to dark mode";
  themeToggleBtnEl.setAttribute("aria-label", label);
  themeToggleBtnEl.setAttribute("title", label);
}

function toggleColorScheme() {
  const target = getActiveTheme() === "dark" ? "light" : "dark";
  try {
    localStorage.setItem("color-scheme", target);
  } catch {}
  applyColorScheme(target);
}

function setupThemeSwitcher() {
  let initialStored = null;
  try {
    initialStored = localStorage.getItem("color-scheme");
  } catch {}
  applyColorScheme(initialStored);

  themeToggleBtnEl.addEventListener("click", toggleColorScheme);

  window.addEventListener("storage", (e) => {
    if (e.key === "color-scheme") {
      applyColorScheme(e.newValue);
    }
  });
}

function hasCachedData() {
  return Boolean(
    state.cache.tariff ||
      state.cache.cost ||
      state.cache.consumption ||
      state.cache.providers ||
      state.cache.savings
  );
}

function renderMarkdownSafe(raw) {
  const escaped = escapeHtml(raw);
  const lines = escaped.split(/\r?\n/);
  const blocks = [];
  let inList = false;

  const formatInline = (s) =>
    s
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/\*([^*]+)\*/g, "<em>$1</em>");

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      if (inList) {
        blocks.push("</ul>");
        inList = false;
      }
      continue;
    }

    if (/^#{1,4}\s+/.test(trimmed)) {
      if (inList) {
        blocks.push("</ul>");
        inList = false;
      }
      blocks.push(`<h4>${formatInline(trimmed.replace(/^#{1,4}\s+/, ""))}</h4>`);
      continue;
    }

    if (/^[-*]\s+/.test(trimmed)) {
      if (!inList) {
        blocks.push("<ul>");
        inList = true;
      }
      blocks.push(`<li>${formatInline(trimmed.replace(/^[-*]\s+/, ""))}</li>`);
      continue;
    }

    if (inList) {
      blocks.push("</ul>");
      inList = false;
    }
    blocks.push(`<p>${formatInline(trimmed)}</p>`);
  }

  if (inList) blocks.push("</ul>");
  return blocks.join("");
}

function syncViewportHeaderOffset() {
  const topbar = document.querySelector?.(".arc-topbar");
  const banner = document.getElementById("offline-banner");
  const topH = topbar?.getBoundingClientRect?.().height || 0;
  const bannerH =
    banner && !banner.hidden ? banner.getBoundingClientRect?.().height || 0 : 0;
  const total = Math.ceil(topH + bannerH);
  if (total > 0 && document.documentElement?.style?.setProperty) {
    document.documentElement.style.setProperty("--optimizer-offset", `${total}px`);
  }
}

function setActiveView(viewKey) {
  const target = document.getElementById(`view-${viewKey}`);
  if (!target) return;
  state.activeView = viewKey;

  document.querySelectorAll(".top-nav-link").forEach((btn) => {
    const active = btn.dataset.view === viewKey;
    btn.classList.toggle("is-active", active);
    if (active) btn.setAttribute("aria-current", "page");
    else btn.removeAttribute("aria-current");
  });

  document.querySelectorAll(".arc-view").forEach((sec) => {
    const active = sec.id === `view-${viewKey}`;
    sec.classList.toggle("is-active", active);
    sec.hidden = !active;
  });

  if (viewKey === "optimizer") {
    window.scrollTo(0, 0);
  } else {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  if (document.body?.classList) {
    document.body.classList.toggle("optimizer-mode", viewKey === "optimizer");
  }

  if (floatingCopilotBtnEl) {
    floatingCopilotBtnEl.hidden = viewKey === "optimizer";
  }

  syncViewportHeaderOffset();
}

function setOptimizerMobilePanel(panelKey) {
  const layout = document.querySelector(".optimizer-layout");
  if (!layout) return;
  layout.dataset.mobilePanel = panelKey;
  document.querySelectorAll(".opt-mobile-tab").forEach((tab) => {
    const active = tab.dataset.optTab === panelKey;
    tab.classList.toggle("is-active", active);
    tab.setAttribute("aria-selected", active ? "true" : "false");
  });
}

function renderLoadingSkeletons() {
  const targets = [
    "overview-tariff-body",
    "overview-cost-body",
    "overview-telemetry-body",
    "overview-providers-body",
    "overview-savings-body",
  ];
  for (const id of targets) {
    const el = document.getElementById(id);
    if (el && !hasCachedData()) {
      el.innerHTML = `
        <div class="skeleton-stack" aria-hidden="true">
          <div class="skeleton-block" style="inline-size: 62%;"></div>
          <div class="skeleton-block skeleton-tall"></div>
        </div>
      `;
    }
  }
}

function renderEmptyPanel(targetId, toolName, description) {
  const el = document.getElementById(targetId);
  if (!el) return;
  el.innerHTML = `
    <div class="empty-panel-state">
      <strong>Awaiting Live Data (${escapeHtml(toolName)})</strong>
      <span>${escapeHtml(description)} once Gateway is online (<code class="mono">npm run graft:host</code>).</span>
    </div>
  `;
}

function resetOverviewKpisToEmpty() {
  const fields = [
    ["ov-cost-val", "--"],
    ["ov-cost-sub", "Waiting for calculateEnergyCost"],
    ["ov-eff-val", "--"],
    ["ov-eff-sub", "Waiting for analyzeConsumption"],
    ["ov-plan-val", "--"],
    ["ov-plan-sub", "Waiting for compareProviders"],
    ["ov-save-val", "--"],
    ["ov-save-sub", "Waiting for estimateSavings"],
  ];
  for (const [id, val] of fields) {
    const node = document.getElementById(id);
    if (node) node.textContent = val;
  }
  document.getElementById("hero-core-efficiency").textContent = "Offline";
}

function renderAllEmptyStates() {
  resetOverviewKpisToEmpty();
  renderEmptyPanel("overview-tariff-body", "getRegionalTariff", "Regional TOU tariff schedule loads");
  renderEmptyPanel("overview-cost-body", "calculateEnergyCost", "Itemized cost ring chart loads");
  renderEmptyPanel("overview-telemetry-body", "analyzeConsumption", "Energy consumption waveform loads");
  renderEmptyPanel("overview-providers-body", "compareProviders", "Utility plan comparison loads");
  renderEmptyPanel("overview-savings-body", "estimateSavings", "Annual savings & CO₂ impact load");
  renderEmptyPanel("cost-result", "calculateEnergyCost", "Run a calculation when Gateway is online");
  renderEmptyPanel("tariff-detail-result", "getRegionalTariff", "Regional tariff tiers load");
  renderEmptyPanel("consumption-result", "analyzeConsumption", "Hourly waveform & anomaly chart load");
  renderEmptyPanel("providers-result", "compareProviders", "Regional utility benchmark loads");
  renderEmptyPanel("savings-result", "estimateSavings", "Savings & load-shift waterfall loads");
}

function cachedWatermarkHtml(isCached) {
  if (!isCached) return "";
  return `<span class="cached-watermark mono">Cached (${escapeHtml(state.lastSyncedAt || "earlier")}) · Gateway offline</span>`;
}

function updateCachedOrEmptyViews() {
  if (state.connectionStatus !== "offline") return;

  if (!hasCachedData()) {
    renderAllEmptyStates();
    return;
  }

  const stamp = state.lastSyncedAt || "earlier";
  if (state.cache.cost) {
    document.getElementById("ov-cost-sub").textContent = `Cached (${stamp}) · ${state.cache.cost.region}`;
    renderCostVisualization(state.cache.cost, "overview-cost-body", true);
    renderCostVisualization(state.cache.cost, "cost-result", true);
  }
  if (state.cache.tariff) {
    renderTariffMatrix(state.cache.tariff, "overview-tariff-body", true);
    renderTariffMatrix(state.cache.tariff, "tariff-detail-result", true);
  }
  if (state.cache.consumption) {
    document.getElementById("ov-eff-sub").textContent = `Cached (${stamp}) · LF ${state.cache.consumption.loadFactor}`;
    renderConsumptionResult(state.cache.consumption, state.cache.consumptionReadings, "overview-telemetry-body", true);
    renderConsumptionResult(state.cache.consumption, state.cache.consumptionReadings, "consumption-result", true);
  }
  if (state.cache.providers) {
    document.getElementById("ov-plan-sub").textContent = `Cached (${stamp}) · ${state.cache.providers.cheapestPlanName}`;
    renderProvidersCompact(state.cache.providers, "overview-providers-body", true);
    renderProvidersResult(state.cache.providers, true);
  }
  if (state.cache.savings) {
    document.getElementById("ov-save-sub").textContent = `Cached (${stamp}) · ${state.cache.savings.savingsPercent}% lower`;
    renderSavingsCompact(state.cache.savings, "overview-savings-body", true);
    renderSavingsResult(state.cache.savings, true);
  }
}

function applyAuthoritativeStatus(status) {
  state.mode = status.mode || "--";
  state.model = status.model || "--";
  state.mcpUrl = status.mcpUrl || state.mcpUrl;
  state.projectKeyValidFormat = Boolean(status.projectKeyValidFormat);
  state.discoveredTools = status.discoveredTools || [];

  const modelUpper = String(state.model).toUpperCase();
  const toolCount = state.discoveredTools.length;

  llmStatusEl.textContent = `AI: ${state.model}`;
  if (dockModelPillEl) {
    dockModelPillEl.textContent =
      state.mode === "gemini" ? `Gemini · ${state.model}` : `${String(state.mode)} Ready`;
  }
  document.getElementById("sys-model-val").textContent = state.model;
  document.getElementById("hero-ai-model").textContent = state.model;
  projectKeyStatusEl.textContent = status.projectKeyValidFormat ? "Portal Active" : "Standalone";
  document.getElementById("hero-auth-state").textContent = state.projectKeyValidFormat
    ? "Portal Active"
    : "Local";
  chatModeBadgeEl.textContent =
    state.mode === "gemini" ? `Gemini · ${state.model}` : String(state.mode);
  if (optimizerToolsPillEl) {
    optimizerToolsPillEl.textContent = `${toolCount} MCP Tools`;
  }
  mcpEndpointLabelEl.textContent = state.mcpUrl;
  toolsCountBadgeEl.textContent = String(toolCount);
  document.getElementById("hero-tool-count").textContent = `${toolCount} Discovered`;
}

function setConnectionState(status, details = {}) {
  state.connectionStatus = status;
  state.connected = status === "live";

  gatewayStatusEl.classList.remove("is-live", "is-cached", "is-offline");

  if (status === "connecting") {
    gatewayStatusEl.innerHTML =
      '<span class="status-led led-pending" aria-hidden="true"></span><span>Connecting</span>';
    gatewayStatusEl.setAttribute("title", "Checking GraftCode MCP Gateway connection");
    retryConnectBtnEl.disabled = true;
    retryConnectBtnEl.textContent = "Checking…";
    document.getElementById("sys-conn-val").textContent = "Connecting";
    renderLoadingSkeletons();
    return;
  }

  retryConnectBtnEl.disabled = false;
  retryConnectBtnEl.textContent = "Retry Connection";

  if (status === "live") {
    gatewayStatusEl.classList.add("is-live");
    gatewayStatusEl.innerHTML =
      '<span class="status-led led-ok" aria-hidden="true"></span><span>Live</span>';
    offlineBannerEl.hidden = true;
    clearCacheBtnEl.hidden = true;
    markSyncedTimestamp();
    document.getElementById("sys-conn-val").textContent = "Online";
    syncViewportHeaderOffset();
    return;
  }

  gatewayStatusEl.classList.add("is-offline");
  gatewayStatusEl.innerHTML =
    '<span class="status-led led-error" aria-hidden="true"></span><span>Offline</span>';
  document.getElementById("sys-conn-val").textContent = "Offline";
  llmStatusEl.textContent = "AI: Standby";
  if (dockModelPillEl) dockModelPillEl.textContent = "Gateway Offline";
  projectKeyStatusEl.textContent = "Unverified";
  document.getElementById("hero-ai-model").textContent = "Standby";
  document.getElementById("hero-auth-state").textContent = "Unverified";
  if (optimizerToolsPillEl) optimizerToolsPillEl.textContent = "0 MCP Tools";

  const cached = hasCachedData();
  if (cached && state.cache.spotPrice !== null) {
    spotValueEl.textContent = `${state.cache.spotPrice}¢ (Cached)`;
  } else {
    spotValueEl.textContent = "--";
  }

  offlineBannerEl.hidden = false;
  clearCacheBtnEl.hidden = !cached;

  if (cached) {
    gatewayStatusEl.setAttribute(
      "title",
      `Gateway offline · Showing cached values from ${state.lastSyncedAt || "earlier"}`
    );
    offlineTitleEl.innerHTML = `MCP Gateway Offline (${escapeHtml(state.mcpUrl)}) · Showing Cached Data`;
    offlineDetailEl.innerHTML = `Values below were synced at <strong>${escapeHtml(state.lastSyncedAt)}</strong> and are not live. Start Gateway via <code class="mono">npm run graft:host</code> — auto-reconnecting every 5s.`;
  } else {
    gatewayStatusEl.setAttribute("title", "GraftCode MCP Gateway offline");
    offlineTitleEl.innerHTML = `MCP Gateway Offline (${escapeHtml(state.mcpUrl)})`;
    offlineDetailEl.innerHTML = `${escapeHtml(details.reason || "No live MCP data available.")} Start Gateway via <code class="mono">npm run graft:host</code> — auto-reconnecting every 5s.`;
    setOfflineRegionPlaceholders();
    toolsCountBadgeEl.textContent = "0";
    document.getElementById("hero-tool-count").textContent = "0 Discovered";
    discoveredToolsEl.innerHTML =
      '<p class="empty-state">Gateway offline. Connect GraftCode Gateway to discover MCP tools.</p>';
  }

  updateCachedOrEmptyViews();
  syncViewportHeaderOffset();
}

function addTraceEntry({ source, toolName, args, isError, data, durationMs }) {
  if (!traceInitialized) {
    traceLogEl.innerHTML = "";
    traceInitialized = true;
  }

  state.traceCount += 1;
  traceCountBadgeEl.textContent = `${state.traceCount} ${state.traceCount === 1 ? "Call" : "Calls"}`;

  const card = document.createElement("div");
  card.className = `trace-card${isError ? " trace-is-error" : ""}`;
  const statusColor = isError ? "color: var(--danger);" : "color: var(--accent-ink);";
  const statusText = isError ? "ERR" : "OK";
  const timeText = formatLocalTime(new Date());
  const latencyText = typeof durationMs === "number" ? `${durationMs}ms` : "";

  card.innerHTML = `
    <div class="trace-card-head mono">
      <span><strong class="accent-text">${escapeHtml(toolName)}</strong> · ${escapeHtml(source)}</span>
      <span style="${statusColor}">${statusText} ${escapeHtml(latencyText)} · ${escapeHtml(timeText)}</span>
    </div>
    <details class="trace-details">
      <summary class="mono">Inspect arguments &amp; response</summary>
      <pre class="trace-pre mono">${escapeHtml(
        JSON.stringify({ arguments: args, result: data }, null, 2)
      )}</pre>
    </details>
  `;
  traceLogEl.prepend(card);
}

async function callMcpTool(toolName, args, source = "Workbench", options = {}) {
  const { recordTrace = true } = options;
  const started = performance.now();
  let res;
  try {
    res = await fetch("/api/agent/tool", {
      method: "POST",
      cache: "no-store",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ toolName, arguments: args }),
    });
  } catch (networkErr) {
    setConnectionState("offline", { reason: networkErr.message });
    throw new Error("Dashboard server unreachable.");
  }

  const payload = await res.json();
  const durationMs = Math.round(performance.now() - started);

  if (
    res.status === 503 ||
    payload.offline ||
    /fetch failed|ECONNREFUSED|unreachable|MCP HTTP 5\d\d/i.test(payload.error || "")
  ) {
    setConnectionState("offline", { reason: payload.error });
    throw new Error(payload.error || "GraftCode Gateway is offline.");
  }

  if (!res.ok && !payload.isError) {
    throw new Error(payload.error || `HTTP ${res.status}`);
  }

  if (recordTrace) {
    addTraceEntry({
      source,
      toolName,
      args,
      isError: Boolean(payload.isError),
      data: payload.data ?? payload.rawText ?? payload.error,
      durationMs,
    });
  }

  if (payload.isError) {
    throw new Error(payload.rawText || "MCP tool returned an error.");
  }
  return payload.data;
}

function populateRegionSelects(regions) {
  state.regions = regions;
  document.querySelectorAll(".region-select").forEach((select) => {
    const current = regions.includes(select.value)
      ? select.value
      : regions.includes(state.activeRegion)
      ? state.activeRegion
      : regions[0];
    select.innerHTML = regions
      .map(
        (r) =>
          `<option value="${escapeHtml(r)}"${r === current ? " selected" : ""}>${escapeHtml(r)}</option>`
      )
      .join("");
    select.disabled = false;
  });
}

function setOfflineRegionPlaceholders() {
  document.querySelectorAll(".region-select").forEach((select) => {
    select.innerHTML = '<option value="">OFFLINE</option>';
    select.disabled = true;
  });
}

function renderTariffMatrix(t, targetId, isCached = false) {
  const maxRate = Math.max(
    t.peakRatePerKwh,
    t.baseRatePerKwh,
    t.shoulderRatePerKwh,
    t.offPeakRatePerKwh,
    0.01
  );
  const tiers = [
    { label: "OFF-PEAK", val: t.offPeakRatePerKwh, color: "var(--emerald)" },
    { label: "SHOULDER", val: t.shoulderRatePerKwh, color: "color-mix(in srgb, var(--emerald) 65%, var(--border-strong))" },
    { label: "STANDARD", val: t.baseRatePerKwh, color: "color-mix(in srgb, var(--accent) 75%, var(--emerald))" },
    { label: "PEAK", val: t.peakRatePerKwh, color: "var(--accent)" },
  ];

  const rowsHtml = tiers
    .map((tier) => {
      const pct = Math.max(10, Math.round((tier.val / maxRate) * 100));
      return `
        <div class="tariff-row">
          <span class="mono muted-xs">${escapeHtml(tier.label)}</span>
          <div class="bar-track"><div class="bar-fill" style="inline-size:${pct}%; background:${tier.color};"></div></div>
          <span class="mono">${escapeHtml(tier.val)} ${escapeHtml(t.currency)}</span>
        </div>`;
    })
    .join("");

  document.getElementById(targetId).innerHTML = `
    ${cachedWatermarkHtml(isCached)}
    <div class="tariff-ladder">${rowsHtml}</div>
    <div class="metric-grid">
      <div class="metric-tile">
        <span class="metric-tile-label">Fixed / Mo</span>
        <span class="metric-tile-val">${escapeHtml(t.fixedMonthlyFee)} ${escapeHtml(t.currency)}</span>
      </div>
      <div class="metric-tile">
        <span class="metric-tile-label">Grid / kWh</span>
        <span class="metric-tile-val">${escapeHtml(t.gridFeePerKwh)} ${escapeHtml(t.currency)}</span>
      </div>
      <div class="metric-tile">
        <span class="metric-tile-label">Tax</span>
        <span class="metric-tile-val">${escapeHtml(t.taxRatePercent)}%</span>
      </div>
      <div class="metric-tile">
        <span class="metric-tile-label">CO₂ Intensity</span>
        <span class="metric-tile-val">${escapeHtml(t.co2KgPerKwh)} kg</span>
      </div>
    </div>
  `;
}

function buildDonutSvg(segments, totalLabel, subLabel) {
  const radius = 58;
  const circumference = 2 * Math.PI * radius;
  const total = segments.reduce((acc, s) => acc + Math.max(0, s.value), 0) || 1;
  let offset = 0;

  const circles = segments
    .map((seg) => {
      const len = (Math.max(0, seg.value) / total) * circumference;
      const circle = `<circle cx="79" cy="79" r="${radius}" fill="none" stroke="${seg.color}" stroke-width="12" stroke-dasharray="${len.toFixed(2)} ${circumference.toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 79 79)"/>`;
      offset += len;
      return circle;
    })
    .join("");

  return `
    <div class="donut-layout">
      <div class="donut-wrap">
        <svg viewBox="0 0 158 158" width="158" height="158" role="img" aria-label="Cost composition chart">
          <circle cx="79" cy="79" r="${radius}" fill="none" stroke="var(--border)" stroke-width="12"/>
          ${circles}
        </svg>
        <div class="donut-center">
          <span class="donut-total mono accent-text">${escapeHtml(totalLabel)}</span>
          <span class="donut-caption mono">${escapeHtml(subLabel)}</span>
        </div>
      </div>
      <div class="ledger-list">
        ${segments
          .map(
            (seg) => `
          <div class="ledger-row">
            <span class="ledger-key"><span class="swatch" style="background:${seg.color};"></span>${escapeHtml(seg.label)}</span>
            <strong class="mono">${escapeHtml(seg.formatted)}</strong>
          </div>`
          )
          .join("")}
      </div>
    </div>
  `;
}

function renderCostVisualization(d, targetId, isCached = false) {
  const donut = buildDonutSvg(
    [
      { label: "Energy Charge", value: d.energyCharge, formatted: `${d.energyCharge} ${d.currency}`, color: "var(--accent)" },
      { label: "Grid Fee", value: d.gridDeliveryFee, formatted: `${d.gridDeliveryFee} ${d.currency}`, color: "var(--emerald)" },
      { label: "Tax", value: d.taxAmount, formatted: `${d.taxAmount} ${d.currency}`, color: "var(--text-secondary)" },
    ],
    `${d.totalCost} ${d.currency}`,
    `${d.kwh} kWh`
  );

  document.getElementById(targetId).innerHTML = `
    ${cachedWatermarkHtml(isCached)}
    ${donut}
    <div class="metric-grid">
      <div class="metric-tile">
        <span class="metric-tile-label">Unit Rate</span>
        <span class="metric-tile-val">${escapeHtml(d.unitRatePerKwh)} ${escapeHtml(d.currency)}</span>
      </div>
      <div class="metric-tile">
        <span class="metric-tile-label">Effective Rate</span>
        <span class="metric-tile-val">${escapeHtml(d.effectiveRatePerKwh)} ${escapeHtml(d.currency)}</span>
      </div>
      <div class="metric-tile">
        <span class="metric-tile-label">Estimated CO₂</span>
        <span class="metric-tile-val">${escapeHtml(d.estimatedCo2Kg)} kg</span>
      </div>
    </div>
  `;
}

function buildConsumptionChart(d, readingsInput) {
  const readings = String(readingsInput)
    .split(",")
    .map((x) => Number(x.trim()))
    .filter((n) => Number.isFinite(n));

  const w = 920;
  const h = 250;
  const padL = 48;
  const padR = 24;
  const padT = 28;
  const padB = 34;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const anomalyThreshold = d.averageKwh * 1.5;
  const maxY = Math.max(...readings, anomalyThreshold, 1) * 1.18;
  const anomalySet = new Set(d.anomalyHourIndices || []);

  const yPos = (v) => padT + plotH - (v / maxY) * plotH;
  const gridLines = [0, 0.25, 0.5, 0.75, 1]
    .map((frac) => {
      const val = maxY * frac;
      const y = yPos(val);
      return `
        <line x1="${padL}" y1="${y.toFixed(1)}" x2="${w - padR}" y2="${y.toFixed(1)}" stroke="var(--border)" stroke-width="1"/>
        <text x="${padL - 8}" y="${(y + 3.5).toFixed(1)}" text-anchor="end" fill="var(--text-secondary)" font-size="11" font-family="JetBrains Mono, monospace">${val.toFixed(1)}</text>
      `;
    })
    .join("");

  const avgY = yPos(d.averageKwh);
  const thrY = yPos(anomalyThreshold);
  const step = readings.length > 1 ? plotW / (readings.length - 1) : plotW;

  let seriesSvg = "";
  if (state.telemetryChartMode === "wave" && readings.length > 1) {
    const pts = readings.map((val, i) => ({
      x: padL + i * step,
      y: yPos(val),
      val,
      idx: i,
    }));

    let pathD = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
    for (let i = 0; i < pts.length - 1; i += 1) {
      const p0 = pts[i];
      const p1 = pts[i + 1];
      const cx = (p0.x + p1.x) / 2;
      pathD += ` C ${cx.toFixed(1)} ${p0.y.toFixed(1)}, ${cx.toFixed(1)} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
    }
    const areaD = `${pathD} L ${pts[pts.length - 1].x.toFixed(1)} ${(padT + plotH).toFixed(1)} L ${pts[0].x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`;

    const nodes = pts
      .map((p) => {
        const isAnom = anomalySet.has(p.idx);
        const fill = isAnom ? "var(--accent)" : "var(--emerald)";
        const r = isAnom ? 5.5 : 4;
        return `
          <g>
            <title>H${p.idx}: ${p.val} kWh${isAnom ? " (ANOMALY > 1.5x AVG)" : ""}</title>
            <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${r}" fill="${fill}" stroke="var(--bg-inset)" stroke-width="1.8"/>
            <text x="${p.x.toFixed(1)}" y="${(p.y - 10).toFixed(1)}" text-anchor="middle" fill="${isAnom ? "var(--accent-ink)" : "var(--text-primary)"}" font-size="11" font-weight="600" font-family="JetBrains Mono, monospace">${p.val}</text>
            <text x="${p.x.toFixed(1)}" y="${h - 8}" text-anchor="middle" fill="var(--text-secondary)" font-size="10.5" font-family="JetBrains Mono, monospace">H${p.idx}</text>
          </g>
        `;
      })
      .join("");

    seriesSvg = `
      <defs>
        <linearGradient id="waveArea" x1="0" y1="${padT}" x2="0" y2="${padT + plotH}" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="var(--accent)" stop-opacity="0.22"/>
          <stop offset="100%" stop-color="var(--accent)" stop-opacity="0"/>
        </linearGradient>
      </defs>
      <path d="${areaD}" fill="url(#waveArea)"/>
      <path class="wave-stroke-anim" d="${pathD}" fill="none" stroke="var(--accent)" stroke-width="2.6" stroke-linecap="round"/>
      ${nodes}
    `;
  } else {
    const barStep = plotW / Math.max(readings.length, 1);
    const barW = Math.min(38, Math.max(12, barStep * 0.54));
    seriesSvg = readings
      .map((val, idx) => {
        const x = padL + idx * barStep + (barStep - barW) / 2;
        const y = yPos(val);
        const bh = Math.max(4, padT + plotH - y);
        const isAnom = anomalySet.has(idx);
        const fill = isAnom ? "var(--accent)" : "var(--emerald)";
        return `
          <g>
            <title>H${idx}: ${val} kWh${isAnom ? " (ANOMALY)" : ""}</title>
            <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${bh.toFixed(1)}" rx="6" fill="${fill}" opacity="${isAnom ? "1" : "0.78"}"/>
            <text x="${(x + barW / 2).toFixed(1)}" y="${(y - 7).toFixed(1)}" text-anchor="middle" fill="${isAnom ? "var(--accent-ink)" : "var(--text-primary)"}" font-size="11" font-weight="600" font-family="JetBrains Mono, monospace">${val}</text>
            <text x="${(x + barW / 2).toFixed(1)}" y="${h - 8}" text-anchor="middle" fill="var(--text-secondary)" font-size="10.5" font-family="JetBrains Mono, monospace">H${idx}</text>
          </g>
        `;
      })
      .join("");
  }

  return `
    <div class="chart-frame">
      <div class="chart-head mono">
        <div class="legend-row">
          <span class="legend-item"><span class="swatch" style="background:var(--accent);"></span>${state.telemetryChartMode === "wave" ? "ACTUAL WAVEFORM" : "ANOMALY (>1.5×)"}</span>
          <span class="legend-item"><span class="swatch" style="background:var(--emerald);"></span>BASELINE (${escapeHtml(d.averageKwh)} kWh)</span>
          <span class="legend-item"><span class="swatch" style="background:var(--text-secondary);"></span>1.5× THRESHOLD</span>
        </div>
        <div class="chart-mode-toggle" role="group" aria-label="Chart Display Mode">
          <button type="button" class="chart-mode-btn${state.telemetryChartMode === "wave" ? " is-active" : ""}" data-chart-mode="wave">WAVEFORM</button>
          <button type="button" class="chart-mode-btn${state.telemetryChartMode === "bar" ? " is-active" : ""}" data-chart-mode="bar">BARS</button>
        </div>
      </div>
      <svg class="telemetry-svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="Energy consumption waveform chart">
        ${gridLines}
        <line x1="${padL}" y1="${avgY.toFixed(1)}" x2="${w - padR}" y2="${avgY.toFixed(1)}" stroke="var(--emerald)" stroke-opacity="0.65" stroke-width="1.3" stroke-dasharray="4 4"/>
        <line x1="${padL}" y1="${thrY.toFixed(1)}" x2="${w - padR}" y2="${thrY.toFixed(1)}" stroke="var(--text-secondary)" stroke-opacity="0.55" stroke-width="1.1" stroke-dasharray="3 3"/>
        ${seriesSvg}
      </svg>
    </div>
  `;
}

function attachChartModeListeners() {
  document.querySelectorAll("[data-chart-mode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.telemetryChartMode = btn.dataset.chartMode;
      if (state.cache.consumption) {
        const cached = state.connectionStatus === "offline";
        renderConsumptionResult(state.cache.consumption, state.cache.consumptionReadings, "overview-telemetry-body", cached);
        renderConsumptionResult(state.cache.consumption, state.cache.consumptionReadings, "consumption-result", cached);
      }
    });
  });
}

function renderConsumptionResult(d, readingsInput, targetId = "consumption-result", isCached = false) {
  document.getElementById(targetId).innerHTML = `
    ${cachedWatermarkHtml(isCached)}
    <div class="metric-grid">
      <div class="metric-tile">
        <span class="metric-tile-label">Total / Avg</span>
        <span class="metric-tile-val">${escapeHtml(d.totalKwh)} / ${escapeHtml(d.averageKwh)} kWh</span>
      </div>
      <div class="metric-tile">
        <span class="metric-tile-label">Peak Demand</span>
        <span class="metric-tile-val accent-text">${escapeHtml(d.peakKwh)} kWh (H${escapeHtml(d.peakHourIndex)})</span>
      </div>
      <div class="metric-tile">
        <span class="metric-tile-label">Load Factor</span>
        <span class="metric-tile-val">${escapeHtml(d.loadFactor)}</span>
      </div>
      <div class="metric-tile">
        <span class="metric-tile-label">Efficiency</span>
        <span class="metric-tile-val text-emerald">${escapeHtml(d.efficiencyRating)}</span>
      </div>
      <div class="metric-tile">
        <span class="metric-tile-label">Est. Cost / CO₂</span>
        <span class="metric-tile-val">${escapeHtml(d.estimatedTotalCost)} ${escapeHtml(d.currency)} · ${escapeHtml(d.estimatedCo2Kg)} kg</span>
      </div>
    </div>
    ${buildConsumptionChart(d, readingsInput)}
    <div class="callout ${d.efficiencyRating === "HIGH" ? "callout-lime" : ""}">${escapeHtml(d.recommendation)}</div>
  `;
  attachChartModeListeners();
}

function renderProvidersCompact(d, targetId, isCached = false) {
  const maxCost = Math.max(...(d.plans || []).map((p) => p.estimatedMonthlyCost), 1);
  const rows = (d.plans || [])
    .map((p) => {
      const pct = Math.max(12, Math.round((p.estimatedMonthlyCost / maxCost) * 100));
      const fullName = `${p.providerName} - ${p.planName}`;
      const isCheap = fullName === d.cheapestPlanName;
      return `
        <div class="tariff-row">
          <span class="mono" title="${escapeHtml(fullName)}">${escapeHtml(p.providerName.split(" ")[0])}</span>
          <div class="bar-track"><div class="bar-fill" style="inline-size:${pct}%; background:${isCheap ? "var(--accent)" : "var(--emerald)"};"></div></div>
          <span class="mono">${escapeHtml(p.estimatedMonthlyCost)} ${escapeHtml(d.currency)}</span>
        </div>`;
    })
    .join("");

  document.getElementById(targetId).innerHTML = `
    ${cachedWatermarkHtml(isCached)}
    <div class="tariff-ladder">${rows}</div>
    <div class="metric-grid">
      <div class="metric-tile">
        <span class="metric-tile-label">Cheapest Plan</span>
        <span class="metric-tile-val accent-text">${escapeHtml(d.cheapestMonthlyCost)} ${escapeHtml(d.currency)}</span>
      </div>
      <div class="metric-tile">
        <span class="metric-tile-label">Switch Spread</span>
        <span class="metric-tile-val">${escapeHtml(d.potentialSwitchSavings)} ${escapeHtml(d.currency)}/mo</span>
      </div>
    </div>
  `;
}

function renderProvidersResult(d, isCached = false) {
  const maxCost = Math.max(...(d.plans || []).map((p) => p.estimatedMonthlyCost), 1);
  const rowsHtml = (d.plans || [])
    .map((p) => {
      const fullName = `${p.providerName} - ${p.planName}`;
      const isCheapest = fullName === d.cheapestPlanName;
      const isGreenest = fullName === d.greenestPlanName;
      const costPct = Math.max(12, Math.round((p.estimatedMonthlyCost / maxCost) * 100));

      return `
        <tr>
          <td>
            <strong>${escapeHtml(p.providerName)}</strong><br>
            <span class="muted-xs">${escapeHtml(p.planName)}</span>
            ${isCheapest ? '<span class="plan-tag tag-cheap">CHEAPEST</span>' : ""}
            ${isGreenest ? '<span class="plan-tag tag-green">GREENEST</span>' : ""}
          </td>
          <td class="mono">${escapeHtml(p.ratePerKwh)} ${escapeHtml(d.currency)}</td>
          <td class="mono">${escapeHtml(p.fixedMonthlyFee)} ${escapeHtml(d.currency)}</td>
          <td>
            <div class="mini-bar-wrap">
              <strong class="mono">${escapeHtml(p.estimatedMonthlyCost)} ${escapeHtml(d.currency)}</strong>
              <div class="bar-track"><div class="bar-fill" style="inline-size:${costPct}%; background:${isCheapest ? "var(--accent)" : "var(--emerald)"};"></div></div>
            </div>
          </td>
          <td>
            <div class="mini-bar-wrap">
              <span class="mono">${escapeHtml(p.renewablePercent)}%</span>
              <div class="bar-track"><div class="bar-fill" style="inline-size:${p.renewablePercent}%; background:var(--emerald);"></div></div>
            </div>
          </td>
          <td class="mono">${escapeHtml(p.estimatedCo2Kg)} kg</td>
        </tr>
      `;
    })
    .join("");

  document.getElementById("providers-result").innerHTML = `
    ${cachedWatermarkHtml(isCached)}
    <div class="metric-grid">
      <div class="metric-tile">
        <span class="metric-tile-label">Cheapest Plan</span>
        <span class="metric-tile-val accent-text">${escapeHtml(d.cheapestMonthlyCost)} ${escapeHtml(d.currency)}/mo</span>
      </div>
      <div class="metric-tile">
        <span class="metric-tile-label">Greenest Plan</span>
        <span class="metric-tile-val text-emerald">${escapeHtml(d.greenestMonthlyCost)} ${escapeHtml(d.currency)}/mo</span>
      </div>
      <div class="metric-tile">
        <span class="metric-tile-label">Switch Spread</span>
        <span class="metric-tile-val">${escapeHtml(d.potentialSwitchSavings)} ${escapeHtml(d.currency)}/mo</span>
      </div>
    </div>
    <div class="plans-table-wrap">
      <table class="plans-table">
        <thead>
          <tr>
            <th>Provider &amp; Plan</th>
            <th>Rate/kWh</th>
            <th>Fixed Fee</th>
            <th>Est. Monthly</th>
            <th>Renewable</th>
            <th>CO₂</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    </div>
  `;
}

function renderSavingsCompact(d, targetId, isCached = false) {
  document.getElementById(targetId).innerHTML = `
    ${cachedWatermarkHtml(isCached)}
    <div class="metric-grid">
      <div class="metric-tile">
        <span class="metric-tile-label">Savings %</span>
        <span class="metric-tile-val accent-text">${escapeHtml(d.savingsPercent)}%</span>
      </div>
      <div class="metric-tile">
        <span class="metric-tile-label">CO₂ Reduced</span>
        <span class="metric-tile-val text-emerald">${escapeHtml(d.annualCo2ReductionKg)} kg/yr</span>
      </div>
      <div class="metric-tile">
        <span class="metric-tile-label">Monthly Saved</span>
        <span class="metric-tile-val">${escapeHtml(d.totalEstimatedMonthlySavings)} ${escapeHtml(d.currency)}</span>
      </div>
      <div class="metric-tile">
        <span class="metric-tile-label">Annual Saved</span>
        <span class="metric-tile-val accent-text">${escapeHtml(d.totalEstimatedAnnualSavings)} ${escapeHtml(d.currency)}</span>
      </div>
    </div>
    <div class="callout callout-lime">${escapeHtml(d.recommendation)}</div>
  `;
}

function renderSavingsResult(d, isCached = false) {
  const maxVal = Math.max(d.currentMonthlyCost, 1);
  const curPct = 100;
  const recPct = Math.max(6, Math.round((d.recommendedPlanMonthlyCost / maxVal) * 100));
  const swPct = Math.round((d.planSwitchMonthlySavings / maxVal) * 100);
  const shPct = Math.round((d.loadShiftMonthlySavings / maxVal) * 100);

  document.getElementById("savings-result").innerHTML = `
    ${cachedWatermarkHtml(isCached)}
    <div class="metric-grid">
      <div class="metric-tile">
        <span class="metric-tile-label">Current Monthly</span>
        <span class="metric-tile-val">${escapeHtml(d.currentMonthlyCost)} ${escapeHtml(d.currency)}</span>
      </div>
      <div class="metric-tile">
        <span class="metric-tile-label">Monthly Savings</span>
        <span class="metric-tile-val accent-text">${escapeHtml(d.totalEstimatedMonthlySavings)} ${escapeHtml(d.currency)}</span>
      </div>
      <div class="metric-tile">
        <span class="metric-tile-label">Annual Savings (${escapeHtml(d.savingsPercent)}%)</span>
        <span class="metric-tile-val accent-text">${escapeHtml(d.totalEstimatedAnnualSavings)} ${escapeHtml(d.currency)}</span>
      </div>
      <div class="metric-tile">
        <span class="metric-tile-label">Annual CO₂ Reduced</span>
        <span class="metric-tile-val text-emerald">${escapeHtml(d.annualCo2ReductionKg)} kg</span>
      </div>
    </div>
    <div class="waterfall-box">
      <div class="waterfall-row">
        <span>Current Monthly Bill</span>
        <div class="bar-track"><div class="bar-fill" style="inline-size:${curPct}%; background:var(--text-secondary);"></div></div>
        <span class="mono">${escapeHtml(d.currentMonthlyCost)} ${escapeHtml(d.currency)}</span>
      </div>
      <div class="waterfall-row">
        <span>Plan Switch Savings</span>
        <div class="bar-track"><div class="bar-fill" style="inline-size:${swPct}%; background:var(--accent);"></div></div>
        <span class="mono accent-text">−${escapeHtml(d.planSwitchMonthlySavings)} ${escapeHtml(d.currency)}</span>
      </div>
      <div class="waterfall-row">
        <span>Load-Shift Savings</span>
        <div class="bar-track"><div class="bar-fill" style="inline-size:${shPct}%; background:var(--emerald);"></div></div>
        <span class="mono text-emerald">−${escapeHtml(d.loadShiftMonthlySavings)} ${escapeHtml(d.currency)}</span>
      </div>
      <div class="waterfall-row">
        <span>Recommended Plan</span>
        <div class="bar-track"><div class="bar-fill" style="inline-size:${recPct}%; background:color-mix(in srgb, var(--accent) 50%, var(--text-secondary));"></div></div>
        <span class="mono">${escapeHtml(d.recommendedPlanMonthlyCost)} ${escapeHtml(d.currency)}</span>
      </div>
    </div>
    <div class="callout callout-lime">${escapeHtml(d.recommendation)}</div>
  `;
}

function renderError(containerId, err) {
  const el = document.getElementById(containerId);
  if (el) {
    el.innerHTML = `<div class="callout callout-error">${escapeHtml(err.message)}</div>`;
  }
}

function renderMcpToolsGrid() {
  if (!state.discoveredTools || state.discoveredTools.length === 0) return;
  discoveredToolsEl.innerHTML = state.discoveredTools
    .map(
      (t) => `
      <article class="mcp-tool-card">
        <div class="mcp-tool-head">
          <span class="mcp-tool-name">${escapeHtml(t.name)}</span>
          <span class="tool-tag mono">LIVE</span>
        </div>
        <div class="mcp-tool-params mono">params: (${escapeHtml((t.parameters || []).join(", ") || "none")})</div>
        <p class="mcp-tool-desc">${escapeHtml(t.description || "")}</p>
      </article>`
    )
    .join("");
}

function appendThinkingBubble() {
  const div = document.createElement("div");
  div.className = "chat-msg chat-msg-assistant";
  div.innerHTML = `
    <div class="chat-msg-meta mono">
      <span class="agent-badge-inline">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z" fill="currentColor"/></svg>
        Energy Copilot
      </span>
      <span>Thinking</span>
    </div>
    <div class="thinking-dots">
      <span></span><span></span><span></span>
      <em class="muted-xs" style="font-style:normal; margin-inline-start:0.35rem;">Executing GraftCode MCP tools...</em>
    </div>
  `;
  chatMessagesEl.appendChild(div);
  chatMessagesEl.scrollTop = chatMessagesEl.scrollHeight;
  return div;
}

function appendChatMessage(role, text, meta = {}) {
  const div = document.createElement("div");
  div.className = `chat-msg ${role === "user" ? "chat-msg-user" : "chat-msg-assistant"}`;

  let toolsHtml = "";
  if (Array.isArray(meta.toolCalls) && meta.toolCalls.length > 0) {
    const badges = meta.toolCalls
      .map(
        (tc) =>
          `<button type="button" class="tool-pill mono" data-inspect-trace="true" title="View details in MCP Inspector">${escapeHtml(tc.toolName)}${tc.isError ? " (ERR)" : ""}</button>`
      )
      .join("");
    toolsHtml = `<div class="msg-tools"><span class="muted-xs mono">MCP Tools:</span>${badges}</div>`;
  }

  const bodyHtml =
    role === "user" ? `<p>${escapeHtml(text)}</p>` : renderMarkdownSafe(text);

  const timeTag = formatLocalTime(new Date());
  const labelHtml =
    role === "user"
      ? "<span>You</span>"
      : `<span class="agent-badge-inline"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z" fill="currentColor"/></svg>Energy Copilot</span>`;

  const rightMeta =
    role === "user"
      ? timeTag
      : `${(meta.mode || "gemini")} · ${timeTag}`;

  div.innerHTML = `
    <div class="chat-msg-meta mono">
      ${labelHtml}
      <span>${escapeHtml(rightMeta)}</span>
    </div>
    ${toolsHtml}
    <div class="chat-msg-body">${bodyHtml}</div>
  `;

  div.querySelectorAll("[data-inspect-trace]").forEach((btn) => {
    btn.addEventListener("click", () => {
      setOptimizerMobilePanel("inspector");
      traceLogEl.scrollTop = 0;
    });
  });

  chatMessagesEl.appendChild(div);
  chatMessagesEl.scrollTop = chatMessagesEl.scrollHeight;
}

function resetChatSession() {
  chatMessagesEl.innerHTML = `
    <div class="chat-msg chat-msg-assistant">
      <div class="chat-msg-meta mono">
        <span class="agent-badge-inline">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z" fill="currentColor"/></svg>
          Energy Copilot
        </span>
        <span>New Chat · ${escapeHtml(formatLocalTime(new Date()))}</span>
      </div>
      <div class="chat-msg-body">
        <p>Ask any question about energy tariffs, consumption anomalies, utility comparisons, or annual savings.</p>
      </div>
    </div>
  `;
}

async function runOverviewRefresh(options = {}) {
  const { recordTrace = true } = options;
  const region = state.activeRegion || "US-EAST";
  document.getElementById("overview-active-region").textContent = region;
  const readings = document.getElementById("consumption-readings").value.trim();

  const [tariff, cost, consumption, providers, savings] = await Promise.all([
    callMcpTool("getRegionalTariff", { region }, "Overview", { recordTrace }),
    callMcpTool("calculateEnergyCost", { kwh: 250, region, timeOfUse: "peak" }, "Overview", { recordTrace }),
    callMcpTool("analyzeConsumption", { hourlyKwhReadings: readings, region }, "Overview", { recordTrace }),
    callMcpTool("compareProviders", { monthlyKwh: 650, region }, "Overview", { recordTrace }),
    callMcpTool(
      "estimateSavings",
      { monthlyKwh: 800, currentRatePerKwh: 0.25, region, shiftablePeakPercent: 25 },
      "Overview",
      { recordTrace }
    ),
  ]);

  state.cache.tariff = tariff;
  state.cache.cost = cost;
  state.cache.consumption = consumption;
  state.cache.consumptionReadings = readings;
  state.cache.providers = providers;
  state.cache.savings = savings;

  document.getElementById("ov-cost-val").textContent = `${cost.totalCost} ${cost.currency}`;
  document.getElementById("ov-cost-sub").textContent = `${cost.region} · ${cost.effectiveRatePerKwh}/kWh`;

  document.getElementById("ov-eff-val").textContent = consumption.efficiencyRating;
  document.getElementById("ov-eff-sub").textContent = `LF ${consumption.loadFactor} · ${consumption.anomalyHourIndices.length} anomaly`;
  document.getElementById("hero-core-efficiency").textContent = `${consumption.efficiencyRating} · ${savings.savingsPercent}% Saved`;

  document.getElementById("ov-plan-val").textContent = `${providers.cheapestMonthlyCost} ${providers.currency}/mo`;
  document.getElementById("ov-plan-sub").textContent = providers.cheapestPlanName;

  document.getElementById("ov-save-val").textContent = `${savings.totalEstimatedAnnualSavings} ${savings.currency}`;
  document.getElementById("ov-save-sub").textContent = `${savings.savingsPercent}% lower · ${savings.annualCo2ReductionKg} kg CO₂/yr`;

  renderTariffMatrix(tariff, "overview-tariff-body", false);
  renderCostVisualization(cost, "overview-cost-body", false);
  renderConsumptionResult(consumption, readings, "overview-telemetry-body", false);
  renderProvidersCompact(providers, "overview-providers-body", false);
  renderSavingsCompact(savings, "overview-savings-body", false);
}

async function runCostAndTariffForms() {
  if (!state.connected) {
    updateCachedOrEmptyViews();
    return;
  }
  const kwh = Number(document.getElementById("cost-kwh").value);
  const region = document.getElementById("cost-region").value;
  const timeOfUse = document.getElementById("cost-tou").value;
  try {
    const [cost, tariff] = await Promise.all([
      callMcpTool("calculateEnergyCost", { kwh, region, timeOfUse }, "Cost"),
      callMcpTool("getRegionalTariff", { region }, "Tariff"),
    ]);
    state.cache.cost = cost;
    state.cache.tariff = tariff;
    renderCostVisualization(cost, "cost-result", false);
    renderTariffMatrix(tariff, "tariff-detail-result", false);
  } catch (err) {
    renderError("cost-result", err);
  }
}

async function runConsumptionForm() {
  if (!state.connected) {
    updateCachedOrEmptyViews();
    return;
  }
  const hourlyKwhReadings = document
    .getElementById("consumption-readings")
    .value.trim();
  const region = document.getElementById("consumption-region").value;
  try {
    const data = await callMcpTool(
      "analyzeConsumption",
      { hourlyKwhReadings, region },
      "Analytics"
    );
    state.cache.consumption = data;
    state.cache.consumptionReadings = hourlyKwhReadings;
    renderConsumptionResult(data, hourlyKwhReadings, "consumption-result", false);
  } catch (err) {
    renderError("consumption-result", err);
  }
}

async function runProvidersForm() {
  if (!state.connected) {
    updateCachedOrEmptyViews();
    return;
  }
  const monthlyKwh = Number(document.getElementById("providers-kwh").value);
  const region = document.getElementById("providers-region").value;
  try {
    const data = await callMcpTool("compareProviders", { monthlyKwh, region }, "Market");
    state.cache.providers = data;
    renderProvidersResult(data, false);
  } catch (err) {
    renderError("providers-result", err);
  }
}

async function runSavingsForm() {
  if (!state.connected) {
    updateCachedOrEmptyViews();
    return;
  }
  const monthlyKwh = Number(document.getElementById("savings-kwh").value);
  const currentRatePerKwh = Number(document.getElementById("savings-rate").value);
  const region = document.getElementById("savings-region").value;
  const shiftablePeakPercent = Number(document.getElementById("savings-shift").value);
  try {
    const data = await callMcpTool(
      "estimateSavings",
      { monthlyKwh, currentRatePerKwh, region, shiftablePeakPercent },
      "Savings"
    );
    state.cache.savings = data;
    renderSavingsResult(data, false);
  } catch (err) {
    renderError("savings-result", err);
  }
}

async function submitChatQuery(query) {
  const submitBtn = document.getElementById("chat-submit");
  const submitLabel = document.getElementById("chat-submit-label");
  setActiveView("optimizer");
  setOptimizerMobilePanel("chat");
  appendChatMessage("user", query);
  const thinkingNode = appendThinkingBubble();
  submitBtn.disabled = true;
  submitLabel.textContent = "Sending...";

  const started = performance.now();
  try {
    const res = await fetch("/api/agent/ask", {
      method: "POST",
      cache: "no-store",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query }),
    });
    const payload = await res.json();
    const totalMs = Math.round(performance.now() - started);

    if (
      res.status === 503 ||
      payload.offline ||
      /fetch failed|ECONNREFUSED|unreachable|MCP HTTP 5\d\d/i.test(payload.error || "")
    ) {
      setConnectionState("offline", { reason: payload.error });
      throw new Error(payload.error || "GraftCode Gateway is offline.");
    }

    if (!res.ok) {
      throw new Error(payload.error || `HTTP ${res.status}`);
    }

    thinkingNode.remove();

    (payload.toolCalls || []).forEach((tc) => {
      addTraceEntry({
        source: `Gemini (${payload.mode})`,
        toolName: tc.toolName,
        args: tc.arguments,
        isError: tc.isError,
        data: tc.data,
        durationMs: totalMs,
      });
    });

    appendChatMessage("assistant", payload.answer, {
      mode: `${payload.mode}${payload.model ? ` · ${payload.model}` : ""}`,
      toolCalls: payload.toolCalls || [],
    });
  } catch (err) {
    thinkingNode.remove();
    appendChatMessage("assistant", `Error: ${err.message}`, { mode: "error" });
  } finally {
    submitBtn.disabled = false;
    submitLabel.textContent = "Send";
  }
}

function setupValidationSync() {
  const flagged = new WeakSet();
  const sync = (el) => {
    if (!el.matches?.("input, select, textarea")) return;
    const invalid = el.matches(":user-invalid");
    if (invalid) {
      el.setAttribute("aria-invalid", "true");
      flagged.add(el);
    } else if (flagged.has(el) || el.getAttribute("aria-invalid") !== "true") {
      el.setAttribute("aria-invalid", "false");
      flagged.delete(el);
    }
  };
  document.querySelectorAll("input, select, textarea").forEach(sync);
  document.addEventListener("blur", (e) => sync(e.target), true);
  document.addEventListener("input", (e) => sync(e.target));
}

function setupCommandPalette() {
  const dialog = document.getElementById("command-palette");
  const input = document.getElementById("cmd-search-input");
  const resultsEl = document.getElementById("cmd-results");

  const buildItems = () => {
    const viewItems = [
      ["overview", "Go to Overview"],
      ["analytics", "Go to Energy Analytics"],
      ["cost", "Go to Cost Intelligence"],
      ["market", "Go to Market Intelligence"],
      ["optimizer", "Go to AI Optimizer (Gemini Copilot)"],
      ["mcp", "Go to MCP System Status"],
    ].map(([key, label]) => ({
      label,
      hint: "VIEW",
      run: () => setActiveView(key),
    }));

    const themeItem = {
      label: `Switch theme to ${getActiveTheme() === "dark" ? "Light Mode" : "Dark Mode"}`,
      hint: "THEME",
      run: toggleColorScheme,
    };

    const regionItems = (state.regions || []).map((r) => ({
      label: `Switch active market to ${r}`,
      hint: "MARKET",
      run: () => applyGlobalRegion(r),
    }));

    const promptItems = [
      {
        label: "Ask Gemini: 250 kWh peak US-EAST + EU-CENTRAL comparison",
        hint: "GEMINI",
        run: () =>
          submitChatQuery(
            "Calculate the peak energy cost for 250 kWh in US-EAST and compare providers for 650 kWh in EU-CENTRAL."
          ),
      },
      {
        label: "Ask Gemini: Analyze UK spike & estimate US-EAST savings",
        hint: "GEMINI",
        run: () =>
          submitChatQuery(
            "Analyze hourly readings 1.1, 1.3, 4.9, 1.2 in UK and estimate annual savings on 800 kWh/month in US-EAST if paying 0.25/kWh with 25% shiftable peak load."
          ),
      },
    ];
    return [...viewItems, themeItem, ...regionItems, ...promptItems];
  };

  const renderList = (filterText = "") => {
    const q = filterText.trim().toLowerCase();
    const items = buildItems().filter((i) => i.label.toLowerCase().includes(q));
    resultsEl.innerHTML = "";
    items.forEach((item) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "cmd-option";
      btn.innerHTML = `<span>${escapeHtml(item.label)}</span><span class="mono muted-xs">${escapeHtml(item.hint)}</span>`;
      btn.addEventListener("click", () => {
        dialog.close();
        item.run();
      });
      resultsEl.appendChild(btn);
    });
  };

  const open = () => {
    input.value = "";
    renderList();
    dialog.showModal();
    input.focus();
  };

  document.getElementById("open-palette-btn").addEventListener("click", open);
  document.getElementById("close-palette-btn").addEventListener("click", () => dialog.close());
  input.addEventListener("input", () => renderList(input.value));

  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      if (dialog.open) dialog.close();
      else open();
    }
  });
}

async function applyGlobalRegion(region) {
  if (!region || !state.connected) return;
  state.activeRegion = region;
  document.querySelectorAll(".region-select").forEach((sel) => {
    if ([...sel.options].some((o) => o.value === region)) {
      sel.value = region;
    }
  });
  await Promise.all([
    runOverviewRefresh(),
    runCostAndTariffForms(),
    runConsumptionForm(),
    runProvidersForm(),
    runSavingsForm(),
  ]);
}

async function connectAndHydrate() {
  if (connectInFlight) return;
  connectInFlight = true;
  setConnectionState("connecting");

  try {
    const statusRes = await fetch("/api/agent/status", { cache: "no-store" });
    const status = await statusRes.json();
    if (!statusRes.ok || !status.connected) {
      throw new Error(status.error || "Failed to connect to GraftCode MCP.");
    }

    applyAuthoritativeStatus(status);
    renderMcpToolsGrid();

    const [regions, spotPrice] = await Promise.all([
      callMcpTool("listSupportedRegions", {}, "Bootstrap"),
      callMcpTool("getPrice", {}, "Bootstrap"),
    ]);

    state.cache.spotPrice = spotPrice;
    if (Array.isArray(regions) && regions.length > 0) {
      populateRegionSelects(regions);
    }
    spotValueEl.textContent = `${spotPrice}¢/KWH`;

    setConnectionState("live");
    lastTelemetryRefreshAt = Date.now();

    await Promise.all([
      runOverviewRefresh(),
      runCostAndTariffForms(),
      runConsumptionForm(),
      runProvidersForm(),
      runSavingsForm(),
    ]);
  } catch (err) {
    setConnectionState("offline", { reason: err.message });
  } finally {
    connectInFlight = false;
  }
}

async function refreshLiveTelemetrySilently() {
  if (
    !state.connected ||
    connectInFlight ||
    telemetryRefreshInFlight ||
    document.visibilityState === "hidden"
  ) {
    return;
  }

  telemetryRefreshInFlight = true;
  try {
    const spotPrice = await callMcpTool("getPrice", {}, "Live Telemetry", {
      recordTrace: false,
    });
    state.cache.spotPrice = spotPrice;
    spotValueEl.textContent = `${spotPrice}¢/KWH`;
    if (state.activeView === "overview") {
      await runOverviewRefresh({ recordTrace: false });
    }
    markSyncedTimestamp();
    lastTelemetryRefreshAt = Date.now();
  } catch {
    // Connection transition is handled inside callMcpTool if Gateway dropped
  } finally {
    telemetryRefreshInFlight = false;
  }
}

async function pollGatewayHealth() {
  if (
    connectInFlight ||
    statusPollInFlight ||
    document.visibilityState === "hidden"
  ) {
    return;
  }

  statusPollInFlight = true;
  try {
    const res = await fetch("/api/agent/status", { cache: "no-store" });
    const payload = await res.json();
    if (!res.ok || !payload.connected) {
      throw new Error(payload.error || "Gateway unreachable.");
    }

    applyAuthoritativeStatus(payload);

    if (state.connectionStatus !== "live") {
      statusPollInFlight = false;
      await connectAndHydrate();
      return;
    }

    if (Date.now() - lastTelemetryRefreshAt >= TELEMETRY_POLL_INTERVAL_MS) {
      await refreshLiveTelemetrySilently();
    }
  } catch (err) {
    if (state.connectionStatus !== "offline") {
      setConnectionState("offline", { reason: err.message });
    }
  } finally {
    statusPollInFlight = false;
  }
}

function clearCachedSnapshot() {
  state.lastSyncedAt = null;
  if (lastSyncLabelEl) lastSyncLabelEl.textContent = "Last sync: —";
  state.cache = {
    spotPrice: null,
    tariff: null,
    cost: null,
    consumption: null,
    consumptionReadings: "",
    providers: null,
    savings: null,
  };
  setConnectionState("offline", {
    reason: "Cached view cleared. Waiting for live GraftCode Gateway.",
  });
}

function bootstrap() {
  setupThemeSwitcher();
  startLiveClock();
  setupValidationSync();
  setupCommandPalette();
  renderAllEmptyStates();

  document.querySelectorAll(".top-nav-link").forEach((btn) => {
    btn.addEventListener("click", () => setActiveView(btn.dataset.view));
  });

  document.querySelectorAll("[data-nav-view]").forEach((link) => {
    link.addEventListener("click", (e) => {
      e.preventDefault();
      setActiveView(link.dataset.navView);
    });
  });

  document.querySelectorAll("[data-jump-view]").forEach((btn) => {
    btn.addEventListener("click", () => setActiveView(btn.dataset.jumpView));
  });

  document.getElementById("explore-system-btn").addEventListener("click", () => {
    document
      .getElementById("command-overview-anchor")
      .scrollIntoView({ behavior: "smooth", block: "start" });
  });

  globalRegionSelectEl.addEventListener("change", () => {
    applyGlobalRegion(globalRegionSelectEl.value);
  });

  retryConnectBtnEl.addEventListener("click", connectAndHydrate);
  document.getElementById("refresh-mcp-btn").addEventListener("click", connectAndHydrate);
  clearCacheBtnEl.addEventListener("click", clearCachedSnapshot);

  document.getElementById("cost-form").addEventListener("submit", (e) => {
    e.preventDefault();
    if (!e.target.checkValidity()) {
      e.target.reportValidity();
      return;
    }
    runCostAndTariffForms();
  });

  document.getElementById("consumption-form").addEventListener("submit", (e) => {
    e.preventDefault();
    if (!e.target.checkValidity()) {
      e.target.reportValidity();
      return;
    }
    runConsumptionForm();
  });

  document.getElementById("providers-form").addEventListener("submit", (e) => {
    e.preventDefault();
    if (!e.target.checkValidity()) {
      e.target.reportValidity();
      return;
    }
    runProvidersForm();
  });

  document.getElementById("savings-form").addEventListener("submit", (e) => {
    e.preventDefault();
    if (!e.target.checkValidity()) {
      e.target.reportValidity();
      return;
    }
    runSavingsForm();
  });

  const shiftRange = document.getElementById("savings-shift-range");
  const shiftNum = document.getElementById("savings-shift");
  const triggerDebouncedSavings = () => {
    if (!state.connected) return;
    clearTimeout(savingsDebounceTimer);
    savingsDebounceTimer = setTimeout(runSavingsForm, 220);
  };
  shiftRange.addEventListener("input", () => {
    shiftNum.value = shiftRange.value;
    triggerDebouncedSavings();
  });
  shiftNum.addEventListener("input", () => {
    if (shiftNum.checkValidity()) {
      shiftRange.value = shiftNum.value;
      triggerDebouncedSavings();
    }
  });

  document.getElementById("preset-spike").addEventListener("click", () => {
    document.getElementById("consumption-readings").value =
      "1.1, 1.0, 1.3, 4.9, 1.4, 1.2, 1.1, 1.2";
    runConsumptionForm();
  });

  document.getElementById("preset-balanced").addEventListener("click", () => {
    document.getElementById("consumption-readings").value =
      "1.4, 1.3, 1.5, 1.6, 1.5, 1.4, 1.3, 1.4";
    runConsumptionForm();
  });

  document.getElementById("preset-evening").addEventListener("click", () => {
    document.getElementById("consumption-readings").value =
      "0.9, 0.8, 0.9, 1.2, 1.5, 3.9, 4.6, 2.1";
    runConsumptionForm();
  });

  document.getElementById("clear-trace").addEventListener("click", () => {
    traceInitialized = false;
    state.traceCount = 0;
    traceCountBadgeEl.textContent = "0 Calls";
    traceLogEl.innerHTML = `
      <div class="empty-panel-state trace-empty-state">
        <strong>No MCP Tool Calls Yet</strong>
        <span>Send a message to Copilot to inspect tool calls, status, latency, and payloads.</span>
      </div>
    `;
  });

  document.querySelectorAll(".opt-mobile-tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      setOptimizerMobilePanel(tab.dataset.optTab);
    });
  });

  document.getElementById("clear-chat-btn").addEventListener("click", resetChatSession);

  document.querySelectorAll(".prompt-chip, .prompt-action-card").forEach((chip) => {
    chip.addEventListener("click", () => {
      const q = chip.dataset.query;
      if (q) submitChatQuery(q);
    });
  });

  const compactForm = document.getElementById("compact-copilot-form");
  const compactInput = document.getElementById("compact-copilot-input");
  compactForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const q = compactInput.value.trim();
    if (!q) {
      setActiveView("optimizer");
      document.getElementById("chat-input").focus();
      return;
    }
    compactInput.value = "";
    submitChatQuery(q);
  });

  const chatInput = document.getElementById("chat-input");
  const chatForm = document.getElementById("chat-form");
  chatInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      chatForm.requestSubmit();
    }
  });

  chatForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const q = chatInput.value.trim();
    if (!q) return;
    chatInput.value = "";
    submitChatQuery(q);
  });

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      updateLiveClockDisplay();
      syncViewportHeaderOffset();
      pollGatewayHealth();
    }
  });

  if (window.addEventListener) {
    window.addEventListener("resize", syncViewportHeaderOffset);
  }
  if (typeof ResizeObserver === "function") {
    const topbarEl = document.querySelector?.(".arc-topbar");
    const ro = new ResizeObserver(syncViewportHeaderOffset);
    if (topbarEl) ro.observe(topbarEl);
    if (offlineBannerEl) ro.observe(offlineBannerEl);
  }
  syncViewportHeaderOffset();

  setInterval(pollGatewayHealth, STATUS_POLL_INTERVAL_MS);
  connectAndHydrate();
}

bootstrap();
