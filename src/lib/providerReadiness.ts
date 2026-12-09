import { apiRequest } from './api';
import { ARTEXLocalOllama } from './localOllama';

export type OllamaVerificationSteps = {
  tokenSaved: boolean;
  bridgeReachable: boolean;
  authenticationSuccessful: boolean;
  ollamaReachable: boolean;
  qwenInstalled: boolean;
};

export type OllamaDiagnosticsSummary = {
  steps: OllamaVerificationSteps;
  configured: boolean;
  connected: boolean;
  ready: boolean;
  stageFailed: string | null;
  failureReason: string | null;
  hasBridgeToken?: boolean;
  bridgeTokenPreview?: string;
  installedModels?: string[];
  baseUrl?: string;
};

export type ProviderStatus = {
  id?: string;
  provider: string;
  model: string;
  configured: boolean;
  connected?: boolean;
  modelInstalled?: boolean;
  ready?: boolean;
  apiKeyRequired?: boolean;
  signInRequired?: boolean;
  local?: boolean;
  models?: string[];
  baseUrl?: string;
  customBaseUrl?: string;
  hasBridgeToken?: boolean;
  bridgeTokenPreview?: string;
  version?: string | null;
  source?: string;
  bridgeReachable?: boolean;
  bridgeNeedsToken?: boolean;
  directReachable?: boolean;
  diagnostics?: OllamaDiagnosticsSummary;
  error?: string;
};

type RawReadinessResponse = {
  providers?: Array<ProviderStatus & { defaultModel?: string }>;
};

async function fetchServerProviders(token: string): Promise<ProviderStatus[]> {
  try {
    const data = await apiRequest<RawReadinessResponse>('/providers/readiness', token);
    if (Array.isArray(data?.providers)) {
      return data.providers.map((item) => ({
        ...item,
        provider: item.provider || item.id || 'unknown',
        model: item.model || item.defaultModel || '',
      }));
    }
  } catch {
    // Fall back cleanly to /models if readiness probe fails transiently
  }

  const fallback = await apiRequest<RawReadinessResponse>('/models', token);
  if (!Array.isArray(fallback?.providers)) {
    throw new Error('PROVIDER_READINESS_CHECK_FAILED');
  }
  return fallback.providers.map((item) => ({
    ...item,
    provider: item.provider || item.id || 'unknown',
    model: item.model || item.defaultModel || '',
  }));
}

export async function loadProviderReadiness(token: string): Promise<ProviderStatus[]> {
  const [serverList, browserOllama] = await Promise.all([
    fetchServerProviders(token),
    ARTEXLocalOllama.probeBrowserOllamaUnified().catch(() => null),
  ]);

  return serverList.map((item) => {
    if (item.provider !== 'ollama' || !browserOllama) {
      return item;
    }

    // If server already sees a ready Ollama (local self-hosted server or configured tunnel URL),
    // keep server readiness and enrich with any extra browser metadata.
    if (item.connected && item.ready && item.modelInstalled) {
      return {
        ...item,
        configured: true,
        bridgeReachable: browserOllama.bridgeReachable,
        bridgeNeedsToken: browserOllama.bridgeNeedsToken,
        directReachable: browserOllama.directReachable,
      };
    }

    if (browserOllama.connected) {
      const mergedModels = Array.from(
        new Set([...(item.models || []), ...(browserOllama.models || [])])
      );
      const ready = Boolean(browserOllama.modelReady && mergedModels.length > 0);
      return {
        ...item,
        configured: ready,
        connected: true,
        ready,
        modelInstalled: ready || Boolean(item.modelInstalled),
        model: browserOllama.activeModel || item.model || ARTEXLocalOllama.getPreferredModel(),
        models: mergedModels,
        version: browserOllama.version || item.version,
        source: browserOllama.source === 'bridge' ? 'browser-bridge' : 'browser-direct',
        baseUrl: browserOllama.baseUrl,
        bridgeReachable: browserOllama.bridgeReachable,
        bridgeNeedsToken: browserOllama.bridgeNeedsToken,
        directReachable: browserOllama.directReachable,
        diagnostics: browserOllama.diagnostics || item.diagnostics,
        error: browserOllama.error,
      };
    }

    if (browserOllama.bridgeReachable) {
      return {
        ...item,
        configured: false,
        connected: false,
        ready: false,
        source: 'browser-bridge',
        baseUrl: browserOllama.baseUrl,
        bridgeReachable: true,
        bridgeNeedsToken: browserOllama.bridgeNeedsToken,
        directReachable: false,
        model: browserOllama.activeModel || item.model,
        version: browserOllama.version || item.version,
        diagnostics: browserOllama.diagnostics || item.diagnostics,
        error: browserOllama.error,
      };
    }

    return {
      ...item,
      configured: Boolean(item.connected && item.ready && item.modelInstalled),
    };
  });
}

export function getProviderLabel(provider: ProviderStatus): string {
  if (provider.provider === 'ollama') {
    if (provider.source === 'browser-bridge' && provider.ready && provider.configured) {
      return 'Configured · Local Bridge ready';
    }
    if (provider.source === 'browser-direct' && provider.ready && provider.configured) {
      return 'Configured · Browser Localhost ready';
    }
    if (provider.bridgeNeedsToken && !provider.connected) {
      return 'Bridge reachable · Auth/Token required';
    }
    if (provider.source === 'configured-server' && provider.ready && provider.configured) {
      return 'Configured · Remote Bridge/Ollama ready';
    }
    if (provider.ready && provider.configured) return 'Configured · Local model ready';
    if (provider.connected && !provider.modelInstalled) return 'Connected · Pull qwen2.5:0.5b';
    return 'Not configured · Check connection diagnostics';
  }

  return provider.configured ? 'Configured' : 'Not configured';
}
