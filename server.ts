import "dotenv/config";
import express, { NextFunction, Request, Response } from "express";
import helmet from "helmet";
import cors from "cors";
import rateLimit from "express-rate-limit";
import Database from "better-sqlite3";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import OpenAI from "openai";
import Anthropic from "@anthropic-ai/sdk";
import { GoogleGenAI } from "@google/genai";
import Stripe from "stripe";
import { z } from "zod";
import { createServer as createViteServer } from "vite";
import {
  buildDocumentPromptText,
  buildGeminiInlineParts,
  buildPluginSystemInstruction,
  getPluginCatalogPayload,
  resolvePipelineStages,
  selectPluginsForRequest,
} from "./server/pipelines.ts";
import type { StoredDocumentRow } from "./server/pipelines.ts";
import { isValidPluginId, PLUGIN_IDS } from "./src/shared/plugins.ts";
import type {
  PipelineId,
  PipelineSSEEvent,
  PluginId,
  StageProgressState,
} from "./src/shared/plugins.ts";

const isProduction = process.env.NODE_ENV === "production";
const port = Number(process.env.PORT || 3000);
const runtimeJwtFallback = crypto.randomBytes(32).toString("hex");
const jwtSecret = process.env.JWT_SECRET?.trim() || runtimeJwtFallback;

const dbPath = path.resolve(process.env.DATABASE_PATH || "./data/artex.sqlite");
fs.mkdirSync(path.dirname(dbPath), { recursive: true });
const db = new Database(dbPath);
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");
db.pragma("busy_timeout = 5000");

db.exec(`
CREATE TABLE IF NOT EXISTS organizations (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  plan TEXT NOT NULL DEFAULT 'free',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'owner',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS conversations (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  title TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  role TEXT NOT NULL,
  content TEXT NOT NULL,
  provider TEXT,
  model TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS agents (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  name TEXT NOT NULL,
  role TEXT NOT NULL,
  provider TEXT NOT NULL,
  model TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  agent_id TEXT REFERENCES agents(id),
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued',
  result TEXT,
  error TEXT,
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS task_events (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  event TEXT NOT NULL,
  detail TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS memories (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  user_id TEXT REFERENCES users(id),
  scope TEXT NOT NULL DEFAULT 'private',
  content TEXT NOT NULL,
  metadata TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);
CREATE VIRTUAL TABLE IF NOT EXISTS memory_search USING fts5(
  memory_id UNINDEXED,
  organization_id UNINDEXED,
  content
);
CREATE TABLE IF NOT EXISTS workflows (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  name TEXT NOT NULL,
  definition TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS workflow_runs (
  id TEXT PRIMARY KEY,
  workflow_id TEXT NOT NULL REFERENCES workflows(id),
  organization_id TEXT NOT NULL,
  status TEXT NOT NULL,
  result TEXT,
  error TEXT,
  started_at TEXT NOT NULL,
  finished_at TEXT
);
CREATE TABLE IF NOT EXISTS api_keys (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  name TEXT NOT NULL,
  key_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  revoked_at TEXT
);
CREATE TABLE IF NOT EXISTS audit_events (
  id TEXT PRIMARY KEY,
  organization_id TEXT,
  user_id TEXT,
  action TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS usage (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  provider TEXT NOT NULL,
  model TEXT NOT NULL,
  input_chars INTEGER NOT NULL,
  output_chars INTEGER NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS documents (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  conversation_id TEXT REFERENCES conversations(id) ON DELETE SET NULL,
  filename TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  text_content TEXT,
  base64_data TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS pipeline_runs (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  conversation_id TEXT REFERENCES conversations(id) ON DELETE SET NULL,
  agent_id TEXT REFERENCES agents(id) ON DELETE SET NULL,
  pipeline_id TEXT NOT NULL,
  plugin_ids_json TEXT NOT NULL,
  prompt TEXT NOT NULL,
  status TEXT NOT NULL,
  stages_json TEXT NOT NULL,
  final_output TEXT,
  error TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_tasks_org ON tasks(organization_id, status);
CREATE INDEX IF NOT EXISTS idx_messages_conversation ON messages(conversation_id, created_at);
CREATE INDEX IF NOT EXISTS idx_memories_org ON memories(organization_id, created_at);
CREATE INDEX IF NOT EXISTS idx_documents_org ON documents(organization_id, created_at);
CREATE INDEX IF NOT EXISTS idx_pipeline_runs_org ON pipeline_runs(organization_id, created_at);
`);

const agentCols = db.prepare("PRAGMA table_info(agents)").all() as Array<{ name: string }>;
if (!agentCols.some((c) => c.name === "plugin_ids")) {
  db.exec("ALTER TABLE agents ADD COLUMN plugin_ids TEXT NOT NULL DEFAULT '[]'");
}

interface AuthenticatedUser {
  id: string;
  organization_id: string;
  email: string;
  role: string;
}

interface AuthedRequest extends Request {
  user?: AuthenticatedUser;
}

const now = (): string => new Date().toISOString();
const uid = (): string => crypto.randomUUID();
const sha256 = (value: string): string =>
  crypto.createHash("sha256").update(value).digest("hex");

const audit = (
  org: string | null,
  user: string | null,
  action: string,
  details: Record<string, unknown> = {}
) => {
  db.prepare("INSERT INTO audit_events VALUES (?, ?, ?, ?, ?, ?)").run(
    uid(),
    org,
    user,
    action,
    JSON.stringify(details),
    now()
  );
};

const app = express();
app.set("trust proxy", 1);

app.use(helmet({ contentSecurityPolicy: false, frameguard: false }));

const allowedOrigins = new Set<string>(
  [
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    process.env.APP_URL,
    ...(process.env.CORS_ORIGINS || "").split(","),
  ]
    .map((origin) => (origin || "").trim())
    .filter((origin) => origin && origin !== "MY_APP_URL")
);

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.has(origin)) {
        callback(null, true);
        return;
      }
      callback(null, false);
    },
    credentials: true,
  })
);

let stripe: Stripe | null = null;
if (process.env.STRIPE_SECRET_KEY) {
  stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
}

// Stripe webhook must use raw body before express.json()
app.post(
  "/api/v1/billing/webhook",
  express.raw({ type: "application/json" }),
  (req: Request, res: Response) => {
    if (!stripe || !process.env.STRIPE_WEBHOOK_SECRET) {
      res.status(503).end();
      return;
    }
    const sig = req.headers["stripe-signature"];
    if (!sig || typeof sig !== "string") {
      res.status(400).json({ error: "Missing stripe signature" });
      return;
    }
    const event = stripe.webhooks.constructEvent(
      req.body,
      sig,
      process.env.STRIPE_WEBHOOK_SECRET
    );
    if (event.type === "checkout.session.completed") {
      const session = event.data.object as Stripe.Checkout.Session;
      if (session.metadata?.organizationId) {
        db.prepare("UPDATE organizations SET plan = 'paid' WHERE id = ?").run(
          session.metadata.organizationId
        );
        audit(
          session.metadata.organizationId,
          null,
          "billing.subscription_activated"
        );
      }
    }
    if (event.type === "customer.subscription.deleted") {
      const subscription = event.data.object as Stripe.Subscription;
      const orgIdFromMetadata = subscription.metadata?.organizationId;
      if (orgIdFromMetadata) {
        db.prepare("UPDATE organizations SET plan = 'free' WHERE id = ?").run(
          orgIdFromMetadata
        );
      }
    }
    res.json({ received: true });
  }
);

app.use(express.json({ limit: "15mb" }));
app.use(
  "/api",
  rateLimit({
    windowMs: 60_000,
    limit: 300,
    skip: (req) => req.path === "/v1/health",
    standardHeaders: true,
    legacyHeaders: false,
  })
);

const asyncRoute =
  (fn: (req: AuthedRequest, res: Response, next: NextFunction) => Promise<void> | void) =>
  (req: AuthedRequest, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };

const auth = (req: AuthedRequest, res: Response, next: NextFunction) => {
  try {
    const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
    if (!token) {
      res.status(401).json({ error: "Authentication required" });
      return;
    }
    const claims = jwt.verify(token, jwtSecret) as { sub: string };
    const user = db
      .prepare("SELECT id, organization_id, email, role FROM users WHERE id = ?")
      .get(claims.sub) as AuthenticatedUser | undefined;
    if (!user) {
      res.status(401).json({ error: "Account unavailable" });
      return;
    }
    req.user = user;
    next();
  } catch {
    res.status(401).json({ error: "Invalid or expired session" });
  }
};

const owner = (req: AuthedRequest, res: Response, next: NextFunction) => {
  if (!req.user || !["owner", "admin"].includes(req.user.role)) {
    res.status(403).json({ error: "Administrator permission required" });
    return;
  }
  next();
};

const orgId = (req: AuthedRequest): string => req.user!.organization_id;

function isConfiguredSecret(val?: string): boolean {
  return Boolean(val && val.trim() && !val.trim().startsWith("MY_"));
}

function providerReady(provider: string): boolean {
  switch (provider) {
    case "gemini":
      return isConfiguredSecret(process.env.GEMINI_API_KEY);
    case "openai":
      return isConfiguredSecret(process.env.OPENAI_API_KEY);
    case "anthropic":
      return isConfiguredSecret(process.env.ANTHROPIC_API_KEY);
    case "ollama":
      return isConfiguredSecret(process.env.OLLAMA_URL);
    default:
      return false;
  }
}

type ProviderId = "gemini" | "openai" | "anthropic" | "ollama";

let geminiAiClient: GoogleGenAI | null = null;
let ttsAiClient: GoogleGenAI | null = null;

function getGeminiClient(): GoogleGenAI {
  if (!isConfiguredSecret(process.env.GEMINI_API_KEY)) {
    throw new Error("Provider gemini is not configured on the server");
  }
  if (!geminiAiClient) {
    geminiAiClient = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      apiVersion: "v1beta",
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }
  return geminiAiClient;
}

function getTtsGeminiClient(): GoogleGenAI {
  if (!isConfiguredSecret(process.env.GEMINI_API_KEY)) {
    throw new Error("Provider gemini is not configured on the server");
  }
  if (!ttsAiClient) {
    ttsAiClient = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      apiVersion: "v1beta",
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }
  return ttsAiClient;
}

interface ChatHistoryEntry {
  role: string;
  content: string;
}

interface ParsedUpstreamError {
  statusCode: number;
  statusText: string;
  cleanMessage: string;
}

function parseUpstreamApiError(err: unknown): ParsedUpstreamError {
  const rawMessage = (err as Error)?.message || String(err || "Unknown error");
  let statusCode = Number((err as { status?: number; code?: number })?.status || (err as { code?: number })?.code || 0);
  let statusText = String((err as { statusText?: string })?.statusText || "");
  let cleanMessage = rawMessage;

  const trimmed = rawMessage.trim();
  if (trimmed.startsWith("{")) {
    try {
      const parsed = JSON.parse(trimmed) as {
        error?: { code?: number; message?: string; status?: string };
        message?: string;
        status?: string;
        code?: number;
      };
      const inner = parsed.error || parsed;
      if (typeof inner.code === "number" && inner.code >= 400) {
        statusCode = inner.code;
      }
      if (typeof inner.status === "string" && inner.status) {
        statusText = inner.status;
      }
      if (typeof inner.message === "string" && inner.message.trim()) {
        cleanMessage = inner.message.trim();
      }
    } catch {
      // Keep original string if not valid JSON
    }
  }

  if (!statusCode) {
    if (/high demand|UNAVAILABLE|503/i.test(rawMessage)) statusCode = 503;
    else if (/RESOURCE_EXHAUSTED|429/i.test(rawMessage)) statusCode = 429;
    else if (/PERMISSION_DENIED|403/i.test(rawMessage)) statusCode = 403;
    else if (/NOT_FOUND|404/i.test(rawMessage)) statusCode = 404;
    else if (/INVALID_ARGUMENT|400/i.test(rawMessage)) statusCode = 400;
  }

  return {
    statusCode: statusCode >= 400 && statusCode < 600 ? statusCode : 500,
    statusText,
    cleanMessage,
  };
}

function isTransientUpstreamError(err: unknown): boolean {
  const { statusCode, statusText, cleanMessage } = parseUpstreamApiError(err);
  if ([429, 500, 502, 503, 504].includes(statusCode)) return true;
  if (/UNAVAILABLE|RESOURCE_EXHAUSTED|INTERNAL|ABORTED/i.test(statusText)) return true;
  return /high demand|temporarily unavailable|try again later|ECONNRESET|ETIMEDOUT|fetch failed|overloaded/i.test(
    cleanMessage
  );
}

function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function withGeminiRetry<T>(
  candidateModels: string[],
  fn: (modelName: string) => Promise<T>,
  canRetry: () => boolean = () => true
): Promise<T> {
  const uniqueModels = Array.from(new Set(candidateModels.filter(Boolean)));
  const delays = [500, 1200];
  let lastError: unknown;

  for (let mIdx = 0; mIdx < uniqueModels.length; mIdx++) {
    const modelName = uniqueModels[mIdx];
    const maxAttempts = mIdx === 0 ? 3 : 2;

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      try {
        return await fn(modelName);
      } catch (err) {
        lastError = err;
        if (!isTransientUpstreamError(err) || !canRetry()) {
          const parsed = parseUpstreamApiError(err);
          const cleanErr = new Error(parsed.cleanMessage) as Error & { statusCode?: number };
          cleanErr.statusCode = parsed.statusCode;
          throw cleanErr;
        }
        if (attempt < maxAttempts - 1) {
          const jitter = Math.floor(Math.random() * 250);
          await sleepMs((delays[attempt] || 1500) + jitter);
        }
      }
    }
  }

  const parsed = parseUpstreamApiError(lastError);
  const finalErr = new Error(parsed.cleanMessage) as Error & { statusCode?: number };
  finalErr.statusCode = parsed.statusCode;
  throw finalErr;
}

async function generate({
  provider,
  model,
  prompt,
  history = [],
  systemInstruction,
}: {
  provider: ProviderId;
  model?: string;
  prompt: string;
  history?: ChatHistoryEntry[];
  systemInstruction?: string;
}): Promise<string> {
  if (!providerReady(provider)) {
    throw new Error(`Provider ${provider} is not configured on the server`);
  }

  let output = "";

  if (provider === "gemini") {
    const ai = getGeminiClient();
    const contents = [
      ...history.map((m) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.content }],
      })),
      { role: "user", parts: [{ text: prompt }] },
    ];
    const resolvedModel = model?.trim() || "gemini-4-hydrogen";
    const candidates =
      resolvedModel === "gemini-4-hydrogen"
        ? ["gemini-4-hydrogen", "gemini-3.1-flash-lite"]
        : [resolvedModel];

    const result = await withGeminiRetry(candidates, (candidateModel) =>
      ai.models.generateContent({
        model: candidateModel,
        contents,
        ...(systemInstruction ? { config: { systemInstruction } } : {}),
      })
    );
    output = result.text || "";
  } else if (provider === "openai") {
    const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
    const messages: Array<{ role: "system" | "user" | "assistant"; content: string }> = [
      ...(systemInstruction ? [{ role: "system" as const, content: systemInstruction }] : []),
      ...history.map((m) => ({
        role: (m.role === "assistant" ? "assistant" : "user") as "assistant" | "user",
        content: m.content,
      })),
      { role: "user", content: prompt },
    ];
    const result = await client.chat.completions.create({
      model: model?.trim() || "gpt-4o-mini",
      messages,
    });
    output = result.choices[0]?.message?.content || "";
  } else if (provider === "anthropic") {
    const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
    const messages = [
      ...history
        .filter((m) => m.role !== "system")
        .map((m) => ({
          role: (m.role === "assistant" ? "assistant" : "user") as "assistant" | "user",
          content: m.content,
        })),
      { role: "user" as const, content: prompt },
    ];
    const result = await client.messages.create({
      model: model?.trim() || "claude-3-5-haiku-latest",
      max_tokens: 2048,
      ...(systemInstruction ? { system: systemInstruction } : {}),
      messages,
    });
    output = result.content
      .filter((c) => c.type === "text")
      .map((c) => (c as { type: "text"; text: string }).text)
      .join("\n");
  } else if (provider === "ollama") {
    const rawUrl = (process.env.OLLAMA_URL || "").trim().replace(/\/$/, "");
    const parsed = new URL(rawUrl);
    if (!["http:", "https:"].includes(parsed.protocol)) {
      throw new Error("Invalid OLLAMA_URL protocol");
    }
    const response = await fetch(`${parsed.toString().replace(/\/$/, "")}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(120_000),
      body: JSON.stringify({
        model: model?.trim() || "qwen2.5:0.5b",
        messages: [
          ...(systemInstruction ? [{ role: "system", content: systemInstruction }] : []),
          ...history.map((m) => ({ role: m.role, content: m.content })),
          { role: "user", content: prompt },
        ],
        stream: false,
      }),
    });
    if (!response.ok) {
      throw new Error(`Ollama returned HTTP ${response.status}`);
    }
    const result = (await response.json()) as { message?: { content?: string } };
    output = result.message?.content || "";
  }

  if (!output.trim()) {
    throw new Error(`${provider} returned an empty response`);
  }
  return output;
}

async function generateStream({
  provider,
  model,
  prompt,
  history = [],
  systemInstruction,
  inlineParts = [],
  onChunk,
}: {
  provider: ProviderId;
  model?: string;
  prompt: string;
  history?: ChatHistoryEntry[];
  systemInstruction?: string;
  inlineParts?: Array<{ inlineData: { mimeType: string; data: string } }>;
  onChunk: (delta: string) => void;
}): Promise<string> {
  if (!providerReady(provider)) {
    throw new Error(`Provider ${provider} is not configured on the server`);
  }

  let output = "";

  if (provider === "gemini") {
    const ai = getGeminiClient();
    const userParts: Array<
      { text: string } | { inlineData: { mimeType: string; data: string } }
    > = [{ text: prompt }, ...inlineParts];

    const contents = [
      ...history.map((m) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.content }],
      })),
      { role: "user", parts: userParts },
    ];
    const resolvedModel = model?.trim() || "gemini-4-hydrogen";
    const candidates =
      resolvedModel === "gemini-4-hydrogen"
        ? ["gemini-4-hydrogen", "gemini-3.1-flash-lite"]
        : [resolvedModel];

    await withGeminiRetry(
      candidates,
      async (candidateModel) => {
        const stream = await ai.models.generateContentStream({
          model: candidateModel,
          contents,
          ...(systemInstruction ? { config: { systemInstruction } } : {}),
        });
        for await (const chunk of stream) {
          const piece = chunk.text || "";
          if (piece) {
            output += piece;
            onChunk(piece);
          }
        }
      },
      () => output.length === 0
    );
  } else if (provider === "openai") {
    const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
    const messages: Array<{ role: "system" | "user" | "assistant"; content: string }> = [
      ...(systemInstruction ? [{ role: "system" as const, content: systemInstruction }] : []),
      ...history.map((m) => ({
        role: (m.role === "assistant" ? "assistant" : "user") as "assistant" | "user",
        content: m.content,
      })),
      { role: "user", content: prompt },
    ];
    const stream = await client.chat.completions.create({
      model: model?.trim() || "gpt-4o-mini",
      messages,
      stream: true,
    });
    for await (const chunk of stream) {
      const piece = chunk.choices[0]?.delta?.content || "";
      if (piece) {
        output += piece;
        onChunk(piece);
      }
    }
  } else {
    output = await generate({ provider, model, prompt, history, systemInstruction });
    onChunk(output);
  }

  if (!output.trim()) {
    throw new Error(`${provider} returned an empty response`);
  }
  return output;
}

const DEFAULT_MODELS: Record<ProviderId, string> = {
  gemini: "gemini-4-hydrogen",
  openai: "gpt-4o-mini",
  anthropic: "claude-3-5-haiku-latest",
  ollama: "qwen2.5:0.5b",
};

const chatSchema = z.object({
  prompt: z.string().min(1).max(30_000),
  provider: z.enum(["gemini", "openai", "anthropic", "ollama"]).default("gemini"),
  model: z.string().max(120).optional(),
  conversationId: z.string().uuid().optional(),
});

app.get("/api/v1/health", (_req, res) => {
  const integrity = db.prepare("PRAGMA integrity_check").get() as {
    integrity_check: string;
  };
  res.json({
    status: "ok",
    service: "ARTEX AI",
    version: "2.0.0",
    time: now(),
    database: integrity.integrity_check,
  });
});

app.post(
  "/api/v1/auth/register",
  asyncRoute(async (req, res) => {
    const schema = z.object({
      organization: z.string().min(2).max(100),
      email: z.string().email().max(254),
      password: z.string().min(12).max(128),
      plan: z
        .enum([
          "free",
          "core-essential",
          "core-integrations",
          "core-enterprise",
          "api-only",
          "white-label",
        ])
        .default("free"),
    });
    const data = schema.parse(req.body);
    const userId = uid();
    const organizationId = uid();
    const normalizedEmail = data.email.trim().toLowerCase();
    const passwordHash = await bcrypt.hash(data.password, 12);

    const create = db.transaction(() => {
      db.prepare("INSERT INTO organizations VALUES (?, ?, ?, ?)").run(
        organizationId,
        data.organization.trim(),
        data.plan,
        now()
      );
      db.prepare("INSERT INTO users VALUES (?, ?, ?, ?, 'owner', ?)").run(
        userId,
        organizationId,
        normalizedEmail,
        passwordHash,
        now()
      );
    });

    try {
      create();
    } catch (e) {
      if (String((e as Error).message).includes("UNIQUE")) {
        res.status(409).json({ error: "Email already registered" });
        return;
      }
      throw e;
    }

    audit(organizationId, userId, "account.registered");
    const token = jwt.sign({ sub: userId }, jwtSecret, {
      expiresIn: "7d",
      issuer: "artex-ai",
    });
    res.status(201).json({
      token,
      user: { id: userId, email: normalizedEmail, role: "owner" },
      organization: { id: organizationId, name: data.organization.trim() },
    });
  })
);

app.post(
  "/api/v1/auth/login",
  asyncRoute(async (req, res) => {
    const data = z
      .object({
        email: z.string().email(),
        password: z.string().min(1),
      })
      .parse(req.body);
    const user = db
      .prepare("SELECT * FROM users WHERE email = ?")
      .get(data.email.trim().toLowerCase()) as
      | (AuthenticatedUser & { password_hash: string })
      | undefined;

    if (!user || !(await bcrypt.compare(data.password, user.password_hash))) {
      res.status(401).json({ error: "Invalid email or password" });
      return;
    }

    const token = jwt.sign({ sub: user.id }, jwtSecret, {
      expiresIn: "7d",
      issuer: "artex-ai",
    });
    audit(user.organization_id, user.id, "account.login");
    res.json({
      token,
      user: { id: user.id, email: user.email, role: user.role },
    });
  })
);

app.get("/api/v1/auth/me", auth, (req: AuthedRequest, res) => {
  res.json({ user: req.user });
});

app.get("/api/v1/models", auth, (_req, res) => {
  res.json({
    providers: (["gemini", "openai", "anthropic", "ollama"] as const).map((provider) => ({
      provider,
      configured: providerReady(provider),
      defaultModel: DEFAULT_MODELS[provider],
    })),
  });
});

app.post(
  "/api/v1/chat",
  auth,
  asyncRoute(async (req, res) => {
    const data = chatSchema.parse(req.body);
    let conversation: { id: string } | undefined;

    if (data.conversationId) {
      conversation = db
        .prepare(
          "SELECT id FROM conversations WHERE id = ? AND organization_id = ? AND user_id = ?"
        )
        .get(data.conversationId, orgId(req), req.user!.id) as { id: string } | undefined;
      if (!conversation) {
        res.status(404).json({ error: "Conversation not found" });
        return;
      }
    } else {
      const conversationId = uid();
      db.prepare("INSERT INTO conversations VALUES (?, ?, ?, ?, ?)").run(
        conversationId,
        orgId(req),
        req.user!.id,
        data.prompt.slice(0, 80),
        now()
      );
      conversation = { id: conversationId };
    }

    const history = (
      db
        .prepare(
          "SELECT role, content FROM messages WHERE conversation_id = ? ORDER BY created_at DESC LIMIT 30"
        )
        .all(conversation.id) as ChatHistoryEntry[]
    ).reverse();

    const provider = data.provider;
    const model = data.model?.trim() || DEFAULT_MODELS[provider];
    const answer = await generate({
      provider,
      model,
      prompt: data.prompt,
      history,
    });

    const insert = db.prepare("INSERT INTO messages VALUES (?, ?, ?, ?, ?, ?, ?)");
    const save = db.transaction(() => {
      insert.run(uid(), conversation!.id, "user", data.prompt, provider, model, now());
      insert.run(uid(), conversation!.id, "assistant", answer, provider, model, now());
      db.prepare("INSERT INTO usage VALUES (?, ?, ?, ?, ?, ?, ?, ?)").run(
        uid(),
        orgId(req),
        req.user!.id,
        provider,
        model,
        data.prompt.length,
        answer.length,
        now()
      );
    });
    save();

    audit(orgId(req), req.user!.id, "chat.completed", {
      provider,
      model,
      conversationId: conversation.id,
    });
    res.json({ conversationId: conversation.id, provider, model, answer });
  })
);

app.get("/api/v1/conversations", auth, (req: AuthedRequest, res) => {
  const rows = db
    .prepare(
      "SELECT id, title, created_at FROM conversations WHERE organization_id = ? AND user_id = ? ORDER BY created_at DESC LIMIT 100"
    )
    .all(orgId(req), req.user!.id);
  res.json(rows);
});

app.get("/api/v1/conversations/:id", auth, (req: AuthedRequest, res) => {
  const conversation = db
    .prepare(
      "SELECT * FROM conversations WHERE id = ? AND organization_id = ? AND user_id = ?"
    )
    .get(req.params.id, orgId(req), req.user!.id) as Record<string, unknown> | undefined;
  if (!conversation) {
    res.status(404).json({ error: "Conversation not found" });
    return;
  }
  const messages = db
    .prepare(
      "SELECT role, content, provider, model, created_at FROM messages WHERE conversation_id = ? ORDER BY created_at"
    )
    .all(String(conversation.id));
  res.json({ ...conversation, messages });
});

function parsePluginIdsColumn(raw?: string | null): PluginId[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is PluginId => typeof item === "string" && isValidPluginId(item));
  } catch {
    return [];
  }
}

function serializeAgentRow(row: Record<string, unknown>) {
  return {
    ...row,
    plugin_ids: parsePluginIdsColumn(row.plugin_ids as string | undefined),
  };
}

app.get("/api/v1/agents", auth, (req: AuthedRequest, res) => {
  const rows = db
    .prepare("SELECT * FROM agents WHERE organization_id = ? ORDER BY created_at DESC")
    .all(orgId(req)) as Array<Record<string, unknown>>;
  res.json(rows.map(serializeAgentRow));
});

app.post("/api/v1/agents", auth, owner, (req: AuthedRequest, res) => {
  const data = z
    .object({
      name: z.string().min(2).max(80),
      role: z.string().min(5).max(2000),
      provider: z.enum(["gemini", "openai", "anthropic", "ollama"]),
      model: z.string().min(1).max(120),
      pluginIds: z.array(z.enum(PLUGIN_IDS)).max(10).optional().default([]),
    })
    .parse(req.body);
  const agentId = uid();
  db.prepare(
    "INSERT INTO agents (id, organization_id, name, role, provider, model, enabled, created_at, plugin_ids) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)"
  ).run(
    agentId,
    orgId(req),
    data.name.trim(),
    data.role.trim(),
    data.provider,
    data.model.trim(),
    now(),
    JSON.stringify(Array.from(new Set(data.pluginIds)))
  );
  audit(orgId(req), req.user!.id, "agent.created", {
    agentId,
    pluginIds: data.pluginIds,
  });
  const created = db.prepare("SELECT * FROM agents WHERE id = ?").get(agentId) as Record<
    string,
    unknown
  >;
  res.status(201).json(serializeAgentRow(created));
});

app.patch("/api/v1/agents/:id", auth, owner, (req: AuthedRequest, res) => {
  const data = z
    .object({
      enabled: z.boolean().optional(),
      name: z.string().min(2).max(80).optional(),
      role: z.string().min(5).max(2000).optional(),
      pluginIds: z.array(z.enum(PLUGIN_IDS)).max(10).optional(),
    })
    .parse(req.body);
  const agent = db
    .prepare("SELECT * FROM agents WHERE id = ? AND organization_id = ?")
    .get(req.params.id, orgId(req)) as
    | { id: string; enabled: number; name: string; role: string; plugin_ids: string }
    | undefined;
  if (!agent) {
    res.status(404).json({ error: "Agent not found" });
    return;
  }
  const nextPluginIds =
    data.pluginIds !== undefined
      ? JSON.stringify(Array.from(new Set(data.pluginIds)))
      : agent.plugin_ids || "[]";

  db.prepare(
    "UPDATE agents SET enabled = ?, name = ?, role = ?, plugin_ids = ? WHERE id = ? AND organization_id = ?"
  ).run(
    data.enabled === undefined ? agent.enabled : Number(data.enabled),
    data.name?.trim() || agent.name,
    data.role?.trim() || agent.role,
    nextPluginIds,
    agent.id,
    orgId(req)
  );
  const updated = db.prepare("SELECT * FROM agents WHERE id = ?").get(agent.id) as Record<
    string,
    unknown
  >;
  res.json(serializeAgentRow(updated));
});

app.post("/api/v1/tasks", auth, (req: AuthedRequest, res) => {
  const data = z
    .object({
      title: z.string().min(2).max(160),
      description: z.string().min(3).max(12_000),
      agentId: z.string().uuid().optional(),
    })
    .parse(req.body);
  if (
    data.agentId &&
    !db
      .prepare("SELECT id FROM agents WHERE id = ? AND organization_id = ? AND enabled = 1")
      .get(data.agentId, orgId(req))
  ) {
    res.status(400).json({ error: "Agent unavailable" });
    return;
  }
  const taskId = uid();
  db.prepare(
    "INSERT INTO tasks VALUES (?, ?, ?, ?, ?, 'queued', NULL, NULL, ?, ?, ?)"
  ).run(
    taskId,
    orgId(req),
    data.agentId || null,
    data.title.trim(),
    data.description.trim(),
    req.user!.id,
    now(),
    now()
  );
  db.prepare("INSERT INTO task_events VALUES (?, ?, 'created', ?, ?)").run(
    uid(),
    taskId,
    JSON.stringify({ status: "queued" }),
    now()
  );
  audit(orgId(req), req.user!.id, "task.created", { taskId });
  res.status(201).json(db.prepare("SELECT * FROM tasks WHERE id = ?").get(taskId));
});

app.get("/api/v1/tasks", auth, (req: AuthedRequest, res) => {
  res.json(
    db
      .prepare(
        "SELECT * FROM tasks WHERE organization_id = ? ORDER BY created_at DESC LIMIT 200"
      )
      .all(orgId(req))
  );
});

app.get("/api/v1/tasks/:id", auth, (req: AuthedRequest, res) => {
  const task = db
    .prepare("SELECT * FROM tasks WHERE id = ? AND organization_id = ?")
    .get(req.params.id, orgId(req)) as Record<string, unknown> | undefined;
  if (!task) {
    res.status(404).json({ error: "Task not found" });
    return;
  }
  const events = db
    .prepare("SELECT event, detail, created_at FROM task_events WHERE task_id = ? ORDER BY created_at")
    .all(String(task.id));
  res.json({ ...task, events });
});

async function runTask(taskId: string, organizationId: string, userId: string) {
  const task = db
    .prepare("SELECT * FROM tasks WHERE id = ? AND organization_id = ?")
    .get(taskId, organizationId) as
    | { id: string; status: string; agent_id: string | null; title: string; description: string }
    | undefined;
  if (!task || task.status !== "queued") {
    throw new Error("Task is not queued");
  }
  if (!task.agent_id) {
    throw new Error("Task needs an assigned agent");
  }
  const agent = db
    .prepare("SELECT * FROM agents WHERE id = ? AND organization_id = ? AND enabled = 1")
    .get(task.agent_id, organizationId) as
    | {
        id: string;
        name: string;
        role: string;
        provider: ProviderId;
        model: string;
        plugin_ids?: string;
      }
    | undefined;
  if (!agent) {
    throw new Error("Assigned agent is unavailable");
  }
  db.prepare("UPDATE tasks SET status = 'running', updated_at = ? WHERE id = ?").run(
    now(),
    taskId
  );
  db.prepare("INSERT INTO task_events VALUES (?, ?, 'started', ?, ?)").run(
    uid(),
    taskId,
    JSON.stringify({ agent: agent.name }),
    now()
  );
  try {
    const promptText = `Complete this task. State assumptions, distinguish verified facts from uncertainty, and return actionable results.\n\nTask: ${task.title}\n${task.description}`;
    const connectedPlugins = parsePluginIdsColumn(agent.plugin_ids);
    const systemInstruction =
      connectedPlugins.length > 0
        ? buildPluginSystemInstruction(connectedPlugins, {
            agentName: agent.name,
            agentRole: agent.role,
          })
        : `You are ${agent.name}. Role: ${agent.role}`;

    const result = await generate({
      provider: agent.provider,
      model: agent.model,
      systemInstruction,
      prompt: promptText,
    });
    db.prepare(
      "UPDATE tasks SET status = 'completed', result = ?, updated_at = ? WHERE id = ?"
    ).run(result, now(), taskId);
    db.prepare("INSERT INTO task_events VALUES (?, ?, 'completed', ?, ?)").run(
      uid(),
      taskId,
      JSON.stringify({ outputCharacters: result.length }),
      now()
    );
    db.prepare("INSERT INTO usage VALUES (?, ?, ?, ?, ?, ?, ?, ?)").run(
      uid(),
      organizationId,
      userId,
      agent.provider,
      agent.model,
      promptText.length,
      result.length,
      now()
    );
    audit(organizationId, userId, "task.completed", { taskId, agentId: agent.id });
  } catch (error) {
    const msg = (error as Error).message || String(error);
    db.prepare(
      "UPDATE tasks SET status = 'failed', error = ?, updated_at = ? WHERE id = ?"
    ).run(msg, now(), taskId);
    db.prepare("INSERT INTO task_events VALUES (?, ?, 'failed', ?, ?)").run(
      uid(),
      taskId,
      JSON.stringify({ error: msg }),
      now()
    );
    throw error;
  }
}

app.post(
  "/api/v1/tasks/:id/run",
  auth,
  asyncRoute(async (req, res) => {
    const task = db
      .prepare("SELECT * FROM tasks WHERE id = ? AND organization_id = ?")
      .get(req.params.id, orgId(req)) as { id: string } | undefined;
    if (!task) {
      res.status(404).json({ error: "Task not found" });
      return;
    }
    await runTask(task.id, orgId(req), req.user!.id);
    res.json(db.prepare("SELECT * FROM tasks WHERE id = ?").get(task.id));
  })
);

app.post(
  "/api/v1/council/run",
  auth,
  asyncRoute(async (req, res) => {
    const data = z
      .object({
        prompt: z.string().min(1).max(12_000),
        agentIds: z.array(z.string().uuid()).min(2).max(14),
      })
      .parse(req.body);
    const agents = data.agentIds.map(
      (agentId) =>
        db
          .prepare("SELECT * FROM agents WHERE id = ? AND organization_id = ? AND enabled = 1")
          .get(agentId, orgId(req)) as
          | { id: string; name: string; role: string; provider: ProviderId; model: string }
          | undefined
    );
    if (agents.some((a) => !a)) {
      res.status(400).json({ error: "One or more selected agents are unavailable" });
      return;
    }

    const validAgents = agents as Array<{
      id: string;
      name: string;
      role: string;
      provider: ProviderId;
      model: string;
      plugin_ids?: string;
    }>;
    const results: Array<{ agentId: string; agent: string; answer: string }> = [];

    for (const agent of validAgents) {
      const connectedPlugins = parsePluginIdsColumn(agent.plugin_ids);
      const sysInstruction =
        connectedPlugins.length > 0
          ? buildPluginSystemInstruction(connectedPlugins, {
              agentName: agent.name,
              agentRole: agent.role,
            })
          : `You are ${agent.name}. Role: ${agent.role}`;

      const answer = await generate({
        provider: agent.provider,
        model: agent.model,
        systemInstruction: sysInstruction,
        prompt: `Analyze this request independently. Give your conclusion, evidence, risks and uncertainties.\n\n${data.prompt}`,
      });
      results.push({ agentId: agent.id, agent: agent.name, answer });
    }

    const synthesis = await generate({
      provider: validAgents[0].provider,
      model: validAgents[0].model,
      prompt: `Synthesize these independent agent responses. Identify agreement, disagreements, evidence gaps and a final recommendation.\n\n${JSON.stringify(results)}`,
    });

    audit(orgId(req), req.user!.id, "council.completed", {
      agents: validAgents.length,
    });
    res.json({ results, synthesis, execution: "sequential" });
  })
);

app.get("/api/v1/plugins", auth, (_req, res) => {
  res.json(getPluginCatalogPayload());
});

const ALLOWED_DOC_EXTENSIONS = new Set([
  ".txt",
  ".md",
  ".markdown",
  ".json",
  ".yaml",
  ".yml",
  ".csv",
  ".log",
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".py",
  ".go",
  ".rs",
  ".java",
  ".c",
  ".cpp",
  ".h",
  ".hpp",
  ".cs",
  ".rb",
  ".php",
  ".sql",
  ".sh",
  ".html",
  ".css",
  ".xml",
  ".pdf",
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
]);

app.post(
  "/api/v1/documents",
  auth,
  asyncRoute(async (req: AuthedRequest, res) => {
    const data = z
      .object({
        filename: z.string().min(1).max(180),
        mimeType: z.string().min(1).max(120).default("text/plain"),
        sizeBytes: z.number().int().min(1).max(5 * 1024 * 1024),
        textContent: z.string().max(1_500_000).optional(),
        base64Data: z.string().max(7_500_000).optional(),
        conversationId: z.string().uuid().optional(),
      })
      .parse(req.body);

    const safeName = path.basename(data.filename.trim()).replace(/[^\w.\- ()]/g, "_");
    const ext = path.extname(safeName).toLowerCase();
    if (!ext || !ALLOWED_DOC_EXTENSIONS.has(ext)) {
      res.status(400).json({
        error: `Unsupported file extension "${ext || "none"}". Allowed: code, markdown, text, json, yaml, csv, log, pdf, or images.`,
      });
      return;
    }

    if (data.conversationId) {
      const conv = db
        .prepare(
          "SELECT id FROM conversations WHERE id = ? AND organization_id = ? AND user_id = ?"
        )
        .get(data.conversationId, orgId(req), req.user!.id);
      if (!conv) {
        res.status(404).json({ error: "Conversation not found" });
        return;
      }
    }

    if (!data.textContent && !data.base64Data) {
      res.status(400).json({ error: "Document payload is empty" });
      return;
    }

    const docId = uid();
    const createdAt = now();
    db.prepare(
      `INSERT INTO documents (id, organization_id, user_id, conversation_id, filename, mime_type, size_bytes, text_content, base64_data, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      docId,
      orgId(req),
      req.user!.id,
      data.conversationId || null,
      safeName,
      data.mimeType.trim(),
      data.sizeBytes,
      data.textContent ?? null,
      data.base64Data ?? null,
      createdAt
    );

    audit(orgId(req), req.user!.id, "document.uploaded", {
      docId,
      filename: safeName,
      sizeBytes: data.sizeBytes,
    });

    res.status(201).json({
      id: docId,
      conversationId: data.conversationId || null,
      filename: safeName,
      mimeType: data.mimeType.trim(),
      sizeBytes: data.sizeBytes,
      hasText: Boolean(data.textContent),
      previewText: data.textContent ? data.textContent.slice(0, 220) : "",
      createdAt,
    });
  })
);

app.get("/api/v1/documents", auth, (req: AuthedRequest, res) => {
  const conversationId = typeof req.query.conversationId === "string" ? req.query.conversationId : "";
  const rows = (
    conversationId
      ? db
          .prepare(
            `SELECT id, conversation_id, filename, mime_type, size_bytes,
                    CASE WHEN text_content IS NOT NULL THEN 1 ELSE 0 END AS has_text,
                    SUBSTR(COALESCE(text_content, ''), 1, 220) AS preview_text,
                    created_at
             FROM documents
             WHERE organization_id = ? AND user_id = ? AND conversation_id = ?
             ORDER BY created_at DESC LIMIT 100`
          )
          .all(orgId(req), req.user!.id, conversationId)
      : db
          .prepare(
            `SELECT id, conversation_id, filename, mime_type, size_bytes,
                    CASE WHEN text_content IS NOT NULL THEN 1 ELSE 0 END AS has_text,
                    SUBSTR(COALESCE(text_content, ''), 1, 220) AS preview_text,
                    created_at
             FROM documents
             WHERE organization_id = ? AND user_id = ?
             ORDER BY created_at DESC LIMIT 100`
          )
          .all(orgId(req), req.user!.id)
  ) as Array<{
    id: string;
    conversation_id: string | null;
    filename: string;
    mime_type: string;
    size_bytes: number;
    has_text: number;
    preview_text: string;
    created_at: string;
  }>;

  res.json(
    rows.map((r) => ({
      id: r.id,
      conversationId: r.conversation_id,
      filename: r.filename,
      mimeType: r.mime_type,
      sizeBytes: r.size_bytes,
      hasText: Boolean(r.has_text),
      previewText: r.preview_text,
      createdAt: r.created_at,
    }))
  );
});

app.delete("/api/v1/documents/:id", auth, (req: AuthedRequest, res) => {
  const result = db
    .prepare("DELETE FROM documents WHERE id = ? AND organization_id = ? AND user_id = ?")
    .run(req.params.id, orgId(req), req.user!.id);
  if (!result.changes) {
    res.status(404).json({ error: "Document not found" });
    return;
  }
  res.status(204).end();
});

app.get("/api/v1/pipelines/runs", auth, (req: AuthedRequest, res) => {
  const conversationId = typeof req.query.conversationId === "string" ? req.query.conversationId : "";
  const rows = conversationId
    ? db
        .prepare(
          "SELECT * FROM pipeline_runs WHERE organization_id = ? AND user_id = ? AND conversation_id = ? ORDER BY created_at DESC LIMIT 25"
        )
        .all(orgId(req), req.user!.id, conversationId)
    : db
        .prepare(
          "SELECT * FROM pipeline_runs WHERE organization_id = ? AND user_id = ? ORDER BY created_at DESC LIMIT 25"
        )
        .all(orgId(req), req.user!.id);
  res.json(rows);
});

app.post(
  "/api/v1/pipelines/run-stream",
  auth,
  asyncRoute(async (req: AuthedRequest, res) => {
    const data = z
      .object({
        prompt: z.string().min(1).max(30_000),
        pipelineId: z
          .enum([
            "auto-adaptive",
            "surface-to-api-security",
            "whitebox-code-audit",
            "binary-patch-analysis",
            "browser-scope-automation",
            "full-spectrum-review",
          ])
          .default("auto-adaptive"),
        pluginIds: z.array(z.enum(PLUGIN_IDS)).max(10).optional().default([]),
        agentId: z.string().uuid().optional(),
        conversationId: z.string().uuid().optional(),
        documentIds: z.array(z.string().uuid()).max(6).optional().default([]),
        provider: z.enum(["gemini", "openai", "anthropic", "ollama"]).default("gemini"),
        model: z.string().max(120).optional(),
        locale: z.enum(["en", "he"]).default("en"),
      })
      .parse(req.body);

    const org = orgId(req);
    const userId = req.user!.id;

    let conversationId = data.conversationId;
    if (conversationId) {
      const existing = db
        .prepare(
          "SELECT id FROM conversations WHERE id = ? AND organization_id = ? AND user_id = ?"
        )
        .get(conversationId, org, userId) as { id: string } | undefined;
      if (!existing) {
        res.status(404).json({ error: "Conversation not found" });
        return;
      }
    } else {
      conversationId = uid();
      db.prepare("INSERT INTO conversations VALUES (?, ?, ?, ?, ?)").run(
        conversationId,
        org,
        userId,
        data.prompt.slice(0, 80),
        now()
      );
    }

    let selectedAgent:
      | {
          id: string;
          name: string;
          role: string;
          provider: ProviderId;
          model: string;
          plugin_ids: string;
        }
      | undefined;

    if (data.agentId) {
      selectedAgent = db
        .prepare(
          "SELECT id, name, role, provider, model, plugin_ids FROM agents WHERE id = ? AND organization_id = ? AND enabled = 1"
        )
        .get(data.agentId, org) as typeof selectedAgent;
      if (!selectedAgent) {
        res.status(400).json({ error: "Selected agent is unavailable" });
        return;
      }
    }

    const documents: StoredDocumentRow[] = [];
    for (const docId of data.documentIds) {
      const doc = db
        .prepare(
          "SELECT id, filename, mime_type, size_bytes, text_content, base64_data, created_at FROM documents WHERE id = ? AND organization_id = ? AND user_id = ?"
        )
        .get(docId, org, userId) as StoredDocumentRow | undefined;
      if (doc) {
        documents.push(doc);
        db.prepare(
          "UPDATE documents SET conversation_id = COALESCE(conversation_id, ?) WHERE id = ?"
        ).run(conversationId, doc.id);
      }
    }

    const agentPlugins = selectedAgent
      ? parsePluginIdsColumn(selectedAgent.plugin_ids)
      : [];

    const activePlugins = selectPluginsForRequest({
      pipelineId: data.pipelineId as PipelineId,
      requestedPluginIds: data.pluginIds,
      agentPluginIds: agentPlugins,
      prompt: data.prompt,
      documents,
    });

    const stages = resolvePipelineStages(data.pipelineId as PipelineId, activePlugins);
    const provider: ProviderId = selectedAgent?.provider || data.provider;
    const model = data.model?.trim() || selectedAgent?.model || DEFAULT_MODELS[provider];

    const history = (
      db
        .prepare(
          "SELECT role, content FROM messages WHERE conversation_id = ? ORDER BY created_at DESC LIMIT 16"
        )
        .all(conversationId) as ChatHistoryEntry[]
    ).reverse();

    const runId = uid();
    const initialStageStates: StageProgressState[] = stages.map((st) => ({
      stageId: st.id,
      pluginId: st.pluginId,
      titleEn: st.titleEn,
      titleHe: st.titleHe,
      status: "pending",
      output: "",
    }));

    db.prepare(
      `INSERT INTO pipeline_runs (id, organization_id, user_id, conversation_id, agent_id, pipeline_id, plugin_ids_json, prompt, status, stages_json, final_output, error, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'running', ?, NULL, NULL, ?, ?)`
    ).run(
      runId,
      org,
      userId,
      conversationId,
      selectedAgent?.id || null,
      data.pipelineId,
      JSON.stringify(activePlugins),
      data.prompt,
      JSON.stringify(initialStageStates),
      now(),
      now()
    );

    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders?.();

    let clientClosed = false;
    req.on("close", () => {
      clientClosed = true;
    });

    const emit = (event: PipelineSSEEvent) => {
      if (clientClosed) return;
      res.write(`data: ${JSON.stringify(event)}\n\n`);
    };

    emit({
      type: "pipeline:started",
      runId,
      conversationId,
      pipelineId: data.pipelineId as PipelineId,
      pluginIds: activePlugins,
      stages: stages.map((s) => ({
        stageId: s.id,
        pluginId: s.pluginId,
        titleEn: s.titleEn,
        titleHe: s.titleHe,
      })),
      createdAt: now(),
    });

    const systemInstruction = buildPluginSystemInstruction(activePlugins, {
      agentName: selectedAgent?.name,
      agentRole: selectedAgent?.role,
      locale: data.locale,
    });
    const docTextContext = buildDocumentPromptText(documents);
    const inlineParts = provider === "gemini" ? buildGeminiInlineParts(documents) : [];

    const stageOutputs: Array<{ title: string; pluginId: PluginId; output: string }> = [];
    let totalInputChars = data.prompt.length + docTextContext.length;
    let totalOutputChars = 0;

    try {
      for (let idx = 0; idx < stages.length; idx++) {
        if (clientClosed) break;
        const stage = stages[idx];
        const stageState = initialStageStates[idx];
        stageState.status = "running";
        stageState.startedAt = now();

        emit({
          type: "stage:started",
          runId,
          stageId: stage.id,
          pluginId: stage.pluginId,
          stageIndex: idx,
          totalStages: stages.length,
          startedAt: stageState.startedAt,
        });

        const priorContext =
          stageOutputs.length > 0
            ? `\n\n--- PRIOR PIPELINE STAGE FINDINGS ---\n${stageOutputs
                .map(
                  (so) =>
                    `[${so.title} (${so.pluginId})]\n${so.output.slice(0, 6000)}`
                )
                .join("\n\n")}`
            : "";

        const isFinalStage = idx === stages.length - 1;
        const stagePrompt = [
          `CURRENT PIPELINE STAGE (${idx + 1}/${stages.length}): ${stage.titleEn}`,
          `PRIMARY PLUGIN FOR THIS STAGE: ${stage.pluginId}`,
          `STAGE OBJECTIVE: ${stage.instruction}`,
          isFinalStage
            ? "Because this is the final stage, synthesize all findings clearly into a complete, user-ready technical response with concrete evidence, gate statuses, risks, and next actions."
            : "Produce concise, high-signal structured findings for this stage so the next stage can build upon them directly.",
          "",
          `USER REQUEST:\n${data.prompt}`,
          docTextContext,
          priorContext,
        ]
          .filter(Boolean)
          .join("\n");

        totalInputChars += stagePrompt.length;

        const stageText = await generateStream({
          provider,
          model,
          prompt: stagePrompt,
          history: idx === 0 ? history : [],
          systemInstruction,
          inlineParts: idx === 0 ? inlineParts : [],
          onChunk: (delta) => {
            stageState.output += delta;
            emit({
              type: "stage:chunk",
              runId,
              stageId: stage.id,
              delta,
            });
          },
        });

        stageState.status = "completed";
        stageState.output = stageText;
        stageState.completedAt = now();
        totalOutputChars += stageText.length;
        stageOutputs.push({
          title: stage.titleEn,
          pluginId: stage.pluginId,
          output: stageText,
        });

        db.prepare(
          "UPDATE pipeline_runs SET stages_json = ?, updated_at = ? WHERE id = ?"
        ).run(JSON.stringify(initialStageStates), now(), runId);

        emit({
          type: "stage:completed",
          runId,
          stageId: stage.id,
          output: stageText,
          completedAt: stageState.completedAt,
        });
      }

      const finalOutput =
        stageOutputs.length === 1
          ? stageOutputs[0].output
          : stageOutputs
              .map((s) => `### ${s.title}\n\n${s.output}`)
              .join("\n\n---\n\n");

      const attachmentNote =
        documents.length > 0
          ? `\n\n[Attached documents: ${documents.map((d) => d.filename).join(", ")}]`
          : "";

      const insertMsg = db.prepare("INSERT INTO messages VALUES (?, ?, ?, ?, ?, ?, ?)");
      const persistTx = db.transaction(() => {
        insertMsg.run(
          uid(),
          conversationId!,
          "user",
          `${data.prompt}${attachmentNote}`,
          provider,
          model,
          now()
        );
        insertMsg.run(uid(), conversationId!, "assistant", finalOutput, provider, model, now());
        db.prepare("INSERT INTO usage VALUES (?, ?, ?, ?, ?, ?, ?, ?)").run(
          uid(),
          org,
          userId,
          provider,
          model,
          totalInputChars,
          totalOutputChars,
          now()
        );
        db.prepare(
          "UPDATE pipeline_runs SET status = 'completed', stages_json = ?, final_output = ?, updated_at = ? WHERE id = ?"
        ).run(JSON.stringify(initialStageStates), finalOutput, now(), runId);
      });
      persistTx();

      audit(org, userId, "pipeline.completed", {
        runId,
        pipelineId: data.pipelineId,
        plugins: activePlugins,
        documentsCount: documents.length,
        conversationId,
      });

      emit({
        type: "pipeline:completed",
        runId,
        conversationId,
        finalOutput,
        provider,
        model,
        completedAt: now(),
      });
    } catch (err) {
      const msg = parseUpstreamApiError(err).cleanMessage;
      db.prepare(
        "UPDATE pipeline_runs SET status = 'failed', stages_json = ?, error = ?, updated_at = ? WHERE id = ?"
      ).run(JSON.stringify(initialStageStates), msg, now(), runId);
      audit(org, userId, "pipeline.failed", { runId, error: msg });
      emit({
        type: "pipeline:error",
        runId,
        error: msg,
      });
    } finally {
      if (!clientClosed) {
        res.end();
      }
    }
  })
);

function normalizeAudioMimeType(raw: string): string {
  const base = raw.split(";")[0].trim().toLowerCase();
  const allowed = new Set([
    "audio/webm",
    "audio/mp4",
    "audio/ogg",
    "audio/wav",
    "audio/wave",
    "audio/x-wav",
    "audio/mpeg",
    "audio/mp3",
    "audio/aac",
    "audio/flac",
  ]);
  if (!allowed.has(base)) {
    throw new Error(`Unsupported audio MIME type: ${base || "unknown"}`);
  }
  return base === "audio/mp3" ? "audio/mpeg" : base;
}

function sanitizeTextForSpeech(input: string): string {
  return input
    .replace(/```[\s\S]*?```/g, " [code block omitted] ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/!\[[^\]]*\]\([^)]+\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/[*_~>|]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 3800);
}

app.post(
  "/api/v1/audio/transcribe",
  auth,
  asyncRoute(async (req: AuthedRequest, res) => {
    const data = z
      .object({
        base64Audio: z.string().min(16).max(12_000_000),
        mimeType: z.string().min(3).max(120).default("audio/webm"),
        locale: z.enum(["en", "he"]).default("en"),
      })
      .parse(req.body);

    const mimeType = normalizeAudioMimeType(data.mimeType);
    const ai = getGeminiClient();

    const promptInstruction =
      data.locale === "he"
        ? "Transcribe the spoken audio accurately in its original language (Hebrew or English). Output only the clean spoken transcript with proper punctuation, no commentary."
        : "Transcribe the spoken audio accurately in its original language (English or Hebrew). Output only the clean spoken transcript with proper punctuation, no commentary.";

    let usedTranscribeModel = "gemini-3.5-transcribe";
    const response = await withGeminiRetry(
      ["gemini-3.5-transcribe", "gemini-4-hydrogen", "gemini-3.1-flash-lite"],
      (candidateModel) => {
        usedTranscribeModel = candidateModel;
        return ai.models.generateContent({
          model: candidateModel,
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType,
                  data: data.base64Audio,
                },
              },
              { text: promptInstruction },
            ],
          },
        });
      }
    );

    const transcript = (response.text || "").trim();
    if (!transcript) {
      res.status(422).json({ error: "No speech detected in audio recording" });
      return;
    }

    db.prepare("INSERT INTO usage VALUES (?, ?, ?, ?, ?, ?, ?, ?)").run(
      uid(),
      orgId(req),
      req.user!.id,
      "gemini",
      usedTranscribeModel,
      data.base64Audio.length,
      transcript.length,
      now()
    );
    audit(orgId(req), req.user!.id, "audio.transcribed", {
      mimeType,
      model: usedTranscribeModel,
      chars: transcript.length,
    });

    res.json({ transcript });
  })
);

app.post(
  "/api/v1/audio/speak",
  auth,
  asyncRoute(async (req: AuthedRequest, res) => {
    const data = z
      .object({
        text: z.string().min(1).max(12_000),
        voiceName: z
          .enum(["Kore", "Puck", "Charon", "Fenrir", "Zephyr"])
          .default("Kore"),
        locale: z.enum(["en", "he"]).default("en"),
      })
      .parse(req.body);

    const spokenText = sanitizeTextForSpeech(data.text);
    if (!spokenText) {
      res.status(400).json({ error: "No speakable text found" });
      return;
    }

    const ttsAi = getTtsGeminiClient();
    const style =
      data.locale === "he"
        ? "Clear, natural, articulate AI assistant speaking clearly in Hebrew or English"
        : "Clear, natural, articulate technical AI assistant";

    let usedTtsModel = "gemini-3.8-flash-lite-tts";
    const response = await withGeminiRetry(
      ["gemini-3.8-flash-lite-tts", "gemini-3.8-flash-tts"],
      (candidateModel) => {
        usedTtsModel = candidateModel;
        return ttsAi.models.generateContent({
          model: candidateModel,
          contents: [
            {
              role: "user",
              parts: [
                {
                  text: spokenText,
                  speechMetadata: {
                    style,
                  },
                },
              ],
            },
          ],
          config: {
            responseModalities: ["AUDIO"],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: data.voiceName },
              },
            },
          },
        });
      }
    );

    const audioPart = response.candidates?.[0]?.content?.parts?.find(
      (part) => Boolean(part.inlineData?.data)
    );
    const base64Audio = audioPart?.inlineData?.data;
    const mimeType = audioPart?.inlineData?.mimeType || "audio/wav";

    if (!base64Audio) {
      throw new Error("Speech model did not return audio data");
    }

    db.prepare("INSERT INTO usage VALUES (?, ?, ?, ?, ?, ?, ?, ?)").run(
      uid(),
      orgId(req),
      req.user!.id,
      "gemini",
      usedTtsModel,
      spokenText.length,
      base64Audio.length,
      now()
    );
    audit(orgId(req), req.user!.id, "audio.synthesized", {
      voiceName: data.voiceName,
      model: usedTtsModel,
      chars: spokenText.length,
    });

    res.json({
      audioBase64: base64Audio,
      mimeType,
      voiceName: data.voiceName,
    });
  })
);

app.post("/api/v1/memory", auth, (req: AuthedRequest, res) => {
  const data = z
    .object({
      content: z.string().min(1).max(20_000),
      scope: z.enum(["private", "shared"]).default("private"),
      metadata: z.record(z.string(), z.unknown()).default({}),
    })
    .parse(req.body);
  const memoryId = uid();
  db.prepare("INSERT INTO memories VALUES (?, ?, ?, ?, ?, ?, ?)").run(
    memoryId,
    orgId(req),
    req.user!.id,
    data.scope,
    data.content.trim(),
    JSON.stringify(data.metadata),
    now()
  );
  db.prepare("INSERT INTO memory_search VALUES (?, ?, ?)").run(
    memoryId,
    orgId(req),
    data.content.trim()
  );
  audit(orgId(req), req.user!.id, "memory.created", {
    memoryId,
    scope: data.scope,
  });
  res.status(201).json({ id: memoryId });
});

app.get("/api/v1/memory", auth, (req: AuthedRequest, res) => {
  const rows = db
    .prepare(
      `SELECT id, content, scope, metadata, created_at
       FROM memories
       WHERE organization_id = ? AND (scope = 'shared' OR user_id = ?)
       ORDER BY created_at DESC LIMIT 50`
    )
    .all(orgId(req), req.user!.id);
  res.json(rows);
});

app.get("/api/v1/memory/search", auth, (req: AuthedRequest, res) => {
  const q = String(req.query.q || "").trim();
  if (!q || q.length > 200) {
    res.status(400).json({ error: "Provide a search query up to 200 characters" });
    return;
  }
  const terms = q
    .replace(/[^\p{L}\p{N}\s_-]/gu, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!terms.length) {
    res.json([]);
    return;
  }
  const match = terms.map((t) => `"${t.replace(/"/g, '""')}"`).join(" OR ");
  const results = db
    .prepare(
      `SELECT m.id, m.content, m.scope, m.metadata, m.created_at
       FROM memory_search s JOIN memories m ON m.id = s.memory_id
       WHERE s.organization_id = ? AND memory_search MATCH ?
         AND (m.scope = 'shared' OR m.user_id = ?)
       ORDER BY rank LIMIT 30`
    )
    .all(orgId(req), match, req.user!.id);
  res.json(results);
});

app.delete("/api/v1/memory/:id", auth, (req: AuthedRequest, res) => {
  const memory = db
    .prepare(
      "SELECT * FROM memories WHERE id = ? AND organization_id = ? AND (scope = 'shared' OR user_id = ?)"
    )
    .get(req.params.id, orgId(req), req.user!.id) as { id: string } | undefined;
  if (!memory) {
    res.status(404).json({ error: "Memory not found" });
    return;
  }
  db.prepare("DELETE FROM memory_search WHERE memory_id = ?").run(memory.id);
  db.prepare("DELETE FROM memories WHERE id = ?").run(memory.id);
  audit(orgId(req), req.user!.id, "memory.deleted", { memoryId: memory.id });
  res.status(204).end();
});

app.post("/api/v1/workflows", auth, owner, (req: AuthedRequest, res) => {
  const data = z
    .object({
      name: z.string().min(2).max(100),
      steps: z
        .array(
          z.object({
            type: z.enum(["agent_task"]),
            agentId: z.string().uuid(),
            title: z.string().min(2).max(160),
            description: z.string().min(3).max(12_000),
          })
        )
        .min(1)
        .max(30),
    })
    .parse(req.body);
  for (const step of data.steps) {
    if (
      !db
        .prepare("SELECT id FROM agents WHERE id = ? AND organization_id = ? AND enabled = 1")
        .get(step.agentId, orgId(req))
    ) {
      res.status(400).json({ error: `Agent unavailable: ${step.agentId}` });
      return;
    }
  }
  const workflowId = uid();
  db.prepare("INSERT INTO workflows VALUES (?, ?, ?, ?, 1, ?)").run(
    workflowId,
    orgId(req),
    data.name.trim(),
    JSON.stringify(data.steps),
    now()
  );
  audit(orgId(req), req.user!.id, "workflow.created", { workflowId });
  res.status(201).json(db.prepare("SELECT * FROM workflows WHERE id = ?").get(workflowId));
});

app.get("/api/v1/workflows", auth, (req: AuthedRequest, res) => {
  res.json(
    db
      .prepare("SELECT * FROM workflows WHERE organization_id = ? ORDER BY created_at DESC")
      .all(orgId(req))
  );
});

app.post(
  "/api/v1/workflows/:id/run",
  auth,
  asyncRoute(async (req, res) => {
    const workflow = db
      .prepare("SELECT * FROM workflows WHERE id = ? AND organization_id = ? AND enabled = 1")
      .get(req.params.id, orgId(req)) as
      | { id: string; definition: string }
      | undefined;
    if (!workflow) {
      res.status(404).json({ error: "Workflow not found" });
      return;
    }
    const runId = uid();
    db.prepare(
      "INSERT INTO workflow_runs VALUES (?, ?, ?, 'running', NULL, NULL, ?, NULL)"
    ).run(runId, workflow.id, orgId(req), now());
    const outputs: Array<unknown> = [];
    try {
      const steps = JSON.parse(workflow.definition) as Array<{
        agentId: string;
        title: string;
        description: string;
      }>;
      for (const step of steps) {
        const taskId = uid();
        db.prepare(
          "INSERT INTO tasks VALUES (?, ?, ?, ?, ?, 'queued', NULL, NULL, ?, ?, ?)"
        ).run(
          taskId,
          orgId(req),
          step.agentId,
          step.title,
          step.description,
          req.user!.id,
          now(),
          now()
        );
        await runTask(taskId, orgId(req), req.user!.id);
        outputs.push(
          db.prepare("SELECT id, title, status, result FROM tasks WHERE id = ?").get(taskId)
        );
      }
      db.prepare(
        "UPDATE workflow_runs SET status = 'completed', result = ?, finished_at = ? WHERE id = ?"
      ).run(JSON.stringify(outputs), now(), runId);
      res.json({ runId, status: "completed", outputs });
    } catch (error) {
      db.prepare(
        "UPDATE workflow_runs SET status = 'failed', error = ?, finished_at = ? WHERE id = ?"
      ).run((error as Error).message || String(error), now(), runId);
      throw error;
    }
  })
);

app.get("/api/v1/analytics/usage", auth, (req: AuthedRequest, res) => {
  res.json(
    db
      .prepare(
        `SELECT provider, model, COUNT(*) AS requests,
          SUM(input_chars) AS input_characters, SUM(output_chars) AS output_characters
         FROM usage WHERE organization_id = ?
         GROUP BY provider, model ORDER BY requests DESC`
      )
      .all(orgId(req))
  );
});

app.get("/api/v1/audit", auth, owner, (req: AuthedRequest, res) => {
  res.json(
    db
      .prepare(
        "SELECT action, details, created_at FROM audit_events WHERE organization_id = ? ORDER BY created_at DESC LIMIT 250"
      )
      .all(orgId(req))
  );
});

app.get("/api/v1/api-keys", auth, owner, (req: AuthedRequest, res) => {
  res.json(
    db
      .prepare(
        "SELECT id, name, created_at, revoked_at FROM api_keys WHERE organization_id = ? ORDER BY created_at DESC"
      )
      .all(orgId(req))
  );
});

app.post("/api/v1/api-keys", auth, owner, (req: AuthedRequest, res) => {
  const name = z.string().min(2).max(80).parse(req.body.name);
  const secret = `artex_${crypto.randomBytes(32).toString("hex")}`;
  const keyId = uid();
  db.prepare("INSERT INTO api_keys VALUES (?, ?, ?, ?, ?, NULL)").run(
    keyId,
    orgId(req),
    name.trim(),
    sha256(secret),
    now()
  );
  audit(orgId(req), req.user!.id, "api_key.created", { keyId, name: name.trim() });
  res.status(201).json({
    id: keyId,
    name: name.trim(),
    key: secret,
    warning: "Copy this key now. It cannot be retrieved again.",
  });
});

app.delete("/api/v1/api-keys/:id", auth, owner, (req: AuthedRequest, res) => {
  const result = db
    .prepare(
      "UPDATE api_keys SET revoked_at = ? WHERE id = ? AND organization_id = ? AND revoked_at IS NULL"
    )
    .run(now(), req.params.id, orgId(req));
  if (!result.changes) {
    res.status(404).json({ error: "API key not found or already revoked" });
    return;
  }
  audit(orgId(req), req.user!.id, "api_key.revoked", { keyId: req.params.id });
  res.status(204).end();
});

app.post(
  "/api/v1/billing/checkout",
  auth,
  asyncRoute(async (req, res) => {
    if (!stripe || !process.env.STRIPE_PRICE_ID) {
      res.status(503).json({ error: "Stripe billing is not configured" });
      return;
    }
    const org = db
      .prepare("SELECT * FROM organizations WHERE id = ?")
      .get(orgId(req)) as { id: string };
    const baseUrl =
      process.env.APP_URL && !process.env.APP_URL.startsWith("MY_")
        ? process.env.APP_URL.replace(/\/$/, "")
        : `http://localhost:${port}`;
    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      line_items: [{ price: process.env.STRIPE_PRICE_ID, quantity: 1 }],
      success_url: `${baseUrl}/?billing=success`,
      cancel_url: `${baseUrl}/?billing=cancelled`,
      client_reference_id: org.id,
      metadata: { organizationId: org.id },
    });
    res.json({ url: session.url });
  })
);

app.get("/api/v1/admin/overview", auth, owner, (req: AuthedRequest, res) => {
  const org = orgId(req);
  res.json({
    organization: db
      .prepare("SELECT id, name, plan, created_at FROM organizations WHERE id = ?")
      .get(org),
    users: (
      db
        .prepare("SELECT COUNT(*) AS count FROM users WHERE organization_id = ?")
        .get(org) as { count: number }
    ).count,
    agents: (
      db
        .prepare("SELECT COUNT(*) AS count FROM agents WHERE organization_id = ?")
        .get(org) as { count: number }
    ).count,
    tasks: db
      .prepare("SELECT status, COUNT(*) AS count FROM tasks WHERE organization_id = ? GROUP BY status")
      .all(org),
    workflows: (
      db
        .prepare("SELECT COUNT(*) AS count FROM workflows WHERE organization_id = ?")
        .get(org) as { count: number }
    ).count,
    memories: (
      db
        .prepare("SELECT COUNT(*) AS count FROM memories WHERE organization_id = ?")
        .get(org) as { count: number }
    ).count,
  });
});

app.patch("/api/v1/admin/plan", auth, owner, (req: AuthedRequest, res) => {
  const data = z
    .object({
      plan: z.enum([
        "free",
        "core-essential",
        "core-integrations",
        "core-enterprise",
        "api-only",
        "white-label",
      ]),
      slaAddon: z.boolean().optional(),
    })
    .parse(req.body);
  const org = orgId(req);
  db.prepare("UPDATE organizations SET plan = ? WHERE id = ?").run(data.plan, org);
  audit(org, req.user!.id, "billing.plan_updated", {
    plan: data.plan,
    slaAddon: Boolean(data.slaAddon),
  });
  res.json({
    organization: db
      .prepare("SELECT id, name, plan, created_at FROM organizations WHERE id = ?")
      .get(org),
  });
});

app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
  if (res.headersSent) {
    next(err);
    return;
  }
  if (err instanceof z.ZodError) {
    res.status(400).json({ error: "Validation failed", details: err.issues });
    return;
  }
  const parsed = parseUpstreamApiError(err);
  const explicitStatus = Number((err as { statusCode?: number })?.statusCode || 0);
  const statusCode = explicitStatus >= 400 && explicitStatus < 600 ? explicitStatus : parsed.statusCode;
  const message = parsed.cleanMessage || "Internal server error";
  console.error(JSON.stringify({ level: "error", statusCode, message, path: req.path, time: now() }));
  res.status(statusCode).json({
    error: statusCode === 503 ? "Service temporarily busy" : "Request failed",
    message: isProduction && statusCode === 500 ? "Internal server error" : message,
  });
});

async function startServer() {
  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve("dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  app.listen(port, "0.0.0.0", () => {
    console.log(`ARTEX AI server running on http://0.0.0.0:${port}`);
  });
}

startServer();
