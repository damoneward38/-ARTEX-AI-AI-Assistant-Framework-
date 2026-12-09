import express from "express";
import type { Express, Request, RequestHandler } from "express";
import {
  createOllamaProviderRouter,
  OLLAMA_DEFAULT_MODEL,
  probeOllamaStatus,
} from "./ollamaProvider.ts";
import type { OllamaOrgConfig, OllamaRouterOptions } from "./ollamaProvider.ts";

export const OLLAMA_PROVIDER = {
  id: "ollama",
  name: "Ollama",
  defaultModel: OLLAMA_DEFAULT_MODEL,
  local: true,
  apiKeyRequired: false,
  signInRequired: false,
  externalAccountRequired: false,
  endpoint: "/api/v1/providers/ollama",
  capabilities: ["chat", "local-inference", "agent-execution"] as const,
};

export interface ProviderRegistryOptions {
  isConfigured: (provider: "gemini" | "openai" | "anthropic" | "ollama") => boolean;
  getOrgOllamaConfig?: (req: Request) => OllamaOrgConfig | null;
  defaultModels: {
    gemini: string;
    openai: string;
    anthropic: string;
    ollama: string;
  };
}

export function registerLocalAIProvider(
  app: Express,
  authMiddleware: RequestHandler,
  options?: OllamaRouterOptions
): void {
  app.use("/api/v1/providers/ollama", authMiddleware, createOllamaProviderRouter(options));
}

export function createProviderReadinessRouter(
  options: ProviderRegistryOptions
): express.Router {
  const router = express.Router();

  router.get("/readiness", async (req, res) => {
    const orgCfg = options.getOrgOllamaConfig?.(req) || null;
    const ollamaStatus = await probeOllamaStatus(
      orgCfg?.model || options.defaultModels.ollama,
      orgCfg?.baseUrl,
      orgCfg?.bridgeToken
    );

    const providers = [
      {
        id: "gemini",
        provider: "gemini",
        model: options.defaultModels.gemini,
        configured: options.isConfigured("gemini"),
        connected: options.isConfigured("gemini"),
        ready: options.isConfigured("gemini"),
        apiKeyRequired: true,
        local: false,
        source: "existing",
      },
      {
        id: "openai",
        provider: "openai",
        model: options.defaultModels.openai,
        configured: options.isConfigured("openai"),
        connected: options.isConfigured("openai"),
        ready: options.isConfigured("openai"),
        apiKeyRequired: true,
        local: false,
        source: "optional",
      },
      {
        id: "anthropic",
        provider: "anthropic",
        model: options.defaultModels.anthropic,
        configured: options.isConfigured("anthropic"),
        connected: options.isConfigured("anthropic"),
        ready: options.isConfigured("anthropic"),
        apiKeyRequired: true,
        local: false,
        source: "optional",
      },
      {
        id: "ollama",
        provider: "ollama",
        model: ollamaStatus.model,
        configured: ollamaStatus.configured,
        connected: ollamaStatus.connected,
        modelInstalled: ollamaStatus.modelInstalled,
        ready: ollamaStatus.ready,
        apiKeyRequired: false,
        signInRequired: false,
        local: true,
        baseUrl: ollamaStatus.baseUrl,
        customBaseUrl: orgCfg?.baseUrl || "",
        hasBridgeToken: ollamaStatus.diagnostics?.hasBridgeToken ?? false,
        bridgeTokenPreview: ollamaStatus.diagnostics?.bridgeTokenPreview ?? "",
        version: ollamaStatus.version,
        models: ollamaStatus.models,
        source: orgCfg?.baseUrl ? "configured-server" : "server",
        ...(ollamaStatus.error ? { error: ollamaStatus.error } : {}),
        ...(ollamaStatus.diagnostics ? { diagnostics: ollamaStatus.diagnostics } : {}),
      },
    ];

    res.json({
      providers,
      ollamaDefinition: OLLAMA_PROVIDER,
      localAIAvailable: ollamaStatus.ready,
      localAIConnected: ollamaStatus.connected,
      apiKeysRequiredForLocalAI: false,
    });
  });

  return router;
}
