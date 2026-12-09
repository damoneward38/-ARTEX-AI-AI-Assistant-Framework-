import express from "express";
import type { Request, Response } from "express";
import { maskSecret } from "./ghl.ts";

export const OLLAMA_DEFAULT_MODEL =
  (process.env.OLLAMA_MODEL || "qwen2.5:0.5b").trim() || "qwen2.5:0.5b";

const SAFE_MODEL_REGEX = /^[a-z0-9][a-z0-9._:/-]{0,119}$/i;

const BLOCKED_OLLAMA_HOSTS = new Set([
  "169.254.169.254",
  "metadata.google.internal",
  "metadata.goog",
]);

export interface OllamaOrgConfig {
  baseUrl?: string;
  model?: string;
  bridgeToken?: string;
}

export interface OllamaRouterOptions {
  getOrgConfig?: (req: Request) => OllamaOrgConfig | null;
  saveOrgConfig?: (
    req: Request,
    config: { baseUrl: string; model: string; bridgeToken?: string; clearBridgeToken?: boolean }
  ) => void;
}

export interface OllamaBridgeVerificationSteps {
  tokenSaved: boolean;
  bridgeReachable: boolean;
  authenticationSuccessful: boolean;
  ollamaReachable: boolean;
  qwenInstalled: boolean;
}

export type OllamaBridgeFailureStage =
  | "url_invalid"
  | "token_missing"
  | "bridge_unreachable"
  | "auth_failed"
  | "ollama_unreachable"
  | "model_missing"
  | null;

export interface OllamaBridgeDiagnostics {
  provider: "ollama";
  baseUrl: string;
  model: string;
  steps: OllamaBridgeVerificationSteps;
  configured: boolean;
  connected: boolean;
  ready: boolean;
  isBridgeEndpoint: boolean;
  hasBridgeToken: boolean;
  bridgeTokenPreview: string;
  installedModels: string[];
  version: string | null;
  stageFailed: OllamaBridgeFailureStage;
  failureReason: string | null;
  checkedAt: string;
}

export interface OllamaStatusReport {
  provider: "ollama";
  model: string;
  activeModel?: string;
  baseUrl: string;
  configured: boolean;
  connected: boolean;
  modelInstalled: boolean;
  version: string | null;
  models: string[];
  apiKeyRequired: false;
  cloudRequired: false;
  signInRequired: false;
  ready: boolean;
  error?: string;
  diagnostics?: OllamaBridgeDiagnostics;
}

export function validateOllamaUrl(rawInput: string): string {
  const cleaned = rawInput.trim().replace(/\/$/, "");
  if (!cleaned) {
    throw new Error("INVALID_OLLAMA_URL");
  }
  const parsed = new URL(cleaned);
  if (!["http:", "https:"].includes(parsed.protocol)) {
    throw new Error("INVALID_OLLAMA_PROTOCOL");
  }
  if (BLOCKED_OLLAMA_HOSTS.has(parsed.hostname.toLowerCase())) {
    throw new Error("BLOCKED_OLLAMA_HOST");
  }
  return parsed.toString().replace(/\/$/, "");
}

export function getOllamaBaseUrl(overrideUrl?: string): string {
  const raw =
    (overrideUrl && overrideUrl.trim()) ||
    process.env.OLLAMA_BASE_URL ||
    process.env.OLLAMA_URL ||
    "http://127.0.0.1:11434";
  return validateOllamaUrl(raw);
}

function isLoopbackHost(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    return ["127.0.0.1", "localhost", "::1", "[::1]"].includes(u.hostname.toLowerCase());
  } catch {
    return false;
  }
}

export function describeFetchError(error: unknown, targetUrl: string): string {
  const errObj = (error && typeof error === "object" ? error : {}) as {
    name?: string;
    message?: string;
    cause?: { code?: string; message?: string; errno?: number };
  };
  const causeCode = String(errObj.cause?.code || "").toUpperCase();
  const causeMsg = String(errObj.cause?.message || "").trim();
  const rawMsg = String(errObj.message || "").trim();
  const loopback = isLoopbackHost(targetUrl);

  const cloudLoopbackHint = loopback
    ? " Note: ARTEX's cloud backend runs in Google Cloud, so 127.0.0.1 points to the server container rather than your Mac. Use a reachable tunnel URL (e.g. Cloudflare Tunnel / ngrok) for server calls, or connect via the Browser Local Bridge in your browser."
    : "";

  if (errObj.name === "TimeoutError" || errObj.name === "AbortError" || causeCode === "UND_ERR_CONNECT_TIMEOUT") {
    return `Connection to ${targetUrl} timed out before a response arrived.${cloudLoopbackHint}`;
  }
  if (causeCode === "ECONNREFUSED") {
    return `Connection refused by ${targetUrl} (${causeCode}). Ensure the ARTEX bridge or Ollama daemon is listening on that host and port.${cloudLoopbackHint}`;
  }
  if (causeCode === "ENOTFOUND" || causeCode === "EAI_AGAIN") {
    return `DNS lookup failed for ${targetUrl} (${causeCode}). Check the configured hostname.`;
  }
  if (causeCode === "EHOSTUNREACH" || causeCode === "ENETUNREACH") {
    return `Host ${targetUrl} is unreachable from the server (${causeCode}).${cloudLoopbackHint}`;
  }
  if (causeCode === "ECONNRESET" || causeCode === "UND_ERR_SOCKET") {
    return `Connection to ${targetUrl} was closed unexpectedly (${causeCode}).`;
  }
  if (causeCode.includes("CERT") || causeCode.includes("TLS") || causeCode.includes("SSL")) {
    return `TLS/SSL verification failed connecting to ${targetUrl} (${causeCode}${causeMsg ? `: ${causeMsg}` : ""}).`;
  }
  if (rawMsg && rawMsg.toLowerCase() !== "fetch failed") {
    return causeCode ? `${rawMsg} (${causeCode})${cloudLoopbackHint}` : `${rawMsg}${cloudLoopbackHint}`;
  }
  if (causeCode || causeMsg) {
    return `Network request to ${targetUrl} failed (${[causeCode, causeMsg].filter(Boolean).join(": ")}).${cloudLoopbackHint}`;
  }
  return `Network request to ${targetUrl} failed.${cloudLoopbackHint}`;
}

function modelMatches(installedNames: string[], target: string): boolean {
  const clean = target.trim().toLowerCase();
  if (!clean) return false;
  return installedNames.some((raw) => {
    const name = raw.toLowerCase();
    return name === clean || name === `${clean}:latest` || name.startsWith(`${clean}:`);
  });
}

function getEffectiveBridgeToken(overrideToken?: string): string {
  const explicit = typeof overrideToken === "string" ? overrideToken.trim() : "";
  if (explicit) return explicit;
  return (process.env.ARTEX_OLLAMA_BRIDGE_TOKEN || "").trim();
}

async function rawFetchJson(
  url: string,
  init: RequestInit & { timeoutMs?: number } = {}
): Promise<{ status: number; ok: boolean; json: Record<string, unknown> | null; text: string }> {
  const { timeoutMs = 4500, ...rest } = init;
  const response = await fetch(url, {
    ...rest,
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await response.text().catch(() => "");
  let json: Record<string, unknown> | null = null;
  if (text) {
    try {
      const parsed = JSON.parse(text);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        json = parsed as Record<string, unknown>;
      }
    } catch {
      json = null;
    }
  }
  return { status: response.status, ok: response.ok, json, text };
}

async function ollamaRequest<T = unknown>(
  endpoint: string,
  body?: unknown,
  timeoutMs = 120_000,
  overrideBaseUrl?: string,
  overrideBridgeToken?: string
): Promise<T> {
  const baseUrl = getOllamaBaseUrl(overrideBaseUrl);
  const token = getEffectiveBridgeToken(overrideBridgeToken);
  const headers: Record<string, string> = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers["X-ARTEX-LOCAL-TOKEN"] = token;

  let response: globalThis.Response;
  try {
    response = await fetch(`${baseUrl}${endpoint}`, {
      method: body !== undefined ? "POST" : "GET",
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    throw new Error(describeFetchError(err, baseUrl));
  }

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    if (response.status === 401 || response.status === 403) {
      throw new Error(
        `Bridge authentication failed (HTTP ${response.status}): X-ARTEX-LOCAL-TOKEN was rejected.`
      );
    }
    throw new Error(`OLLAMA_HTTP_${response.status}: ${errText.slice(0, 300) || response.statusText}`);
  }

  return (await response.json()) as T;
}

export async function runOllamaBridgeDiagnostics(params?: {
  baseUrl?: string;
  model?: string;
  bridgeToken?: string;
}): Promise<OllamaBridgeDiagnostics> {
  const requestedModel = (params?.model || OLLAMA_DEFAULT_MODEL).trim() || OLLAMA_DEFAULT_MODEL;
  const effectiveToken = getEffectiveBridgeToken(params?.bridgeToken);
  const tokenSaved = Boolean(effectiveToken);
  const checkedAt = new Date().toISOString();

  let baseUrl = "http://127.0.0.1:11434";
  try {
    baseUrl = getOllamaBaseUrl(params?.baseUrl);
  } catch (err) {
    return {
      provider: "ollama",
      baseUrl: params?.baseUrl?.trim() || baseUrl,
      model: requestedModel,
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
      isBridgeEndpoint: false,
      hasBridgeToken: tokenSaved,
      bridgeTokenPreview: maskSecret(effectiveToken),
      installedModels: [],
      version: null,
      stageFailed: "url_invalid",
      failureReason: err instanceof Error ? err.message : "INVALID_OLLAMA_URL",
      checkedAt,
    };
  }

  // Probe 1: Check whether endpoint is an ARTEX Bridge (/api/health)
  let healthProbe: Awaited<ReturnType<typeof rawFetchJson>> | null = null;
  try {
    healthProbe = await rawFetchJson(`${baseUrl}/api/health`, { method: "GET", timeoutMs: 4000 });
  } catch (err) {
    return {
      provider: "ollama",
      baseUrl,
      model: requestedModel,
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
      isBridgeEndpoint: true,
      hasBridgeToken: tokenSaved,
      bridgeTokenPreview: maskSecret(effectiveToken),
      installedModels: [],
      version: null,
      stageFailed: "bridge_unreachable",
      failureReason: describeFetchError(err, baseUrl),
      checkedAt,
    };
  }

  const isArtexBridge =
    Boolean(healthProbe.json && typeof healthProbe.json.service === "string" && healthProbe.json.service.includes("ARTEX")) ||
    Boolean(healthProbe.json && typeof healthProbe.json.ollama === "string");

  if (isArtexBridge) {
    const version =
      typeof healthProbe.json?.version === "string" ? healthProbe.json.version : null;
    const bridgeOllamaHealthy = healthProbe.ok && healthProbe.json?.success === true;

    if (!tokenSaved) {
      return {
        provider: "ollama",
        baseUrl,
        model: requestedModel,
        steps: {
          tokenSaved: false,
          bridgeReachable: true,
          authenticationSuccessful: false,
          ollamaReachable: bridgeOllamaHealthy,
          qwenInstalled: false,
        },
        configured: false,
        connected: false,
        ready: false,
        isBridgeEndpoint: true,
        hasBridgeToken: false,
        bridgeTokenPreview: "",
        installedModels: [],
        version,
        stageFailed: "token_missing",
        failureReason:
          "Bridge is reachable, but no local access token is saved. Paste the token from ~/.artex-ollama/access.token and save.",
        checkedAt,
      };
    }

    // Probe 2: Verify bridge authentication via /api/status
    let statusProbe: Awaited<ReturnType<typeof rawFetchJson>>;
    try {
      statusProbe = await rawFetchJson(`${baseUrl}/api/status`, {
        method: "GET",
        headers: { "X-ARTEX-LOCAL-TOKEN": effectiveToken },
        timeoutMs: 5000,
      });
    } catch (err) {
      return {
        provider: "ollama",
        baseUrl,
        model: requestedModel,
        steps: {
          tokenSaved: true,
          bridgeReachable: true,
          authenticationSuccessful: false,
          ollamaReachable: bridgeOllamaHealthy,
          qwenInstalled: false,
        },
        configured: false,
        connected: false,
        ready: false,
        isBridgeEndpoint: true,
        hasBridgeToken: true,
        bridgeTokenPreview: maskSecret(effectiveToken),
        installedModels: [],
        version,
        stageFailed: "bridge_unreachable",
        failureReason: describeFetchError(err, `${baseUrl}/api/status`),
        checkedAt,
      };
    }

    if (statusProbe.status === 401 || statusProbe.status === 403) {
      const bridgeErr =
        typeof statusProbe.json?.error === "string"
          ? statusProbe.json.error
          : "Invalid X-ARTEX-LOCAL-TOKEN";
      return {
        provider: "ollama",
        baseUrl,
        model: requestedModel,
        steps: {
          tokenSaved: true,
          bridgeReachable: true,
          authenticationSuccessful: false,
          ollamaReachable: bridgeOllamaHealthy,
          qwenInstalled: false,
        },
        configured: false,
        connected: false,
        ready: false,
        isBridgeEndpoint: true,
        hasBridgeToken: true,
        bridgeTokenPreview: maskSecret(effectiveToken),
        installedModels: [],
        version,
        stageFailed: "auth_failed",
        failureReason: `Bridge authentication failed (HTTP ${statusProbe.status}): ${bridgeErr}. Verify the saved token matches ~/.artex-ollama/access.token.`,
        checkedAt,
      };
    }

    if (!statusProbe.ok || !statusProbe.json?.success) {
      const errDetail =
        typeof statusProbe.json?.error === "string"
          ? statusProbe.json.error
          : `Bridge returned HTTP ${statusProbe.status} while querying local Ollama`;
      return {
        provider: "ollama",
        baseUrl,
        model: requestedModel,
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
        isBridgeEndpoint: true,
        hasBridgeToken: true,
        bridgeTokenPreview: maskSecret(effectiveToken),
        installedModels: [],
        version,
        stageFailed: "ollama_unreachable",
        failureReason: `Bridge authenticated, but local Ollama is unreachable: ${errDetail}`,
        checkedAt,
      };
    }

    const installedModels = Array.isArray(statusProbe.json.models)
      ? statusProbe.json.models.map((m) => String(m || "").trim()).filter(Boolean)
      : [];
    const statusVersion =
      typeof statusProbe.json.version === "string" ? statusProbe.json.version : version;
    const qwenInstalled = modelMatches(installedModels, "qwen2.5:0.5b");
    const requestedInstalled =
      modelMatches(installedModels, requestedModel) || qwenInstalled;
    const activeModel = modelMatches(installedModels, requestedModel)
      ? requestedModel
      : qwenInstalled
        ? "qwen2.5:0.5b"
        : installedModels[0] || requestedModel;

    if (!qwenInstalled && !requestedInstalled) {
      return {
        provider: "ollama",
        baseUrl,
        model: requestedModel,
        steps: {
          tokenSaved: true,
          bridgeReachable: true,
          authenticationSuccessful: true,
          ollamaReachable: true,
          qwenInstalled: false,
        },
        configured: false,
        connected: true,
        ready: false,
        isBridgeEndpoint: true,
        hasBridgeToken: true,
        bridgeTokenPreview: maskSecret(effectiveToken),
        installedModels,
        version: statusVersion,
        stageFailed: "model_missing",
        failureReason: `Bridge and Ollama are online, but qwen2.5:0.5b is not installed (found: ${installedModels.length > 0 ? installedModels.join(", ") : "none"}). Run "ollama pull qwen2.5:0.5b" or click Pull.`,
        checkedAt,
      };
    }

    return {
      provider: "ollama",
      baseUrl,
      model: activeModel,
      steps: {
        tokenSaved: true,
        bridgeReachable: true,
        authenticationSuccessful: true,
        ollamaReachable: true,
        qwenInstalled,
      },
      configured: qwenInstalled || requestedInstalled,
      connected: true,
      ready: qwenInstalled || requestedInstalled,
      isBridgeEndpoint: true,
      hasBridgeToken: true,
      bridgeTokenPreview: maskSecret(effectiveToken),
      installedModels,
      version: statusVersion,
      stageFailed: qwenInstalled ? null : "model_missing",
      failureReason: qwenInstalled
        ? null
        : `Connected using ${activeModel}, but qwen2.5:0.5b is not installed yet.`,
      checkedAt,
    };
  }

  // Otherwise target is a direct Ollama daemon (or reverse proxy directly to Ollama :11434)
  try {
    const authHeaders = effectiveToken ? { "X-ARTEX-LOCAL-TOKEN": effectiveToken } : undefined;
    const [versionProbe, tagsProbe] = await Promise.all([
      rawFetchJson(`${baseUrl}/api/version`, { method: "GET", headers: authHeaders, timeoutMs: 4000 }),
      rawFetchJson(`${baseUrl}/api/tags`, { method: "GET", headers: authHeaders, timeoutMs: 4000 }),
    ]);

    if (tagsProbe.status === 401 || tagsProbe.status === 403 || versionProbe.status === 401 || versionProbe.status === 403) {
      return {
        provider: "ollama",
        baseUrl,
        model: requestedModel,
        steps: {
          tokenSaved,
          bridgeReachable: true,
          authenticationSuccessful: false,
          ollamaReachable: false,
          qwenInstalled: false,
        },
        configured: false,
        connected: false,
        ready: false,
        isBridgeEndpoint: false,
        hasBridgeToken: tokenSaved,
        bridgeTokenPreview: maskSecret(effectiveToken),
        installedModels: [],
        version: null,
        stageFailed: "auth_failed",
        failureReason: "Endpoint rejected the provided authentication header (HTTP 401/403).",
        checkedAt,
      };
    }

    if (!versionProbe.ok && !tagsProbe.ok) {
      return {
        provider: "ollama",
        baseUrl,
        model: requestedModel,
        steps: {
          tokenSaved,
          bridgeReachable: true,
          authenticationSuccessful: true,
          ollamaReachable: false,
          qwenInstalled: false,
        },
        configured: false,
        connected: false,
        ready: false,
        isBridgeEndpoint: false,
        hasBridgeToken: tokenSaved,
        bridgeTokenPreview: maskSecret(effectiveToken),
        installedModels: [],
        version: null,
        stageFailed: "ollama_unreachable",
        failureReason: `Endpoint ${baseUrl} responded with HTTP ${tagsProbe.status || versionProbe.status} on /api/tags.`,
        checkedAt,
      };
    }

    const rawModels = Array.isArray(tagsProbe.json?.models)
      ? (tagsProbe.json?.models as Array<{ name?: string }>)
      : [];
    const installedModels = rawModels
      .map((item) => (typeof item?.name === "string" ? item.name.trim() : ""))
      .filter(Boolean);
    const version =
      typeof versionProbe.json?.version === "string" ? versionProbe.json.version : null;

    const qwenInstalled = modelMatches(installedModels, "qwen2.5:0.5b");
    const requestedInstalled = modelMatches(installedModels, requestedModel) || qwenInstalled;
    const activeModel = modelMatches(installedModels, requestedModel)
      ? requestedModel
      : qwenInstalled
        ? "qwen2.5:0.5b"
        : installedModels[0] || requestedModel;

    if (!qwenInstalled && !requestedInstalled) {
      return {
        provider: "ollama",
        baseUrl,
        model: requestedModel,
        steps: {
          tokenSaved,
          bridgeReachable: true,
          authenticationSuccessful: true,
          ollamaReachable: true,
          qwenInstalled: false,
        },
        configured: false,
        connected: true,
        ready: false,
        isBridgeEndpoint: false,
        hasBridgeToken: tokenSaved,
        bridgeTokenPreview: maskSecret(effectiveToken),
        installedModels,
        version,
        stageFailed: "model_missing",
        failureReason: `Ollama daemon reachable at ${baseUrl}, but qwen2.5:0.5b is not installed (models: ${installedModels.length > 0 ? installedModels.join(", ") : "none"}).`,
        checkedAt,
      };
    }

    return {
      provider: "ollama",
      baseUrl,
      model: activeModel,
      steps: {
        tokenSaved,
        bridgeReachable: true,
        authenticationSuccessful: true,
        ollamaReachable: true,
        qwenInstalled,
      },
      configured: qwenInstalled || requestedInstalled,
      connected: true,
      ready: qwenInstalled || requestedInstalled,
      isBridgeEndpoint: false,
      hasBridgeToken: tokenSaved,
      bridgeTokenPreview: maskSecret(effectiveToken),
      installedModels,
      version,
      stageFailed: qwenInstalled ? null : "model_missing",
      failureReason: qwenInstalled
        ? null
        : `Connected to ${activeModel}, but qwen2.5:0.5b is not installed yet.`,
      checkedAt,
    };
  } catch (err) {
    return {
      provider: "ollama",
      baseUrl,
      model: requestedModel,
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
      isBridgeEndpoint: false,
      hasBridgeToken: tokenSaved,
      bridgeTokenPreview: maskSecret(effectiveToken),
      installedModels: [],
      version: null,
      stageFailed: "ollama_unreachable",
      failureReason: describeFetchError(err, baseUrl),
      checkedAt,
    };
  }
}

export async function probeOllamaStatus(
  overrideModel?: string,
  overrideBaseUrl?: string,
  overrideBridgeToken?: string
): Promise<OllamaStatusReport> {
  const diag = await runOllamaBridgeDiagnostics({
    model: overrideModel,
    baseUrl: overrideBaseUrl,
    bridgeToken: overrideBridgeToken,
  });

  const modelInstalled =
    diag.steps.qwenInstalled ||
    (diag.installedModels.length > 0 && modelMatches(diag.installedModels, diag.model));
  const passedAllChecks = diag.connected && diag.steps.authenticationSuccessful && diag.steps.ollamaReachable && modelInstalled;

  return {
    provider: "ollama",
    model: diag.model,
    activeModel: diag.model,
    baseUrl: diag.baseUrl,
    configured: passedAllChecks,
    connected: diag.connected,
    modelInstalled,
    version: diag.version,
    models: diag.installedModels,
    apiKeyRequired: false,
    cloudRequired: false,
    signInRequired: false,
    ready: passedAllChecks,
    ...(diag.failureReason ? { error: diag.failureReason } : {}),
    diagnostics: diag,
  };
}

export function createOllamaProviderRouter(options?: OllamaRouterOptions): express.Router {
  const router = express.Router();

  router.get("/config", (req: Request, res: Response) => {
    const cfg = options?.getOrgConfig?.(req) || null;
    const effectiveToken = getEffectiveBridgeToken(cfg?.bridgeToken);
    let defaultBaseUrl = "http://127.0.0.1:11434";
    try {
      defaultBaseUrl = getOllamaBaseUrl(cfg?.baseUrl);
    } catch {
      defaultBaseUrl = "http://127.0.0.1:11434";
    }
    res.json({
      baseUrl: cfg?.baseUrl || "",
      customBaseUrl: cfg?.baseUrl || "",
      effectiveBaseUrl: defaultBaseUrl,
      model: cfg?.model || OLLAMA_DEFAULT_MODEL,
      hasBridgeToken: Boolean(effectiveToken),
      bridgeTokenPreview: maskSecret(effectiveToken),
    });
  });

  router.put("/config", async (req: Request, res: Response) => {
    const cfg = options?.getOrgConfig?.(req) || null;
    const rawUrl = typeof req.body?.baseUrl === "string" ? req.body.baseUrl.trim() : "";
    const rawModel = typeof req.body?.model === "string" ? req.body.model.trim() : "";
    const hasTokenField = typeof req.body?.bridgeToken === "string";
    const clearBridgeToken = Boolean(req.body?.clearBridgeToken);
    const incomingToken = hasTokenField ? req.body.bridgeToken.trim() : undefined;

    let validatedUrl = "";
    if (rawUrl) {
      try {
        validatedUrl = validateOllamaUrl(rawUrl);
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : "INVALID_OLLAMA_URL" });
        return;
      }
    }

    const validatedModel = rawModel || OLLAMA_DEFAULT_MODEL;
    if (!SAFE_MODEL_REGEX.test(validatedModel)) {
      res.status(400).json({ error: "INVALID_MODEL_NAME" });
      return;
    }

    const nextBridgeToken = clearBridgeToken
      ? ""
      : incomingToken !== undefined && incomingToken.length > 0
        ? incomingToken
        : cfg?.bridgeToken;

    options?.saveOrgConfig?.(req, {
      baseUrl: validatedUrl,
      model: validatedModel,
      ...(clearBridgeToken
        ? { bridgeToken: "", clearBridgeToken: true }
        : incomingToken && incomingToken.length > 0
          ? { bridgeToken: incomingToken }
          : {}),
    });

    const diagnostics = await runOllamaBridgeDiagnostics({
      baseUrl: validatedUrl || undefined,
      model: validatedModel,
      bridgeToken: nextBridgeToken,
    });
    const status = await probeOllamaStatus(
      validatedModel,
      validatedUrl || undefined,
      nextBridgeToken
    );

    res.json({
      saved: true,
      baseUrl: validatedUrl,
      model: validatedModel,
      hasBridgeToken: diagnostics.hasBridgeToken,
      bridgeTokenPreview: diagnostics.bridgeTokenPreview,
      status,
      diagnostics,
    });
  });

  router.post("/test-bridge", async (req: Request, res: Response) => {
    const cfg = options?.getOrgConfig?.(req) || null;
    const overrideUrl =
      typeof req.body?.baseUrl === "string" && req.body.baseUrl.trim()
        ? req.body.baseUrl.trim()
        : cfg?.baseUrl;
    const overrideModel =
      typeof req.body?.model === "string" && req.body.model.trim()
        ? req.body.model.trim()
        : cfg?.model || OLLAMA_DEFAULT_MODEL;
    const overrideToken =
      typeof req.body?.bridgeToken === "string" && req.body.bridgeToken.trim()
        ? req.body.bridgeToken.trim()
        : cfg?.bridgeToken;

    const diagnostics = await runOllamaBridgeDiagnostics({
      baseUrl: overrideUrl,
      model: overrideModel,
      bridgeToken: overrideToken,
    });

    res.json(diagnostics);
  });

  router.get("/bridge-status", async (req: Request, res: Response) => {
    const cfg = options?.getOrgConfig?.(req) || null;
    const diagnostics = await runOllamaBridgeDiagnostics({
      baseUrl: cfg?.baseUrl,
      model: cfg?.model,
      bridgeToken: cfg?.bridgeToken,
    });
    res.json(diagnostics);
  });

  // Live provider readiness against the local or configured Ollama server/bridge
  router.get("/status", async (req: Request, res: Response) => {
    const cfg = options?.getOrgConfig?.(req) || null;
    const status = await probeOllamaStatus(cfg?.model, cfg?.baseUrl, cfg?.bridgeToken);
    if (!status.connected) {
      res.status(503).json(status);
      return;
    }
    res.json(status);
  });

  // Pull the configured model locally if not yet installed
  router.post("/pull", async (req: Request, res: Response) => {
    const cfg = options?.getOrgConfig?.(req) || null;
    const requestedModel =
      typeof req.body?.model === "string" && req.body.model.trim()
        ? req.body.model.trim()
        : cfg?.model || OLLAMA_DEFAULT_MODEL;
    if (!SAFE_MODEL_REGEX.test(requestedModel)) {
      res.status(400).json({ success: false, error: "INVALID_MODEL_NAME" });
      return;
    }

    try {
      const result = await ollamaRequest<Record<string, unknown>>(
        "/api/pull",
        { name: requestedModel, stream: false },
        300_000,
        cfg?.baseUrl,
        cfg?.bridgeToken
      );
      res.json({
        success: true,
        provider: "ollama",
        model: requestedModel,
        result,
      });
    } catch (error) {
      res.status(503).json({
        success: false,
        provider: "ollama",
        model: requestedModel,
        error: error instanceof Error ? error.message : "OLLAMA_PULL_FAILED",
      });
    }
  });

  // Generate a response through the local or configured Ollama model (supports bridge or direct daemon)
  router.post("/chat", async (req: Request, res: Response) => {
    const cfg = options?.getOrgConfig?.(req) || null;
    const rawMessages = Array.isArray(req.body?.messages) ? req.body.messages : [];
    if (rawMessages.length === 0 || rawMessages.length > 60) {
      res.status(400).json({ error: "MESSAGES_REQUIRED" });
      return;
    }

    const requestedModel =
      typeof req.body?.model === "string" && req.body.model.trim()
        ? req.body.model.trim()
        : cfg?.model || OLLAMA_DEFAULT_MODEL;

    if (!SAFE_MODEL_REGEX.test(requestedModel)) {
      res.status(400).json({ error: "INVALID_MODEL_NAME" });
      return;
    }

    const safeMessages = rawMessages.map((entry: unknown) => {
      const msg = (entry && typeof entry === "object" ? entry : {}) as {
        role?: unknown;
        content?: unknown;
      };
      const role =
        msg.role === "system" || msg.role === "user" || msg.role === "assistant"
          ? msg.role
          : "user";
      return {
        role,
        content: String(msg.content ?? "").slice(0, 50_000),
      };
    });

    try {
      const result = await ollamaRequest<{
        message?: { content?: string };
        response?: string;
        done?: boolean;
      }>(
        "/api/chat",
        {
          model: requestedModel,
          messages: safeMessages,
          stream: false,
        },
        120_000,
        cfg?.baseUrl,
        cfg?.bridgeToken
      );

      res.json({
        provider: "ollama",
        model: requestedModel,
        response: result.message?.content ?? result.response ?? "",
        done: result.done ?? true,
        apiKeyRequired: false,
      });
    } catch (error) {
      res.status(503).json({
        error: "OLLAMA_CHAT_FAILED",
        detail: error instanceof Error ? error.message : "UNKNOWN_ERROR",
      });
    }
  });

  // List locally installed models (works against both ARTEX bridge /api/models and direct Ollama /api/tags)
  router.get("/models", async (req: Request, res: Response) => {
    const cfg = options?.getOrgConfig?.(req) || null;
    try {
      const diag = await runOllamaBridgeDiagnostics({
        baseUrl: cfg?.baseUrl,
        model: cfg?.model,
        bridgeToken: cfg?.bridgeToken,
      });
      if (!diag.connected || !diag.steps.ollamaReachable) {
        res.status(503).json({
          error: diag.failureReason || "OLLAMA_UNAVAILABLE",
          diagnostics: diag,
        });
        return;
      }
      res.json({
        provider: "ollama",
        models: diag.installedModels.map((name) => ({ name })),
      });
    } catch (error) {
      res.status(503).json({
        error: error instanceof Error ? error.message : "OLLAMA_UNAVAILABLE",
      });
    }
  });

  return router;
}

export type AgentMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

export type AgentAIOptions = {
  provider?: "gemini" | "ollama";
  model?: string;
  baseUrl?: string;
  bridgeToken?: string;
  messages: AgentMessage[];
  temperature?: number;
};

export async function runAgentAI(options: AgentAIOptions): Promise<{
  provider: "ollama";
  model: string;
  content: string;
  done: boolean;
}> {
  const provider = options.provider || "ollama";

  if (provider === "ollama") {
    const model = options.model?.trim() || OLLAMA_DEFAULT_MODEL;
    if (!SAFE_MODEL_REGEX.test(model)) {
      throw new Error("INVALID_OLLAMA_MODEL_NAME");
    }

    const result = await ollamaRequest<{
      message?: { content?: string };
      response?: string;
      done?: boolean;
    }>(
      "/api/chat",
      {
        model,
        messages: options.messages,
        stream: false,
        options: {
          temperature: options.temperature ?? 0.3,
        },
      },
      120_000,
      options.baseUrl,
      options.bridgeToken
    );

    return {
      provider: "ollama",
      model,
      content: result.message?.content ?? result.response ?? "",
      done: result.done ?? true,
    };
  }

  throw new Error(`UNSUPPORTED_AGENT_PROVIDER_${provider}`);
}
