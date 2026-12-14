import type {
  PipelineDefinition,
  PipelineId,
  PipelineSSEEvent,
  PluginDefinition,
  PluginId,
  UploadedDocumentMeta,
  WorkspaceAction,
  WorkspaceClientContext,
} from '../shared/plugins';

export type { WorkspaceAction, WorkspaceClientContext };

function extractCleanErrorMessage(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as {
        error?: { message?: string } | string;
        message?: string;
      };
      if (typeof parsed.message === 'string' && parsed.message.trim()) {
        return extractCleanErrorMessage(parsed.message);
      }
      if (typeof parsed.error === 'object' && parsed.error?.message) {
        return parsed.error.message.trim();
      }
      if (typeof parsed.error === 'string' && parsed.error.trim()) {
        return parsed.error.trim();
      }
    } catch {
      // Return original text
    }
  }
  return raw;
}

export async function apiRequest<T>(
  path: string,
  token: string | null,
  options: RequestInit = {},
  attempt = 0
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'ARTEX-AI',
    ...(options.headers as Record<string, string> | undefined),
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`/api/v1${path}`, {
    ...options,
    credentials: 'include',
    headers,
  });

  if (response.status === 401 && !path.startsWith('/auth/')) {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('artix:auth-expired'));
    }
  }

  if (response.status === 204) {
    return null as T;
  }

  const rawText = await response.text();
  const trimmed = rawText.trim();
  const looksLikeHtml = trimmed.startsWith('<!') || trimmed.startsWith('<html');

  if (looksLikeHtml && attempt === 0) {
    await new Promise((r) => setTimeout(r, 450));
    return apiRequest<T>(path, token, options, 1);
  }

  let payload: unknown = {};
  if (rawText) {
    try {
      payload = JSON.parse(rawText);
    } catch {
      if (response.ok) {
        throw new Error(
          looksLikeHtml
            ? 'Server is reconnecting. Please wait a moment and try again.'
            : 'Unexpected response format from server. Please refresh and try again.'
        );
      }
      payload = { message: response.statusText || 'Request failed' };
    }
  }

  if (!response.ok) {
    const rawMsg =
      (payload as { message?: string; error?: string }).message ||
      (payload as { error?: string }).error ||
      response.statusText;
    throw new Error(extractCleanErrorMessage(rawMsg));
  }

  return payload as T;
}

export async function fetchPluginCatalog(token: string): Promise<{
  plugins: PluginDefinition[];
  pipelines: PipelineDefinition[];
}> {
  return apiRequest('/plugins', token);
}

const BINARY_MIME_PREFIXES = ['image/', 'application/pdf'];

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(reader.error || new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

export async function uploadDocumentFile(
  file: File,
  token: string,
  conversationId?: string
): Promise<UploadedDocumentMeta> {
  if (file.size > 5 * 1024 * 1024) {
    throw new Error(`${file.name} exceeds the 5 MB upload limit`);
  }

  const mime = file.type || 'text/plain';
  const isBinary =
    BINARY_MIME_PREFIXES.some((prefix) => mime.toLowerCase().startsWith(prefix)) ||
    /\.(pdf|png|jpe?g|webp)$/i.test(file.name);

  let textContent: string | undefined;
  let base64Data: string | undefined;

  if (isBinary) {
    base64Data = await readFileAsBase64(file);
  } else {
    textContent = await file.text();
  }

  return apiRequest<UploadedDocumentMeta>('/documents', token, {
    method: 'POST',
    body: JSON.stringify({
      filename: file.name,
      mimeType: mime,
      sizeBytes: Math.max(1, file.size),
      textContent,
      base64Data,
      ...(conversationId ? { conversationId } : {}),
    }),
  });
}

export async function downloadDocumentFile(
  docId: string,
  filename: string,
  token: string
): Promise<void> {
  const response = await fetch(`/api/v1/documents/${encodeURIComponent(docId)}/download`, {
    method: 'GET',
    credentials: 'include',
    headers: {
      'X-Requested-With': 'ARTEX-AI',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });
  if (!response.ok) {
    throw new Error(`Failed to download ${filename} (${response.status})`);
  }
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename || 'document.txt';
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export interface StreamPipelineInput {
  token: string;
  prompt: string;
  pipelineId: PipelineId;
  pluginIds?: PluginId[];
  agentId?: string;
  conversationId?: string;
  documentIds?: string[];
  provider?: 'gemini' | 'openai' | 'anthropic' | 'ollama';
  model?: string;
  locale: 'en' | 'he';
  voiceMode?: boolean;
  workspaceContext?: WorkspaceClientContext;
  signal?: AbortSignal;
  onEvent: (event: PipelineSSEEvent) => void;
}

export async function streamPipelineRun({
  token,
  prompt,
  pipelineId,
  pluginIds,
  agentId,
  conversationId,
  documentIds,
  provider = 'gemini',
  model,
  locale,
  voiceMode = false,
  workspaceContext,
  signal,
  onEvent,
}: StreamPipelineInput): Promise<void> {
  const response = await fetch('/api/v1/pipelines/run-stream', {
    method: 'POST',
    credentials: 'include',
    signal,
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'ARTEX-AI',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      prompt,
      pipelineId,
      pluginIds: pluginIds || [],
      ...(agentId ? { agentId } : {}),
      ...(conversationId ? { conversationId } : {}),
      documentIds: documentIds || [],
      provider,
      ...(model?.trim() ? { model: model.trim() } : {}),
      locale,
      ...(voiceMode ? { voiceMode: true } : {}),
      ...(workspaceContext ? { workspaceContext } : {}),
    }),
  });

  if (response.status === 401 && typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('artix:auth-expired'));
  }

  if (!response.ok) {
    const errPayload = await response.json().catch(() => ({}));
    const rawMsg =
      (errPayload as { message?: string; error?: string }).message ||
      (errPayload as { error?: string }).error ||
      response.statusText;
    throw new Error(extractCleanErrorMessage(rawMsg));
  }

  const ct = response.headers.get('content-type') || '';
  if (ct.includes('text/html')) {
    throw new Error('Server is reconnecting. Please wait a moment and try again.');
  }

  if (!response.body) {
    throw new Error('Streaming response body unavailable');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let boundary = buffer.indexOf('\n\n');
    while (boundary !== -1) {
      const frame = buffer.slice(0, boundary).trim();
      buffer = buffer.slice(boundary + 2);

      if (frame) {
        const lines = frame.split('\n');
        for (const line of lines) {
          if (line.startsWith('data:')) {
            const rawJson = line.slice(5).trim();
            if (rawJson) {
              const parsed = JSON.parse(rawJson) as PipelineSSEEvent;
              onEvent(parsed);
            }
          }
        }
      }
      boundary = buffer.indexOf('\n\n');
    }
  }
}

export type VoiceName = 'Kore' | 'Puck' | 'Charon' | 'Fenrir' | 'Zephyr';

export async function transcribeAudio(
  token: string,
  base64Audio: string,
  mimeType: string,
  locale: 'en' | 'he'
): Promise<{ transcript: string }> {
  return apiRequest<{ transcript: string }>('/audio/transcribe', token, {
    method: 'POST',
    body: JSON.stringify({
      base64Audio,
      mimeType,
      locale,
    }),
  });
}

export interface SynthesizeSpeechResponse {
  audioBase64: string | null;
  mimeType: string | null;
  voiceName: VoiceName;
  fallback?: 'browser';
  reason?: string;
  retryAfterMs?: number;
}

export async function synthesizeSpeech(
  token: string,
  text: string,
  voiceName: VoiceName,
  locale: 'en' | 'he'
): Promise<SynthesizeSpeechResponse> {
  return apiRequest<SynthesizeSpeechResponse>(
    '/audio/speak',
    token,
    {
      method: 'POST',
      body: JSON.stringify({
        text,
        voiceName,
        locale,
      }),
    }
  );
}

