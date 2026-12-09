/**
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
  ollama: (process.env.OLLAMA_BASE_URL || "http://127.0.0.1:11434").replace(/\/$/, ""),
  host: "127.0.0.1",
  port: Number(process.env.ARTEX_BRIDGE_PORT || 11435),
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

  console.log("\nARTEX LOCAL ACCESS TOKEN:");
  console.log(accessToken);
  console.log("Saved securely at:", CONFIG.tokenFile);
  console.log("Enter this token in ARTEX AI's Providers or Local Ollama settings.\n");
}

async function ollamaRequest(endpoint, body) {
  const response = await fetch(`${CONFIG.ollama}${endpoint}`, {
    method: body ? "POST" : "GET",
    headers: body ? { "Content-Type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(30 * 60 * 1000)
  });

  if (!response.ok) {
    throw new Error(`Ollama returned HTTP ${response.status}: ${await response.text()}`);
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
      (name) => name === candidate || name === `${candidate}:latest` || name.startsWith(candidate + ":")
    );
    if (match) return match;
  }

  return names[0] || null;
}

async function pullOllamaModel(modelName) {
  console.log(`Downloading ${modelName}...`);

  const response = await ollamaRequest("/api/pull", {
    name: modelName,
    stream: true
  });

  for await (const chunk of response.body) {
    const lines = chunk.toString().split("\n");

    for (const line of lines) {
      if (!line.trim()) continue;

      try {
        const status = JSON.parse(line);
        if (status.status) process.stdout.write(`\r${status.status}       `);
      } catch {
        // Ignore partial streaming JSON fragments.
      }
    }
  }

  console.log(`\nModel ${modelName} download finished.`);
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

  console.log(`${activeModel} is loaded and retained.`);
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

  const url = new URL(request.url, `http://${request.headers.host}`);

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
          item.name === `${requestedModel}:latest` ||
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
          error: `Model ${selectedModel} is not installed locally. Pull it via "ollama pull ${selectedModel}" or choose one of: ${installedModels.map(m => m.name).join(", ")}.`,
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
    console.log(`ARTEX Ollama bridge listening at http://${CONFIG.host}:${CONFIG.port}`);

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
