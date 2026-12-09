export interface LocalOllamaMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface LocalOllamaHealthResponse {
  success: boolean;
  service: string;
  ollama: string;
  model: string;
  activeModel?: string;
  version?: string | null;
  modelReady: boolean;
  keepAlive: number;
  lastHealthCheck: string | null;
}

export interface LocalOllamaStatusResponse {
  success: boolean;
  provider: 'ollama';
  localOnly: boolean;
  model: string;
  activeModel?: string;
  version?: string | null;
  modelReady: boolean;
  models: string[];
  keepAlive: number;
  lastHealthCheck: string | null;
}

export interface LocalOllamaChatResponse {
  success: boolean;
  provider: 'ollama';
  local: true;
  model: string;
  response: string;
  done?: boolean;
  totalDuration?: number;
  promptTokens?: number;
  responseTokens?: number;
}

export interface DirectLocalOllamaProbeResult {
  reachable: boolean;
  baseUrl: string;
  version: string | null;
  models: string[];
  activeModel: string;
  error?: string;
}

export interface BrowserBridgeVerificationSteps {
  tokenSaved: boolean;
  bridgeReachable: boolean;
  authenticationSuccessful: boolean;
  ollamaReachable: boolean;
  qwenInstalled: boolean;
}

export interface BrowserBridgeDiagnostics {
  source: 'browser-bridge' | 'browser-direct' | 'none';
  baseUrl: string;
  model: string;
  steps: BrowserBridgeVerificationSteps;
  configured: boolean;
  connected: boolean;
  ready: boolean;
  installedModels: string[];
  version: string | null;
  stageFailed:
    | 'token_missing'
    | 'bridge_unreachable'
    | 'auth_failed'
    | 'ollama_unreachable'
    | 'model_missing'
    | null;
  failureReason: string | null;
}

export interface UnifiedBrowserOllamaStatus {
  connected: boolean;
  source: 'bridge' | 'direct' | 'none';
  bridgeReachable: boolean;
  bridgeNeedsToken: boolean;
  directReachable: boolean;
  baseUrl: string;
  models: string[];
  activeModel: string;
  version: string | null;
  modelReady: boolean;
  qwenInstalled: boolean;
  diagnostics?: BrowserBridgeDiagnostics;
  error?: string;
}

const TOKEN_STORAGE_KEY = 'artex_ollama_access_token';
const BRIDGE_ENABLED_KEY = 'artex_ollama_local_bridge_enabled';
const DIRECT_URL_KEY = 'artex_ollama_direct_url';
const PREFERRED_MODEL_KEY = 'artex_ollama_preferred_model';
const DEFAULT_DIRECT_OLLAMA_URL = 'http://127.0.0.1:11434';
const DEFAULT_PREFERRED_MODEL = 'qwen2.5:0.5b';

function pickPreferredInstalledModel(models: string[], preferred = DEFAULT_PREFERRED_MODEL): string {
  const candidates = [preferred, 'qwen2.5:0.5b', 'llama3.2:3b'];
  for (const cand of candidates) {
    const clean = cand.trim();
    if (!clean) continue;
    const match = models.find((m) => m === clean || m.startsWith(`${clean}:`) || m === `${clean}:latest`);
    if (match) return match;
  }
  return models[0] || preferred || DEFAULT_PREFERRED_MODEL;
}

function modelListContains(models: string[], target: string): boolean {
  const clean = target.trim().toLowerCase();
  if (!clean) return false;
  return models.some((raw) => {
    const m = raw.toLowerCase();
    return m === clean || m === `${clean}:latest` || m.startsWith(`${clean}:`);
  });
}

function describeBrowserFetchError(err: unknown, url: string): string {
  const e = err as { name?: string; message?: string };
  const msg = String(e?.message || '').trim();
  if (e?.name === 'TimeoutError' || e?.name === 'AbortError') {
    return `Connection to ${url} timed out. Confirm the bridge or Ollama process is running on your Mac.`;
  }
  if (!msg || msg.toLowerCase() === 'failed to fetch' || msg.toLowerCase() === 'load failed' || msg.toLowerCase() === 'fetch failed') {
    return `Cannot reach ${url} from your browser (connection refused or blocked by browser Private Network policy). Start "node artex-ollama-bridge.mjs" on your Mac, or configure a tunnel URL for Cloud Run.`;
  }
  return msg;
}

export const OLLAMA_BRIDGE_SCRIPT = `/**
 * ARTEX AI — LOCAL OLLAMA CONNECTOR
 * Node.js 20+
 *
 * Local Ollama: http://127.0.0.1:11434
 * ARTEX bridge: http://127.0.0.1:11435
 *
 * Features:
 * - Detects already-installed local models (qwen2.5:0.5b, llama3.2:3b, etc.) immediately.
 * - Downloads qwen2.5:0.5b (or OLLAMA_MODEL) automatically only if no model is installed.
 * - Keeps the selected model loaded with keep_alive: -1.
 * - Provides chat, model pull, model discovery, and health endpoints.
 * - Generates a private local access token.
 * - Never silently switches to a cloud model.
 */

import http from "node:http";
import os from "node:os";
import path from "node:path";
import fs from "node:fs/promises";
import crypto from "node:crypto";

const preferredDefault = process.env.OLLAMA_MODEL || "qwen2.5:0.5b";

const CONFIG = {
  ollama: (process.env.OLLAMA_BASE_URL || "http://127.0.0.1:11434").replace(/\\/$/, ""),
  host: "127.0.0.1",
  port: 11435,
  defaultModel: preferredDefault,
  preferredModels: [preferredDefault, "qwen2.5:0.5b", "llama3.2:3b"],
  keepAlive: -1,
  maxBodyBytes: 2 * 1024 * 1024,
  tokenDirectory: path.join(os.homedir(), ".artex-ollama"),
  tokenFile: path.join(os.homedir(), ".artex-ollama", "access.token")
};

let accessToken;
let activeModel = CONFIG.defaultModel;
let ollamaVersion = null;
let modelReady = false;
let modelPullError = null;
let lastHealthCheck = null;

async function initializeToken() {
  await fs.mkdir(CONFIG.tokenDirectory, { recursive: true, mode: 0o700 });

  try {
    accessToken = (await fs.readFile(CONFIG.tokenFile, "utf8")).trim();
  } catch {
    accessToken = crypto.randomBytes(32).toString("hex");

    await fs.writeFile(CONFIG.tokenFile, accessToken, {
      mode: 0o600,
      flag: "wx"
    });
  }

  console.log("\\nARTEX LOCAL ACCESS TOKEN:");
  console.log(accessToken);
  console.log("Saved securely at:", CONFIG.tokenFile);
  console.log("Enter this token in ARTEX AI's Providers or Local Ollama settings.\\n");
}

async function ollamaRequest(endpoint, body) {
  const response = await fetch(\`\${CONFIG.ollama}\${endpoint}\`, {
    method: body ? "POST" : "GET",
    headers: body ? { "Content-Type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(30 * 60 * 1000)
  });

  if (!response.ok) {
    throw new Error(\`Ollama returned HTTP \${response.status}: \${await response.text()}\`);
  }

  return response;
}

async function getModels() {
  const response = await ollamaRequest("/api/tags");
  const data = await response.json();
  return data.models || [];
}

function resolveInstalledModel(models, requested) {
  const names = models.map((item) => item.name).filter(Boolean);
  const candidates = requested
    ? [requested, ...CONFIG.preferredModels]
    : [...CONFIG.preferredModels];

  for (const candidate of candidates) {
    if (!candidate) continue;
    const match = names.find(
      (name) => name === candidate || name === \`\${candidate}:latest\` || name.startsWith(candidate + ":")
    );
    if (match) return match;
  }

  return names[0] || null;
}

async function pullOllamaModel(modelName) {
  console.log(\`Downloading \${modelName}...\`);

  const response = await ollamaRequest("/api/pull", {
    name: modelName,
    stream: true
  });

  for await (const chunk of response.body) {
    const lines = chunk.toString().split("\\n");

    for (const line of lines) {
      if (!line.trim()) continue;

      try {
        const status = JSON.parse(line);
        if (status.status) process.stdout.write(\`\\r\${status.status}       \`);
      } catch {
        // Ignore partial streaming JSON fragments.
      }
    }
  }

  console.log(\`\\nModel \${modelName} download finished.\`);
}

async function ensureModel() {
  console.log("Checking local Ollama connection...");

  const verRes = await ollamaRequest("/api/version");
  const verData = await verRes.json().catch(() => ({}));
  ollamaVersion = verData.version || null;

  let models = await getModels();
  let matched = resolveInstalledModel(models);

  if (!matched) {
    await pullOllamaModel(CONFIG.defaultModel);
    models = await getModels();
    matched = resolveInstalledModel(models, CONFIG.defaultModel) || CONFIG.defaultModel;
  }

  activeModel = matched;

  // Load and retain the model in Ollama.
  await ollamaRequest("/api/generate", {
    model: activeModel,
    prompt: " ",
    stream: false,
    keep_alive: CONFIG.keepAlive,
    options: { num_predict: 1 }
  });

  modelReady = true;
  modelPullError = null;
  lastHealthCheck = new Date().toISOString();

  console.log(\`\${activeModel} is loaded and retained.\`);
}

async function healthCheck() {
  try {
    const verRes = await ollamaRequest("/api/version");
    const verData = await verRes.json().catch(() => ({}));
    ollamaVersion = verData.version || ollamaVersion;
    lastHealthCheck = new Date().toISOString();
    return true;
  } catch {
    return false;
  }
}

function sendJSON(response, status, data) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  response.end(JSON.stringify(data));
}

function readBody(request) {
  return new Promise((resolve, reject) => {
    let raw = "";
    let size = 0;

    request.on("data", chunk => {
      size += chunk.length;

      if (size > CONFIG.maxBodyBytes) {
        reject(new Error("Request body exceeds the allowed size."));
        request.destroy();
        return;
      }

      raw += chunk;
    });

    request.on("end", () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error("Invalid JSON request."));
      }
    });

    request.on("error", reject);
  });
}

const server = http.createServer(async (request, response) => {
  response.setHeader("Access-Control-Allow-Origin", "*");
  response.setHeader(
    "Access-Control-Allow-Methods",
    "GET, POST, OPTIONS"
  );
  response.setHeader(
    "Access-Control-Allow-Headers",
    "Content-Type, X-ARTEX-LOCAL-TOKEN"
  );
  response.setHeader("Access-Control-Allow-Private-Network", "true");
  response.setHeader("Vary", "Origin");

  if (request.method === "OPTIONS") {
    response.writeHead(204);
    return response.end();
  }

  const url = new URL(request.url, \`http://\${request.headers.host}\`);

  if (url.pathname === "/api/health") {
    const healthy = await healthCheck();

    return sendJSON(response, healthy ? 200 : 503, {
      success: healthy,
      service: "ARTEX Ollama Local Bridge",
      ollama: CONFIG.ollama,
      model: activeModel,
      activeModel,
      version: ollamaVersion,
      modelReady,
      keepAlive: CONFIG.keepAlive,
      lastHealthCheck
    });
  }

  if (request.headers["x-artex-local-token"] !== accessToken) {
    return sendJSON(response, 401, {
      success: false,
      error: "Invalid local access token."
    });
  }

  try {
    if (request.method === "GET" && url.pathname === "/api/status") {
      const models = await getModels();
      const names = models.map(item => item.name);
      const chosen = resolveInstalledModel(models, activeModel) || activeModel;
      activeModel = chosen;
      if (names.length > 0) {
        modelReady = true;
      }

      return sendJSON(response, 200, {
        success: true,
        provider: "ollama",
        localOnly: true,
        model: chosen,
        activeModel: chosen,
        version: ollamaVersion,
        modelReady,
        models: names,
        keepAlive: CONFIG.keepAlive,
        lastHealthCheck
      });
    }

    if (request.method === "GET" && url.pathname === "/api/models") {
      return sendJSON(response, 200, {
        success: true,
        models: await getModels()
      });
    }

    if (request.method === "POST" && url.pathname === "/api/pull") {
      const body = await readBody(request);
      const targetModel = typeof body.model === "string" && body.model.trim()
        ? body.model.trim()
        : CONFIG.defaultModel;
      await pullOllamaModel(targetModel);
      activeModel = targetModel;
      modelReady = true;
      return sendJSON(response, 200, {
        success: true,
        model: targetModel
      });
    }

    if (request.method === "POST" && url.pathname === "/api/chat") {
      const body = await readBody(request);

      if (!Array.isArray(body.messages) || body.messages.length === 0) {
        return sendJSON(response, 400, {
          success: false,
          error: "A non-empty messages array is required."
        });
      }

      const messages = body.messages.map(message => {
        if (
          !message ||
          !["system", "user", "assistant"].includes(message.role) ||
          typeof message.content !== "string"
        ) {
          throw new Error("Invalid chat message.");
        }

        return {
          role: message.role,
          content: message.content
        };
      });

      const requestedModel = typeof body.model === "string" ? body.model.trim() : "";
      const installedModels = await getModels();
      const exactInstalled = installedModels.find(
        item =>
          item.name === requestedModel ||
          item.name === \`\${requestedModel}:latest\` ||
          (requestedModel && item.name.startsWith(requestedModel + ":"))
      );
      const selectedModel = exactInstalled
        ? exactInstalled.name
        : (!requestedModel && installedModels.length > 0
            ? resolveInstalledModel(installedModels)
            : requestedModel || activeModel);

      if (!installedModels.some(item => item.name === selectedModel || item.name.startsWith(selectedModel + ":"))) {
        return sendJSON(response, 400, {
          success: false,
          error: \`Model \${selectedModel} is not installed locally. Pull it via "ollama pull \${selectedModel}" or choose one of: \${installedModels.map(m => m.name).join(", ")}.\`,
          installedModels: installedModels.map(item => item.name)
        });
      }

      const ollamaResponse = await ollamaRequest("/api/chat", {
        model: selectedModel,
        messages,
        stream: false,
        keep_alive: CONFIG.keepAlive,
        options: {
          temperature: 0.2
        }
      });

      const result = await ollamaResponse.json();

      return sendJSON(response, 200, {
        success: true,
        provider: "ollama",
        local: true,
        model: result.model || selectedModel,
        response: result.message?.content || "",
        done: result.done,
        totalDuration: result.total_duration,
        promptTokens: result.prompt_eval_count,
        responseTokens: result.eval_count
      });
    }

    return sendJSON(response, 404, {
      success: false,
      error: "Endpoint not found."
    });

  } catch (error) {
    return sendJSON(response, 500, {
      success: false,
      error: error.message
    });
  }
});

async function start() {
  await initializeToken();

  server.listen(CONFIG.port, CONFIG.host, async () => {
    console.log(\`ARTEX Ollama bridge listening at http://\${CONFIG.host}:\${CONFIG.port}\`);

    try {
      await ensureModel();
    } catch (error) {
      modelReady = false;
      modelPullError = error.message;
      console.error("Model initialization failed:", modelPullError);
    }
  });

  // Check the local Ollama daemon periodically.
  setInterval(async () => {
    const healthy = await healthCheck();

    if (!healthy) {
      modelReady = false;
      console.error("Ollama is unavailable. Local chat is temporarily offline.");
    }
  }, 60000);
}

process.on("SIGINT", () => {
  server.close(() => process.exit(0));
});

process.on("SIGTERM", () => {
  server.close(() => process.exit(0));
});

start().catch(error => {
  console.error("ARTEX local connector failed:", error);
  process.exit(1);
});
`;

export function isLocalOllamaBridgeSelected(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return window.localStorage.getItem(BRIDGE_ENABLED_KEY) !== 'false';
  } catch {
    return true;
  }
}

export function setLocalOllamaBridgeEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(BRIDGE_ENABLED_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage quota errors
  }
}

export function downloadOllamaBridgeScript(): void {
  const blob = new Blob([OLLAMA_BRIDGE_SCRIPT], { type: 'application/javascript;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'artex-ollama-bridge.mjs';
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export const ARTEXLocalOllama = {
  baseUrl: 'http://127.0.0.1:11435',
  defaultModel: DEFAULT_PREFERRED_MODEL,
  tokenStorageKey: TOKEN_STORAGE_KEY,

  setToken(token: string) {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(TOKEN_STORAGE_KEY, token.trim());
  },

  getToken(): string {
    if (typeof window === 'undefined') return '';
    try {
      return window.localStorage.getItem(TOKEN_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  },

  clearToken() {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    } catch {
      // Ignore storage error
    }
  },

  getDirectUrl(): string {
    if (typeof window === 'undefined') return DEFAULT_DIRECT_OLLAMA_URL;
    try {
      const saved = (window.localStorage.getItem(DIRECT_URL_KEY) || '').trim().replace(/\/$/, '');
      return saved || DEFAULT_DIRECT_OLLAMA_URL;
    } catch {
      return DEFAULT_DIRECT_OLLAMA_URL;
    }
  },

  setDirectUrl(url: string) {
    if (typeof window === 'undefined') return;
    try {
      const clean = url.trim().replace(/\/$/, '');
      if (!clean) {
        window.localStorage.removeItem(DIRECT_URL_KEY);
      } else {
        window.localStorage.setItem(DIRECT_URL_KEY, clean);
      }
    } catch {
      // Ignore storage error
    }
  },

  getPreferredModel(): string {
    if (typeof window === 'undefined') return DEFAULT_PREFERRED_MODEL;
    try {
      return (window.localStorage.getItem(PREFERRED_MODEL_KEY) || '').trim() || DEFAULT_PREFERRED_MODEL;
    } catch {
      return DEFAULT_PREFERRED_MODEL;
    }
  },

  setPreferredModel(model: string) {
    if (typeof window === 'undefined') return;
    try {
      const clean = model.trim();
      if (!clean) {
        window.localStorage.removeItem(PREFERRED_MODEL_KEY);
      } else {
        window.localStorage.setItem(PREFERRED_MODEL_KEY, clean);
      }
    } catch {
      // Ignore storage error
    }
  },

  async checkHealth(): Promise<LocalOllamaHealthResponse> {
    let response: globalThis.Response;
    try {
      response = await fetch(`${this.baseUrl}/api/health`, {
        signal: AbortSignal.timeout(2500),
      });
    } catch (err) {
      throw new Error(describeBrowserFetchError(err, `${this.baseUrl}/api/health`));
    }
    const data = (await response.json().catch(() => ({}))) as LocalOllamaHealthResponse;
    if (!response.ok || !data.success) {
      throw new Error('Bridge responded on 127.0.0.1:11435, but local Ollama on 127.0.0.1:11434 is offline.');
    }
    return data;
  },

  async getStatus(): Promise<LocalOllamaStatusResponse> {
    const token = this.getToken();
    if (!token) {
      throw new Error(
        'Local Ollama access token is missing. Save your token from node artex-ollama-bridge.mjs.'
      );
    }
    const response = await fetch(`${this.baseUrl}/api/status`, {
      headers: {
        'X-ARTEX-LOCAL-TOKEN': token,
      },
      signal: AbortSignal.timeout(4500),
    });
    const data = (await response.json()) as LocalOllamaStatusResponse & { error?: string };
    if (!response.ok || !data.success) {
      throw new Error(data.error || `Local Ollama bridge returned HTTP ${response.status}`);
    }
    return data;
  },

  async getModels(): Promise<Array<{ name: string; size?: number }>> {
    const token = this.getToken();
    if (!token) {
      throw new Error(
        'Local Ollama access token is missing. Save your token from node artex-ollama-bridge.mjs.'
      );
    }
    const response = await fetch(`${this.baseUrl}/api/models`, {
      headers: {
        'X-ARTEX-LOCAL-TOKEN': token,
      },
      signal: AbortSignal.timeout(4500),
    });
    const data = (await response.json()) as {
      success?: boolean;
      models?: Array<{ name: string; size?: number }>;
      error?: string;
    };
    if (!response.ok || !data.success) {
      throw new Error(data.error || 'Failed to read local Ollama models.');
    }
    return data.models || [];
  },

  async pullModel(modelName: string): Promise<{ success: boolean; model: string }> {
    const token = this.getToken();
    if (!token) {
      throw new Error('Local Ollama bridge token is required to pull via 127.0.0.1:11435.');
    }
    const response = await fetch(`${this.baseUrl}/api/pull`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-ARTEX-LOCAL-TOKEN': token,
      },
      body: JSON.stringify({ model: modelName.trim() || this.getPreferredModel() }),
      signal: AbortSignal.timeout(10 * 60 * 1000),
    });
    const data = (await response.json()) as { success?: boolean; model?: string; error?: string };
    if (!response.ok || !data.success) {
      throw new Error(data.error || 'Failed to pull model via Local Ollama Bridge.');
    }
    return { success: true, model: data.model || modelName };
  },

  async probeDirectLocalOllama(customUrl?: string): Promise<DirectLocalOllamaProbeResult> {
    const baseUrl = (customUrl || this.getDirectUrl()).replace(/\/$/, '');
    if (typeof window === 'undefined') {
      return {
        reachable: false,
        baseUrl,
        version: null,
        models: [],
        activeModel: this.getPreferredModel(),
        error: 'Window unavailable.',
      };
    }

    try {
      const [verRes, tagsRes] = await Promise.all([
        fetch(`${baseUrl}/api/version`, { signal: AbortSignal.timeout(2200) }),
        fetch(`${baseUrl}/api/tags`, { signal: AbortSignal.timeout(2200) }),
      ]);
      if (!verRes.ok && !tagsRes.ok) {
        return {
          reachable: false,
          baseUrl,
          version: null,
          models: [],
          activeModel: this.getPreferredModel(),
          error: `HTTP ${tagsRes.status || verRes.status}`,
        };
      }
      const verJson = verRes.ok ? ((await verRes.json().catch(() => ({}))) as { version?: string }) : {};
      const tagsJson = tagsRes.ok
        ? ((await tagsRes.json().catch(() => ({}))) as { models?: Array<{ name?: string }> })
        : {};
      const models = Array.isArray(tagsJson.models)
        ? tagsJson.models.map((m) => String(m?.name || '')).filter(Boolean)
        : [];
      return {
        reachable: true,
        baseUrl,
        version: verJson.version || null,
        models,
        activeModel: pickPreferredInstalledModel(models, this.getPreferredModel()),
      };
    } catch (err) {
      return {
        reachable: false,
        baseUrl,
        version: null,
        models: [],
        activeModel: this.getPreferredModel(),
        error: (err as Error).message,
      };
    }
  },

  async probeBrowserBridgeDiagnostics(): Promise<BrowserBridgeDiagnostics> {
    const preferredModel = this.getPreferredModel() || DEFAULT_PREFERRED_MODEL;
    const token = this.getToken().trim();
    const tokenSaved = Boolean(token);

    if (typeof window === 'undefined') {
      return {
        source: 'none',
        baseUrl: this.baseUrl,
        model: preferredModel,
        steps: {
          tokenSaved,
          bridgeReachable: false,
          authenticationSuccessful: false,
          ollamaReachable: false,
          qwenInstalled: false,
        },
        configured: false,
        connected: false,
        ready: false,
        installedModels: [],
        version: null,
        stageFailed: 'bridge_unreachable',
        failureReason: 'Browser environment unavailable.',
      };
    }

    let healthRes: globalThis.Response;
    try {
      healthRes = await fetch(`${this.baseUrl}/api/health`, {
        signal: AbortSignal.timeout(2500),
      });
    } catch (err) {
      return {
        source: 'none',
        baseUrl: this.baseUrl,
        model: preferredModel,
        steps: {
          tokenSaved,
          bridgeReachable: false,
          authenticationSuccessful: false,
          ollamaReachable: false,
          qwenInstalled: false,
        },
        configured: false,
        connected: false,
        ready: false,
        installedModels: [],
        version: null,
        stageFailed: 'bridge_unreachable',
        failureReason: describeBrowserFetchError(err, this.baseUrl),
      };
    }

    const healthJson = (await healthRes.json().catch(() => ({}))) as Partial<LocalOllamaHealthResponse>;
    const healthOllamaOk = Boolean(healthRes.ok && healthJson.success);

    if (!tokenSaved) {
      return {
        source: 'browser-bridge',
        baseUrl: this.baseUrl,
        model: healthJson.activeModel || healthJson.model || preferredModel,
        steps: {
          tokenSaved: false,
          bridgeReachable: true,
          authenticationSuccessful: false,
          ollamaReachable: healthOllamaOk,
          qwenInstalled: false,
        },
        configured: false,
        connected: false,
        ready: false,
        installedModels: [],
        version: healthJson.version || null,
        stageFailed: 'token_missing',
        failureReason:
          'Bridge is reachable at 127.0.0.1:11435, but no local access token is saved. Paste the token from ~/.artex-ollama/access.token.',
      };
    }

    let statusRes: globalThis.Response;
    try {
      statusRes = await fetch(`${this.baseUrl}/api/status`, {
        headers: { 'X-ARTEX-LOCAL-TOKEN': token },
        signal: AbortSignal.timeout(4500),
      });
    } catch (err) {
      return {
        source: 'browser-bridge',
        baseUrl: this.baseUrl,
        model: healthJson.activeModel || healthJson.model || preferredModel,
        steps: {
          tokenSaved: true,
          bridgeReachable: true,
          authenticationSuccessful: false,
          ollamaReachable: healthOllamaOk,
          qwenInstalled: false,
        },
        configured: false,
        connected: false,
        ready: false,
        installedModels: [],
        version: healthJson.version || null,
        stageFailed: 'bridge_unreachable',
        failureReason: describeBrowserFetchError(err, `${this.baseUrl}/api/status`),
      };
    }

    const statusJson = (await statusRes.json().catch(() => ({}))) as Partial<LocalOllamaStatusResponse> & {
      error?: string;
    };

    if (statusRes.status === 401 || statusRes.status === 403) {
      return {
        source: 'browser-bridge',
        baseUrl: this.baseUrl,
        model: healthJson.activeModel || healthJson.model || preferredModel,
        steps: {
          tokenSaved: true,
          bridgeReachable: true,
          authenticationSuccessful: false,
          ollamaReachable: healthOllamaOk,
          qwenInstalled: false,
        },
        configured: false,
        connected: false,
        ready: false,
        installedModels: [],
        version: healthJson.version || null,
        stageFailed: 'auth_failed',
        failureReason:
          statusJson.error ||
          `Bridge authentication failed (HTTP ${statusRes.status}). Check that your saved token matches ~/.artex-ollama/access.token.`,
      };
    }

    if (!statusRes.ok || !statusJson.success) {
      return {
        source: 'browser-bridge',
        baseUrl: this.baseUrl,
        model: healthJson.activeModel || healthJson.model || preferredModel,
        steps: {
          tokenSaved: true,
          bridgeReachable: true,
          authenticationSuccessful: true,
          ollamaReachable: false,
          qwenInstalled: false,
        },
        configured: false,
        connected: false,
        ready: false,
        installedModels: [],
        version: healthJson.version || null,
        stageFailed: 'ollama_unreachable',
        failureReason:
          statusJson.error ||
          `Bridge authenticated, but local Ollama on 127.0.0.1:11434 could not be reached (HTTP ${statusRes.status}).`,
      };
    }

    const installedModels = Array.isArray(statusJson.models) ? statusJson.models.filter(Boolean) : [];
    const qwenInstalled = modelListContains(installedModels, 'qwen2.5:0.5b');
    const chosenModel = pickPreferredInstalledModel(installedModels, preferredModel);
    const hasPreferredOrQwen = qwenInstalled || modelListContains(installedModels, preferredModel);

    return {
      source: 'browser-bridge',
      baseUrl: this.baseUrl,
      model: chosenModel,
      steps: {
        tokenSaved: true,
        bridgeReachable: true,
        authenticationSuccessful: true,
        ollamaReachable: true,
        qwenInstalled,
      },
      configured: hasPreferredOrQwen,
      connected: true,
      ready: hasPreferredOrQwen,
      installedModels,
      version: statusJson.version || healthJson.version || null,
      stageFailed: hasPreferredOrQwen ? null : 'model_missing',
      failureReason: hasPreferredOrQwen
        ? null
        : `Bridge and Ollama are running, but qwen2.5:0.5b is not installed yet (found: ${installedModels.join(', ') || 'none'}).`,
    };
  },

  async probeBrowserOllamaUnified(customDirectUrl?: string): Promise<UnifiedBrowserOllamaStatus> {
    if (typeof window === 'undefined') {
      return {
        connected: false,
        source: 'none',
        bridgeReachable: false,
        bridgeNeedsToken: false,
        directReachable: false,
        baseUrl: this.baseUrl,
        models: [],
        activeModel: this.getPreferredModel(),
        version: null,
        modelReady: false,
        qwenInstalled: false,
      };
    }

    const [bridgeDiag, directRes] = await Promise.all([
      this.probeBrowserBridgeDiagnostics(),
      this.probeDirectLocalOllama(customDirectUrl),
    ]);

    if (bridgeDiag.connected && bridgeDiag.steps.authenticationSuccessful) {
      const mergedModels = Array.from(new Set([...bridgeDiag.installedModels, ...directRes.models]));
      const qwenInstalled = modelListContains(mergedModels, 'qwen2.5:0.5b');
      const ready = bridgeDiag.ready || qwenInstalled;
      return {
        connected: true,
        source: 'bridge',
        bridgeReachable: true,
        bridgeNeedsToken: false,
        directReachable: directRes.reachable,
        baseUrl: this.baseUrl,
        models: mergedModels,
        activeModel: pickPreferredInstalledModel(mergedModels, this.getPreferredModel() || bridgeDiag.model),
        version: bridgeDiag.version || directRes.version,
        modelReady: ready,
        qwenInstalled,
        diagnostics: {
          ...bridgeDiag,
          installedModels: mergedModels,
          steps: { ...bridgeDiag.steps, qwenInstalled },
          configured: ready,
          ready,
        },
        ...(bridgeDiag.failureReason ? { error: bridgeDiag.failureReason } : {}),
      };
    }

    if (directRes.reachable) {
      const qwenInstalled = modelListContains(directRes.models, 'qwen2.5:0.5b');
      const ready = qwenInstalled || modelListContains(directRes.models, this.getPreferredModel());
      return {
        connected: true,
        source: 'direct',
        bridgeReachable: bridgeDiag.steps.bridgeReachable,
        bridgeNeedsToken: bridgeDiag.stageFailed === 'token_missing' || bridgeDiag.stageFailed === 'auth_failed',
        directReachable: true,
        baseUrl: directRes.baseUrl,
        models: directRes.models,
        activeModel: directRes.activeModel,
        version: directRes.version,
        modelReady: ready,
        qwenInstalled,
        diagnostics: bridgeDiag.steps.bridgeReachable ? bridgeDiag : undefined,
        error: bridgeDiag.failureReason || undefined,
      };
    }

    if (bridgeDiag.steps.bridgeReachable) {
      return {
        connected: false,
        source: 'bridge',
        bridgeReachable: true,
        bridgeNeedsToken: bridgeDiag.stageFailed === 'token_missing' || bridgeDiag.stageFailed === 'auth_failed',
        directReachable: false,
        baseUrl: this.baseUrl,
        models: [],
        activeModel: bridgeDiag.model,
        version: bridgeDiag.version,
        modelReady: false,
        qwenInstalled: false,
        diagnostics: bridgeDiag,
        error: bridgeDiag.failureReason || 'Bridge running on 127.0.0.1:11435. Complete authentication setup.',
      };
    }

    return {
      connected: false,
      source: 'none',
      bridgeReachable: false,
      bridgeNeedsToken: false,
      directReachable: false,
      baseUrl: directRes.baseUrl,
      models: [],
      activeModel: this.getPreferredModel(),
      version: null,
      modelReady: false,
      qwenInstalled: false,
      diagnostics: bridgeDiag,
      error: bridgeDiag.failureReason || directRes.error,
    };
  },

  async sendDirectChat(
    messages: LocalOllamaMessage[],
    model?: string,
    signal?: AbortSignal,
    customDirectUrl?: string
  ): Promise<LocalOllamaChatResponse> {
    const direct = await this.probeDirectLocalOllama(customDirectUrl);
    if (!direct.reachable) {
      throw new Error(
        `Unable to reach local Ollama directly at ${direct.baseUrl}. Ensure Ollama is running with OLLAMA_ORIGINS=* or run node artex-ollama-bridge.mjs.`
      );
    }

    const selectedModel = model?.trim()
      ? direct.models.find(
          (m) => m === model.trim() || m === `${model.trim()}:latest` || m.startsWith(`${model.trim()}:`)
        ) || model.trim()
      : direct.activeModel;

    const response = await fetch(`${direct.baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: selectedModel,
        messages,
        stream: false,
        keep_alive: -1,
        options: { temperature: 0.2 },
      }),
      signal: signal || AbortSignal.timeout(120_000),
    });

    if (!response.ok) {
      const text = await response.text();
      throw new Error(`Direct Ollama HTTP ${response.status}: ${text}`);
    }

    const data = (await response.json()) as {
      model?: string;
      message?: { content?: string };
      done?: boolean;
      total_duration?: number;
      prompt_eval_count?: number;
      eval_count?: number;
    };

    return {
      success: true,
      provider: 'ollama',
      local: true,
      model: data.model || selectedModel,
      response: data.message?.content || '',
      done: data.done ?? true,
      totalDuration: data.total_duration,
      promptTokens: data.prompt_eval_count,
      responseTokens: data.eval_count,
    };
  },

  async sendChat(
    messages: LocalOllamaMessage[],
    model?: string,
    signal?: AbortSignal
  ): Promise<LocalOllamaChatResponse> {
    const token = this.getToken();
    const targetModel = model?.trim() || this.getPreferredModel();

    if (token) {
      try {
        const response = await fetch(`${this.baseUrl}/api/chat`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-ARTEX-LOCAL-TOKEN': token,
          },
          body: JSON.stringify({
            model: targetModel,
            messages,
          }),
          signal: signal || AbortSignal.timeout(120_000),
        });

        const result = (await response.json()) as LocalOllamaChatResponse & { error?: string };
        if (!response.ok || !result.success) {
          throw new Error(result.error || 'Local Ollama Bridge request failed.');
        }
        return result;
      } catch (err) {
        if ((err as Error).name === 'AbortError') throw err;
        // Fall through to check browser-direct localhost Ollama before failing.
        const direct = await this.probeDirectLocalOllama();
        if (direct.reachable) {
          return this.sendDirectChat(messages, model, signal);
        }
        throw err;
      }
    }

    // No bridge token saved yet -> try direct browser connection to local Ollama (e.g., OLLAMA_ORIGINS=*)
    const direct = await this.probeDirectLocalOllama();
    if (direct.reachable) {
      return this.sendDirectChat(messages, model, signal);
    }

    throw new Error(
      'Local Ollama unreachable from browser. Either run "node artex-ollama-bridge.mjs" and save its token, start Ollama with OLLAMA_ORIGINS=*, or save a reachable Ollama URL in Admin -> Providers.'
    );
  },
};

export async function sendToARTEXLocalModel(params: {
  prompt: string;
  history?: LocalOllamaMessage[];
  systemPrompt?: string;
  model?: string;
  signal?: AbortSignal;
}): Promise<LocalOllamaChatResponse> {
  const messages: LocalOllamaMessage[] = [];
  if (params.systemPrompt && params.systemPrompt.trim()) {
    messages.push({ role: 'system', content: params.systemPrompt.trim() });
  }
  if (Array.isArray(params.history)) {
    for (const m of params.history) {
      if (m.content?.trim()) {
        messages.push({ role: m.role, content: m.content });
      }
    }
  }
  messages.push({ role: 'user', content: params.prompt });

  return ARTEXLocalOllama.sendChat(
    messages,
    params.model?.trim() || ARTEXLocalOllama.getPreferredModel(),
    params.signal
  );
}
