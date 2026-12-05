import crypto from "node:crypto";

export const GHL_API_BASE = "https://services.leadconnectorhq.com";
export const GHL_API_VERSION = "2021-07-28";
export const GHL_AUTH_URL = "https://marketplace.leadconnectorhq.com/oauth/chooselocation";
export const GHL_TOKEN_URL = "https://services.leadconnectorhq.com/oauth/token";

export const GHL_DEFAULT_SCOPES = [
  "contacts.readonly",
  "contacts.write",
  "opportunities.readonly",
  "opportunities.write",
  "conversations.readonly",
  "conversations.write",
  "conversations/message.readonly",
  "conversations/message.write",
  "calendars.readonly",
  "invoices.readonly",
  "locations.readonly",
] as const;

export interface GhlApiError extends Error {
  statusCode?: number;
}

function makeGhlError(message: string, statusCode = 502): GhlApiError {
  const err = new Error(message) as GhlApiError;
  err.statusCode = statusCode;
  return err;
}

export function assertSafeGhlId(value: string, label = "ID"): string {
  const cleaned = String(value || "").trim();
  if (!/^[a-zA-Z0-9_-]{3,128}$/.test(cleaned)) {
    throw makeGhlError(`Invalid GoHighLevel ${label}`, 400);
  }
  return cleaned;
}

export function maskSecret(secret?: string | null): string {
  if (!secret) return "";
  const trimmed = secret.trim();
  if (trimmed.length <= 6) return "••••••";
  return `••••${trimmed.slice(-4)}`;
}

export function timingSafeTokenMatch(expected: string, provided: string): boolean {
  const expectedHash = crypto.createHash("sha256").update(expected).digest();
  const providedHash = crypto.createHash("sha256").update(provided).digest();
  return crypto.timingSafeEqual(expectedHash, providedHash);
}

interface GhlRequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  query?: Record<string, string | number | undefined>;
  body?: Record<string, unknown>;
}

async function ghlRequest<T = Record<string, unknown>>(
  apiPath: string,
  token: string,
  options: GhlRequestOptions = {}
): Promise<T> {
  if (!token || !token.trim()) {
    throw makeGhlError("GoHighLevel integration token is not configured", 400);
  }
  const normalizedPath = apiPath.startsWith("/") ? apiPath : `/${apiPath}`;
  const url = new URL(`${GHL_API_BASE}${normalizedPath}`);
  if (options.query) {
    for (const [k, v] of Object.entries(options.query)) {
      if (v !== undefined && v !== null && String(v) !== "") {
        url.searchParams.set(k, String(v));
      }
    }
  }

  const headers: Record<string, string> = {
    Authorization: `Bearer ${token.trim()}`,
    Version: GHL_API_VERSION,
    Accept: "application/json",
  };

  let serializedBody: string | undefined;
  if (options.body) {
    headers["Content-Type"] = "application/json";
    serializedBody = JSON.stringify(options.body);
  }

  const res = await fetch(url.toString(), {
    method: options.method || "GET",
    headers,
    body: serializedBody,
    signal: AbortSignal.timeout(15_000),
  });

  const text = await res.text();
  let parsed: Record<string, unknown> = {};
  if (text) {
    try {
      parsed = JSON.parse(text) as Record<string, unknown>;
    } catch {
      parsed = { message: text.slice(0, 300) };
    }
  }

  if (!res.ok) {
    const rawMsg =
      (typeof parsed.message === "string" && parsed.message) ||
      (typeof parsed.error === "string" && parsed.error) ||
      `GoHighLevel API v2 returned HTTP ${res.status}`;
    throw makeGhlError(rawMsg.slice(0, 300), res.status);
  }

  return parsed as T;
}

export async function fetchGhlLocation(token: string, locationId: string) {
  const safeLoc = assertSafeGhlId(locationId, "Location ID");
  return ghlRequest<{ location?: Record<string, unknown>; [key: string]: unknown }>(
    `/locations/${encodeURIComponent(safeLoc)}`,
    token
  );
}

export async function listGhlContacts(
  token: string,
  locationId: string,
  query?: string,
  limit = 25
) {
  const safeLoc = assertSafeGhlId(locationId, "Location ID");
  return ghlRequest<{ contacts?: Array<Record<string, unknown>>; meta?: Record<string, unknown> }>(
    "/contacts/",
    token,
    {
      query: {
        locationId: safeLoc,
        query: query?.trim() || undefined,
        limit: Math.max(1, Math.min(100, limit)),
      },
    }
  );
}

export async function createGhlContact(
  token: string,
  locationId: string,
  payload: {
    firstName?: string;
    lastName?: string;
    name?: string;
    email?: string;
    phone?: string;
    companyName?: string;
    tags?: string[];
  }
) {
  const safeLoc = assertSafeGhlId(locationId, "Location ID");
  return ghlRequest<{ contact?: Record<string, unknown> }>("/contacts/", token, {
    method: "POST",
    body: {
      locationId: safeLoc,
      ...payload,
    },
  });
}

export async function listGhlPipelines(token: string, locationId: string) {
  const safeLoc = assertSafeGhlId(locationId, "Location ID");
  return ghlRequest<{ pipelines?: Array<Record<string, unknown>> }>(
    "/opportunities/pipelines",
    token,
    {
      query: { locationId: safeLoc },
    }
  );
}

export async function searchGhlOpportunities(
  token: string,
  locationId: string,
  params: { query?: string; pipelineId?: string; limit?: number } = {}
) {
  const safeLoc = assertSafeGhlId(locationId, "Location ID");
  return ghlRequest<{ opportunities?: Array<Record<string, unknown>>; meta?: Record<string, unknown> }>(
    "/opportunities/search",
    token,
    {
      query: {
        location_id: safeLoc,
        q: params.query?.trim() || undefined,
        pipeline_id: params.pipelineId?.trim() || undefined,
        limit: Math.max(1, Math.min(100, params.limit || 25)),
      },
    }
  );
}

export async function createGhlOpportunity(
  token: string,
  locationId: string,
  payload: {
    pipelineId: string;
    pipelineStageId?: string;
    contactId: string;
    name: string;
    monetaryValue?: number;
    status?: "open" | "won" | "lost" | "abandoned";
  }
) {
  const safeLoc = assertSafeGhlId(locationId, "Location ID");
  const safePipeline = assertSafeGhlId(payload.pipelineId, "Pipeline ID");
  const safeContact = assertSafeGhlId(payload.contactId, "Contact ID");
  return ghlRequest<{ opportunity?: Record<string, unknown> }>("/opportunities/", token, {
    method: "POST",
    body: {
      locationId: safeLoc,
      pipelineId: safePipeline,
      pipelineStageId: payload.pipelineStageId || undefined,
      contactId: safeContact,
      name: payload.name,
      monetaryValue: payload.monetaryValue,
      status: payload.status || "open",
    },
  });
}

export async function searchGhlConversations(
  token: string,
  locationId: string,
  query?: string,
  limit = 25
) {
  const safeLoc = assertSafeGhlId(locationId, "Location ID");
  return ghlRequest<{ conversations?: Array<Record<string, unknown>>; total?: number }>(
    "/conversations/search",
    token,
    {
      query: {
        locationId: safeLoc,
        query: query?.trim() || undefined,
        limit: Math.max(1, Math.min(50, limit)),
      },
    }
  );
}

export async function sendGhlMessage(
  token: string,
  payload: {
    type: "Email" | "SMS";
    contactId: string;
    subject?: string;
    message: string;
  }
) {
  const safeContact = assertSafeGhlId(payload.contactId, "Contact ID");
  const body: Record<string, unknown> = {
    type: payload.type,
    contactId: safeContact,
  };
  if (payload.type === "Email") {
    body.subject = payload.subject || "ARTEX Security Update";
    body.html = `<p>${payload.message
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/\n/g, "<br/>")}</p>`;
    body.message = payload.message;
  } else {
    body.message = payload.message;
  }
  return ghlRequest<Record<string, unknown>>("/conversations/messages", token, {
    method: "POST",
    body,
  });
}

export async function listGhlCalendars(token: string, locationId: string) {
  const safeLoc = assertSafeGhlId(locationId, "Location ID");
  return ghlRequest<{ calendars?: Array<Record<string, unknown>> }>("/calendars/", token, {
    query: { locationId: safeLoc },
  });
}

export async function listGhlInvoices(token: string, locationId: string, limit = 25) {
  const safeLoc = assertSafeGhlId(locationId, "Location ID");
  return ghlRequest<{ invoices?: Array<Record<string, unknown>>; total?: number }>(
    "/invoices/",
    token,
    {
      query: {
        altId: safeLoc,
        altType: "location",
        limit: Math.max(1, Math.min(100, limit)),
      },
    }
  );
}

export function buildGhlOAuthAuthorizeUrl(params: {
  clientId: string;
  redirectUri: string;
  state: string;
  scopes?: readonly string[];
}): string {
  const url = new URL(GHL_AUTH_URL);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", params.clientId.trim());
  url.searchParams.set("redirect_uri", params.redirectUri);
  url.searchParams.set("scope", (params.scopes || GHL_DEFAULT_SCOPES).join(" "));
  url.searchParams.set("state", params.state);
  return url.toString();
}

export interface GhlOAuthTokenResult {
  access_token: string;
  refresh_token?: string;
  expires_in?: number;
  locationId?: string;
  userType?: string;
  scope?: string;
}

export async function exchangeGhlOAuthCode(params: {
  clientId: string;
  clientSecret: string;
  code: string;
  redirectUri: string;
}): Promise<GhlOAuthTokenResult> {
  const form = new URLSearchParams({
    client_id: params.clientId.trim(),
    client_secret: params.clientSecret.trim(),
    grant_type: "authorization_code",
    code: params.code,
    user_type: "Location",
    redirect_uri: params.redirectUri,
  });

  const res = await fetch(GHL_TOKEN_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body: form.toString(),
    signal: AbortSignal.timeout(15_000),
  });

  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok || typeof data.access_token !== "string") {
    const msg =
      (typeof data.error_description === "string" && data.error_description) ||
      (typeof data.message === "string" && data.message) ||
      `GHL OAuth token exchange failed (${res.status})`;
    throw makeGhlError(msg, res.status >= 400 ? res.status : 502);
  }
  return data as unknown as GhlOAuthTokenResult;
}

export async function refreshGhlOAuthToken(params: {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
}): Promise<GhlOAuthTokenResult> {
  const form = new URLSearchParams({
    client_id: params.clientId.trim(),
    client_secret: params.clientSecret.trim(),
    grant_type: "refresh_token",
    refresh_token: params.refreshToken,
    user_type: "Location",
  });

  const res = await fetch(GHL_TOKEN_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body: form.toString(),
    signal: AbortSignal.timeout(15_000),
  });

  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok || typeof data.access_token !== "string") {
    const msg =
      (typeof data.error_description === "string" && data.error_description) ||
      (typeof data.message === "string" && data.message) ||
      `GHL OAuth token refresh failed (${res.status})`;
    throw makeGhlError(msg, res.status >= 400 ? res.status : 502);
  }
  return data as unknown as GhlOAuthTokenResult;
}
