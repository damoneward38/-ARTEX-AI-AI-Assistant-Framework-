export interface LocalOllamaMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface LocalOllamaHealthResponse {
  success: boolean;
  service: string;
  ollama: string;
  model: string;
  modelReady: boolean;
  keepAlive: number;
  lastHealthCheck: string | null;
}

export interface LocalOllamaStatusResponse {
  success: boolean;
  provider: 'ollama';
  localOnly: boolean;
  model: string;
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

const TOKEN_STORAGE_KEY = 'artex_ollama_access_token';
const BRIDGE_ENABLED_KEY = 'artex_ollama_local_bridge_enabled';

export const OLLAMA_BRIDGE_SCRIPT = `/**
 * ARTEX AI — LOCAL OLLAMA CONNECTOR
 * Node.js 20+
 *
 * Local Ollama: http://127.0.0.1:11434
 * ARTEX bridge: http://127.0.0.1:11435
 *
 * Features:
 * - Automatically downloads Llama 3.2 3B if missing.
 * - Discovers locally installed Ollama models.
 * - Keeps the selected model loaded with keep_alive: -1.
 * - Provides chat, model discovery, and health endpoints.
 * - Generates a private local access token.
 * - Never silently switches to a cloud model.
 */

import http from "node:http";
import os from "node:os";
import path from "node:path";
import fs from "node:fs/promises";
import crypto from "node:crypto";

const CONFIG = {
  ollama: "http://127.0.0.1:11434",
  host: "127.0.0.1",
  port: 11435,
  defaultModel: "llama3.2:3b",
  keepAlive: -1,
  maxBodyBytes: 2 * 1024 * 1024,
  tokenDirectory: path.join(os.homedir(), ".artex-ollama"),
  tokenFile: path.join(os.homedir(), ".artex-ollama", "access.token")
};

let accessToken;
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
  console.log("Enter this token in ARTEX AI's local Ollama settings.\\n");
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

async function ensureModel() {
  console.log("Checking local Ollama connection...");

  await ollamaRequest("/api/version");

  const models = await getModels();
  const installed = models.some(
    model => model.name === CONFIG.defaultModel ||
             model.name.startsWith(CONFIG.defaultModel + ":")
  );

  if (!installed) {
    console.log(\`Downloading \${CONFIG.defaultModel}...\`);

    const response = await ollamaRequest("/api/pull", {
      name: CONFIG.defaultModel,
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

    console.log("\\nModel download finished.");
  }

  // Load and retain the model in Ollama.
  await ollamaRequest("/api/generate", {
    model: CONFIG.defaultModel,
    prompt: " ",
    stream: false,
    keep_alive: CONFIG.keepAlive,
    options: { num_predict: 1 }
  });

  modelReady = true;
  modelPullError = null;
  lastHealthCheck = new Date().toISOString();

  console.log(\`\${CONFIG.defaultModel} is loaded and retained.\`);
}

async function healthCheck() {
  try {
    await ollamaRequest("/api/version");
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
      model: CONFIG.defaultModel,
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

      return sendJSON(response, 200, {
        success: true,
        provider: "ollama",
        localOnly: true,
        model: CONFIG.defaultModel,
        modelReady,
        models: models.map(item => item.name),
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

      const selectedModel = body.model || CONFIG.defaultModel;
      const installedModels = await getModels();

      if (!installedModels.some(item => item.name === selectedModel || item.name.startsWith(selectedModel + ":"))) {
        return sendJSON(response, 400, {
          success: false,
          error: \`Model \${selectedModel} is not installed locally.\`,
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
        model: result.model,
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
  defaultModel: 'llama3.2:3b',
  tokenStorageKey: TOKEN_STORAGE_KEY,

  setToken(token: string) {
    window.localStorage.setItem(TOKEN_STORAGE_KEY, token.trim());
  },

  getToken(): string {
    try {
      return window.localStorage.getItem(TOKEN_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  },

  clearToken() {
    try {
      window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    } catch {
      // Ignore storage error
    }
  },

  async checkHealth(): Promise<LocalOllamaHealthResponse> {
    const response = await fetch(`${this.baseUrl}/api/health`, {
      signal: AbortSignal.timeout(4500),
    });
    const data = (await response.json()) as LocalOllamaHealthResponse;
    if (!response.ok || !data.success) {
      throw new Error('Local Ollama bridge reported Ollama offline on 127.0.0.1:11434.');
    }
    return data;
  },

  async getStatus(): Promise<LocalOllamaStatusResponse> {
    const token = this.getToken();
    if (!token) {
      throw new Error(
        'Local Ollama access token is missing. Open Business & CRM Hub → Local Ollama Bridge to save your token.'
      );
    }
    const response = await fetch(`${this.baseUrl}/api/status`, {
      headers: {
        'X-ARTEX-LOCAL-TOKEN': token,
      },
      signal: AbortSignal.timeout(6000),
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
        'Local Ollama access token is missing. Open Business & CRM Hub → Local Ollama Bridge to save your token.'
      );
    }
    const response = await fetch(`${this.baseUrl}/api/models`, {
      headers: {
        'X-ARTEX-LOCAL-TOKEN': token,
      },
      signal: AbortSignal.timeout(6000),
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

  async sendChat(
    messages: LocalOllamaMessage[],
    model = 'llama3.2:3b',
    signal?: AbortSignal
  ): Promise<LocalOllamaChatResponse> {
    const token = this.getToken();
    if (!token) {
      throw new Error(
        'Local Ollama access token is missing. Open Business & CRM Hub → Local Ollama Bridge to enter the token from node artex-ollama-bridge.mjs.'
      );
    }

    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}/api/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-ARTEX-LOCAL-TOKEN': token,
        },
        body: JSON.stringify({
          model: model.trim() || this.defaultModel,
          messages,
        }),
        signal: signal || AbortSignal.timeout(120_000),
      });
    } catch (err) {
      if ((err as Error).name === 'AbortError') throw err;
      throw new Error(
        'Unable to reach your Local Ollama Bridge at http://127.0.0.1:11435. Start node artex-ollama-bridge.mjs locally (never falls back to cloud).'
      );
    }

    const result = (await response.json()) as LocalOllamaChatResponse & { error?: string };
    if (!response.ok || !result.success) {
      throw new Error(result.error || 'Local Ollama request failed. Verify local Ollama is running.');
    }

    return result;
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
    params.model?.trim() || ARTEXLocalOllama.defaultModel,
    params.signal
  );
}
