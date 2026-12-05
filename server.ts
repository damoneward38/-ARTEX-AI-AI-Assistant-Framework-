import "dotenv/config";
import express from "express";
import type { NextFunction, Request, Response } from "express";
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
import { initializeApp as initializeFirebaseAdminApp, getApps as getFirebaseAdminApps } from "firebase-admin/app";
import { getAuth as getFirebaseAdminAuth } from "firebase-admin/auth";
import { z } from "zod";
import {
  buildDocumentPromptText,
  buildGeminiInlineParts,
  buildPluginSystemInstruction,
  getPluginCatalogPayload,
  resolvePipelineStages,
  selectPluginsForRequest,
} from "./server/pipelines.ts";
import type { StoredDocumentRow } from "./server/pipelines.ts";
import {
  buildWorkspaceSnapshotText,
  runGeminiWorkspaceAgentTurn,
} from "./server/workspaceAgent.ts";
import { isValidPluginId, PLUGIN_IDS } from "./src/shared/plugins.ts";
import { GHL_CORE_CHECKLIST } from "./src/shared/businessCatalog.ts";
import {
  buildGhlOAuthAuthorizeUrl,
  createGhlContact,
  createGhlOpportunity,
  exchangeGhlOAuthCode,
  fetchGhlLocation,
  listGhlCalendars,
  listGhlContacts,
  listGhlInvoices,
  listGhlPipelines,
  maskSecret,
  refreshGhlOAuthToken,
  searchGhlConversations,
  searchGhlOpportunities,
  sendGhlMessage,
  timingSafeTokenMatch,
} from "./server/ghl.ts";
import type {
  PipelineId,
  PipelineSSEEvent,
  PluginId,
  StageProgressState,
  WorkspaceAction,
  WorkspaceClientContext,
} from "./src/shared/plugins.ts";
import {
  buildMaskedProviderPayload,
  computeContractSignatureSeal,
  computeNextRunIso,
  createStripeOneTimeCheckout,
  createStripeRecurringCheckout,
  dispatchResendEmail,
  dispatchTwilioSms,
  dispatchTwilioVoiceCall,
  normalizeMonthlyEquivalent,
  pullRecentStripePaidSessions,
  resolveProviderSecrets,
} from "./server/businessOps.ts";
import type { ProviderSettingsRow } from "./server/businessOps.ts";
import {
  DEFAULT_REVENUE_MODEL,
  compute12MonthProjection,
} from "./src/shared/revenueModel.ts";
import type { RevenueModelConfig } from "./src/shared/revenueModel.ts";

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
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS ghl_integrations (
  organization_id TEXT PRIMARY KEY REFERENCES organizations(id) ON DELETE CASCADE,
  auth_mode TEXT NOT NULL DEFAULT 'pit',
  location_id TEXT NOT NULL DEFAULT '',
  pit_token TEXT NOT NULL DEFAULT '',
  oauth_client_id TEXT NOT NULL DEFAULT '',
  oauth_client_secret TEXT NOT NULL DEFAULT '',
  oauth_access_token TEXT NOT NULL DEFAULT '',
  oauth_refresh_token TEXT NOT NULL DEFAULT '',
  oauth_expires_at TEXT,
  webhook_secret TEXT NOT NULL DEFAULT '',
  location_name TEXT NOT NULL DEFAULT '',
  last_tested_at TEXT,
  last_test_status TEXT NOT NULL DEFAULT 'unconfigured',
  last_test_message TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS ghl_webhook_events (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  contact_id TEXT NOT NULL DEFAULT '',
  location_id TEXT NOT NULL DEFAULT '',
  payload_json TEXT NOT NULL DEFAULT '{}',
  received_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS ghl_checklist_state (
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  item_key TEXT NOT NULL,
  checked INTEGER NOT NULL DEFAULT 0,
  note TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL,
  PRIMARY KEY (organization_id, item_key)
);
CREATE TABLE IF NOT EXISTS business_engagements (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  client_name TEXT NOT NULL,
  ghl_contact_id TEXT NOT NULL DEFAULT '',
  ghl_opportunity_id TEXT NOT NULL DEFAULT '',
  scope TEXT NOT NULL DEFAULT '',
  contract_value REAL NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'USD',
  status TEXT NOT NULL DEFAULT 'scoping',
  plugin_ids_json TEXT NOT NULL DEFAULT '[]',
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS engagement_findings (
  id TEXT PRIMARY KEY,
  engagement_id TEXT NOT NULL REFERENCES business_engagements(id) ON DELETE CASCADE,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'medium',
  cvss_score REAL NOT NULL DEFAULT 5.0,
  asset TEXT NOT NULL DEFAULT '',
  evidence TEXT NOT NULL DEFAULT '',
  remediation TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS business_provider_settings (
  organization_id TEXT PRIMARY KEY REFERENCES organizations(id) ON DELETE CASCADE,
  revenue_mode TEXT NOT NULL DEFAULT 'hybrid',
  stripe_secret_key TEXT NOT NULL DEFAULT '',
  stripe_webhook_secret TEXT NOT NULL DEFAULT '',
  stripe_default_price_id TEXT NOT NULL DEFAULT '',
  contracts_provider TEXT NOT NULL DEFAULT 'artex_esign',
  esign_webhook_secret TEXT NOT NULL DEFAULT '',
  esign_signer_title TEXT NOT NULL DEFAULT 'Authorized Security Officer',
  comms_provider TEXT NOT NULL DEFAULT 'twilio',
  twilio_account_sid TEXT NOT NULL DEFAULT '',
  twilio_auth_token TEXT NOT NULL DEFAULT '',
  twilio_from_number TEXT NOT NULL DEFAULT '',
  resend_api_key TEXT NOT NULL DEFAULT '',
  resend_from_email TEXT NOT NULL DEFAULT '',
  scheduler_enabled INTEGER NOT NULL DEFAULT 1,
  scheduler_timezone TEXT NOT NULL DEFAULT 'UTC',
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS business_invoices (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  engagement_id TEXT NOT NULL DEFAULT '',
  client_name TEXT NOT NULL,
  client_email TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL,
  amount REAL NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'USD',
  status TEXT NOT NULL DEFAULT 'draft',
  provider TEXT NOT NULL DEFAULT 'artex',
  external_ref TEXT NOT NULL DEFAULT '',
  payment_url TEXT NOT NULL DEFAULT '',
  due_date TEXT NOT NULL DEFAULT '',
  paid_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS business_subscriptions (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  engagement_id TEXT NOT NULL DEFAULT '',
  client_name TEXT NOT NULL,
  client_email TEXT NOT NULL DEFAULT '',
  plan_name TEXT NOT NULL,
  amount REAL NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'USD',
  interval_unit TEXT NOT NULL DEFAULT 'monthly',
  status TEXT NOT NULL DEFAULT 'active',
  provider TEXT NOT NULL DEFAULT 'artex',
  external_ref TEXT NOT NULL DEFAULT '',
  checkout_url TEXT NOT NULL DEFAULT '',
  next_billing_date TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS business_contracts (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  engagement_id TEXT NOT NULL DEFAULT '',
  client_name TEXT NOT NULL,
  client_email TEXT NOT NULL DEFAULT '',
  contract_type TEXT NOT NULL DEFAULT 'SOW',
  title TEXT NOT NULL,
  terms_markdown TEXT NOT NULL,
  contract_value REAL NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'USD',
  status TEXT NOT NULL DEFAULT 'draft',
  signer_name TEXT NOT NULL DEFAULT '',
  signer_email TEXT NOT NULL DEFAULT '',
  signed_at TEXT,
  signature_hash TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS business_comm_logs (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  channel TEXT NOT NULL,
  provider TEXT NOT NULL,
  recipient TEXT NOT NULL,
  subject TEXT NOT NULL DEFAULT '',
  body_preview TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL,
  external_id TEXT NOT NULL DEFAULT '',
  error_message TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS scheduled_jobs (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  created_by TEXT NOT NULL,
  name TEXT NOT NULL,
  action_type TEXT NOT NULL,
  target_id TEXT NOT NULL DEFAULT '',
  payload_json TEXT NOT NULL DEFAULT '{}',
  interval_minutes INTEGER NOT NULL DEFAULT 60,
  enabled INTEGER NOT NULL DEFAULT 1,
  last_run_at TEXT,
  next_run_at TEXT NOT NULL,
  last_status TEXT NOT NULL DEFAULT 'scheduled',
  last_summary TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS scheduled_job_runs (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL REFERENCES scheduled_jobs(id) ON DELETE CASCADE,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  trigger_source TEXT NOT NULL DEFAULT 'scheduler',
  status TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  error TEXT NOT NULL DEFAULT '',
  started_at TEXT NOT NULL,
  finished_at TEXT
);
CREATE TABLE IF NOT EXISTS business_revenue_models (
  organization_id TEXT PRIMARY KEY REFERENCES organizations(id) ON DELETE CASCADE,
  model_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS business_billing_sync_events (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  source TEXT NOT NULL,
  event_type TEXT NOT NULL,
  customer_name TEXT NOT NULL DEFAULT '',
  customer_email TEXT NOT NULL DEFAULT '',
  amount REAL NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'USD',
  ghl_sync_status TEXT NOT NULL DEFAULT 'skipped',
  ghl_contact_id TEXT NOT NULL DEFAULT '',
  detail TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_tasks_org ON tasks(organization_id, status);
CREATE INDEX IF NOT EXISTS idx_messages_conversation ON messages(conversation_id, created_at);
CREATE INDEX IF NOT EXISTS idx_memories_org ON memories(organization_id, created_at);
CREATE INDEX IF NOT EXISTS idx_documents_org ON documents(organization_id, created_at);
CREATE INDEX IF NOT EXISTS idx_pipeline_runs_org ON pipeline_runs(organization_id, created_at);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id, expires_at);
CREATE INDEX IF NOT EXISTS idx_ghl_webhooks_org ON ghl_webhook_events(organization_id, received_at DESC);
CREATE INDEX IF NOT EXISTS idx_business_engagements_org ON business_engagements(organization_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_engagement_findings_eng ON engagement_findings(engagement_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_business_invoices_org ON business_invoices(organization_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_business_subs_org ON business_subscriptions(organization_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_business_contracts_org ON business_contracts(organization_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_business_comms_org ON business_comm_logs(organization_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_scheduled_jobs_due ON scheduled_jobs(enabled, next_run_at);
CREATE INDEX IF NOT EXISTS idx_scheduled_job_runs_org ON scheduled_job_runs(organization_id, started_at DESC);
CREATE INDEX IF NOT EXISTS idx_billing_sync_org ON business_billing_sync_events(organization_id, created_at DESC);
`);

const orgCols = db.prepare("PRAGMA table_info(organizations)").all() as Array<{ name: string }>;
if (!orgCols.some((c) => c.name === "brand_voice")) {
  db.exec("ALTER TABLE organizations ADD COLUMN brand_voice TEXT NOT NULL DEFAULT ''");
}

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

async function syncCustomerAndBillingEventToGhl(params: {
  org: string;
  source: string;
  eventType: string;
  customerName: string;
  customerEmail: string;
  amount: number;
  currency: string;
  detail: string;
}) {
  let ghlSyncStatus = "ghl_not_configured";
  let ghlContactId = "";
  try {
    const ghlRow = db
      .prepare("SELECT location_id, pit_token, oauth_access_token FROM ghl_integrations WHERE organization_id = ?")
      .get(params.org) as
      | { location_id?: string; pit_token?: string; oauth_access_token?: string }
      | undefined;
    const token = ghlRow?.oauth_access_token || ghlRow?.pit_token || "";
    const locationId = ghlRow?.location_id || "";
    if (token && locationId && (params.customerEmail || params.customerName)) {
      const created = await createGhlContact(token, locationId, {
        name: params.customerName || params.customerEmail,
        email: params.customerEmail || undefined,
        tags: ["artex-paid-customer", "stripe-billing-synced"],
      });
      ghlContactId = String((created.contact as Record<string, unknown> | undefined)?.id || "");
      ghlSyncStatus = "synced";
    }
  } catch (err) {
    ghlSyncStatus = `error:${((err as Error).message || "sync_failed").slice(0, 120)}`;
  }

  db.prepare(
    `INSERT INTO business_billing_sync_events
     (id, organization_id, source, event_type, customer_name, customer_email, amount, currency, ghl_sync_status, ghl_contact_id, detail, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    uid(),
    params.org,
    params.source,
    params.eventType,
    params.customerName,
    params.customerEmail,
    params.amount,
    params.currency,
    ghlSyncStatus,
    ghlContactId,
    params.detail,
    now()
  );
  return { ghlSyncStatus, ghlContactId };
}

async function handleStripeWebhookRequest(req: Request, res: Response, explicitOrgId?: string) {
  const settings = explicitOrgId
    ? (db
        .prepare("SELECT stripe_secret_key, stripe_webhook_secret FROM business_provider_settings WHERE organization_id = ?")
        .get(explicitOrgId) as { stripe_secret_key?: string; stripe_webhook_secret?: string } | undefined)
    : undefined;
  const webhookSecret = (settings?.stripe_webhook_secret || process.env.STRIPE_WEBHOOK_SECRET || "").trim();
  const secretKey = (settings?.stripe_secret_key || process.env.STRIPE_SECRET_KEY || "").trim();
  const stripeClient = secretKey ? new Stripe(secretKey) : stripe;

  if (!stripeClient || !webhookSecret) {
    res.status(503).end();
    return;
  }
  const sig = req.headers["stripe-signature"];
  if (!sig || typeof sig !== "string") {
    res.status(400).json({ error: "Missing stripe signature" });
    return;
  }
  const event = stripeClient.webhooks.constructEvent(req.body, sig, webhookSecret);
  if (event.type === "checkout.session.completed") {
    const session = event.data.object as Stripe.Checkout.Session;
    const targetOrg = session.metadata?.organizationId || explicitOrgId || "";
    if (targetOrg) {
      db.prepare("UPDATE organizations SET plan = 'paid' WHERE id = ? AND plan = 'free'").run(targetOrg);
      if (session.metadata?.invoiceId) {
        db.prepare(
          "UPDATE business_invoices SET status = 'paid', paid_at = ?, provider = 'stripe', external_ref = ?, updated_at = ? WHERE id = ? AND organization_id = ?"
        ).run(now(), session.id, now(), session.metadata.invoiceId, targetOrg);
      }
      if (session.metadata?.subscriptionId) {
        db.prepare(
          "UPDATE business_subscriptions SET status = 'active', provider = 'stripe', external_ref = ?, updated_at = ? WHERE id = ? AND organization_id = ?"
        ).run(session.id, now(), session.metadata.subscriptionId, targetOrg);
      }
      await syncCustomerAndBillingEventToGhl({
        org: targetOrg,
        source: "stripe_webhook",
        eventType: event.type,
        customerName: String(session.customer_details?.name || ""),
        customerEmail: String(session.customer_details?.email || session.customer_email || ""),
        amount: Number((Number(session.amount_total || 0) / 100).toFixed(2)),
        currency: String(session.currency || "usd").toUpperCase(),
        detail: `Session ${session.id} settled`,
      });
      audit(targetOrg, null, "billing.subscription_activated", { sessionId: session.id });
    }
  }
  if (event.type === "customer.subscription.deleted") {
    const subscription = event.data.object as Stripe.Subscription;
    const orgIdFromMetadata = subscription.metadata?.organizationId || explicitOrgId || "";
    if (orgIdFromMetadata) {
      db.prepare("UPDATE organizations SET plan = 'free' WHERE id = ?").run(orgIdFromMetadata);
      if (subscription.metadata?.subscriptionId) {
        db.prepare(
          "UPDATE business_subscriptions SET status = 'canceled', updated_at = ? WHERE id = ? AND organization_id = ?"
        ).run(now(), subscription.metadata.subscriptionId, orgIdFromMetadata);
      }
      await syncCustomerAndBillingEventToGhl({
        org: orgIdFromMetadata,
        source: "stripe_webhook",
        eventType: event.type,
        customerName: "",
        customerEmail: "",
        amount: 0,
        currency: "USD",
        detail: `Subscription ${subscription.id} canceled`,
      });
    }
  }
  res.json({ received: true });
}

// Stripe webhook must use raw body before express.json()
app.post(
  "/api/v1/billing/webhook",
  express.raw({ type: "application/json" }),
  (req: Request, res: Response, next: NextFunction) => {
    void handleStripeWebhookRequest(req, res).catch(next);
  }
);

app.post(
  "/api/v1/billing/webhook/:orgId",
  express.raw({ type: "application/json" }),
  (req: Request, res: Response, next: NextFunction) => {
    void handleStripeWebhookRequest(req, res, req.params.orgId).catch(next);
  }
);

app.use(express.json({ limit: "15mb" }));
app.use(
  "/api",
  rateLimit({
    windowMs: 60_000,
    limit: 600,
    skip: (req) => req.path === "/v1/health",
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json({ error: "Too many requests, please wait a moment." });
    },
  })
);

const asyncRoute =
  (fn: (req: AuthedRequest, res: Response, next: NextFunction) => Promise<void> | void) =>
  (req: AuthedRequest, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };

const SESSION_COOKIE_NAME = "artex_session";
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function parseCookies(header?: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

function isHttpsRequest(req: Request): boolean {
  const proto = String(req.headers["x-forwarded-proto"] || "").toLowerCase();
  return req.secure || proto === "https";
}

function setSessionCookieHeader(req: Request, res: Response, rawToken: string, maxAgeMs: number) {
  const https = isHttpsRequest(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(rawToken)}`,
    "Path=/",
    "HttpOnly",
    `Max-Age=${Math.max(0, Math.floor(maxAgeMs / 1000))}`,
  ];
  if (https) {
    parts.push("Secure", "SameSite=None", "Partitioned");
  } else {
    parts.push("SameSite=Lax");
  }
  res.setHeader("Set-Cookie", parts.join("; "));
}

function issuePersistentSession(req: Request, res: Response, userId: string, organizationId: string) {
  const rawSession = crypto.randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();
  db.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(now());
  db.prepare(
    "INSERT INTO sessions (id, token_hash, user_id, organization_id, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?)"
  ).run(uid(), sha256(rawSession), userId, organizationId, expiresAt, now());
  setSessionCookieHeader(req, res, rawSession, SESSION_TTL_MS);
}

function clearPersistentSession(req: Request, res: Response) {
  const cookies = parseCookies(req.headers.cookie);
  const raw = cookies[SESSION_COOKIE_NAME];
  if (raw) {
    db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(sha256(raw));
  }
  setSessionCookieHeader(req, res, "", 0);
}

function verifyCookieCsrf(req: Request): boolean {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method.toUpperCase())) {
    return true;
  }
  if (req.headers["x-requested-with"]) {
    return true;
  }
  const origin = req.headers.origin;
  const host = String(req.headers["x-forwarded-host"] || req.headers.host || "");
  if (origin && host) {
    try {
      return new URL(origin).host === host;
    } catch {
      return false;
    }
  }
  return false;
}

const auth = (req: AuthedRequest, res: Response, next: NextFunction) => {
  const bearer = (req.headers.authorization || "").replace(/^Bearer\s+/i, "").trim();
  const headerApiKey =
    typeof req.headers["x-api-key"] === "string" ? req.headers["x-api-key"].trim() : "";
  const apiKeyCandidate = bearer.startsWith("artex_")
    ? bearer
    : headerApiKey.startsWith("artex_")
    ? headerApiKey
    : "";

  if (apiKeyCandidate) {
    const keyRow = db
      .prepare(
        "SELECT id, organization_id FROM api_keys WHERE key_hash = ? AND revoked_at IS NULL"
      )
      .get(sha256(apiKeyCandidate)) as { id: string; organization_id: string } | undefined;
    if (keyRow) {
      const orgServiceUser = db
        .prepare(
          `SELECT id, organization_id, email, role
           FROM users
           WHERE organization_id = ?
           ORDER BY CASE WHEN role = 'owner' THEN 0 WHEN role = 'admin' THEN 1 ELSE 2 END, created_at ASC
           LIMIT 1`
        )
        .get(keyRow.organization_id) as AuthenticatedUser | undefined;
      if (orgServiceUser) {
        req.user = orgServiceUser;
        next();
        return;
      }
    }
    res.status(401).json({ error: "Invalid or revoked API key" });
    return;
  }

  if (bearer) {
    try {
      const claims = jwt.verify(bearer, jwtSecret) as { sub: string };
      const user = db
        .prepare("SELECT id, organization_id, email, role FROM users WHERE id = ?")
        .get(claims.sub) as AuthenticatedUser | undefined;
      if (user) {
        req.user = user;
        next();
        return;
      }
    } catch {
      // Fall through to persistent session cookie check (handles server restart JWT key rotation)
    }
  }

  const cookies = parseCookies(req.headers.cookie);
  const sessionToken = cookies[SESSION_COOKIE_NAME];
  if (sessionToken) {
    const sessionRow = db
      .prepare("SELECT user_id, expires_at FROM sessions WHERE token_hash = ?")
      .get(sha256(sessionToken)) as { user_id: string; expires_at: string } | undefined;
    if (sessionRow && sessionRow.expires_at > now()) {
      if (!verifyCookieCsrf(req)) {
        res.status(403).json({ error: "Cross-site mutation rejected" });
        return;
      }
      const user = db
        .prepare("SELECT id, organization_id, email, role FROM users WHERE id = ?")
        .get(sessionRow.user_id) as AuthenticatedUser | undefined;
      if (user) {
        req.user = user;
        next();
        return;
      }
    }
  }

  res.status(401).json({ error: bearer ? "Invalid or expired session" : "Authentication required" });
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
  let statusCode = Number(
    (err as { statusCode?: number; status?: number; code?: number })?.statusCode ||
      (err as { status?: number; code?: number })?.status ||
      (err as { code?: number })?.code ||
      0
  );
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
    if (
      (err as Error)?.name === "TimeoutError" ||
      (err as Error)?.name === "AbortError" ||
      /operation was aborted|timed out/i.test(rawMessage)
    ) {
      statusCode = 504;
      cleanMessage = "Upstream AI request timed out";
    } else if (/high demand|UNAVAILABLE|503/i.test(rawMessage)) statusCode = 503;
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

const DEFAULT_QUOTA_COOLDOWN_MS = 15 * 60_000;
const MAX_QUOTA_COOLDOWN_MS = 12 * 3600_000;
const modelQuotaCooldownUntil = new Map<string, number>();

function parseQuotaRetryMs(message: string): number {
  const match = /retry in\s+(?:(\d+)h)?(?:(\d+)m)?(?:(\d+(?:\.\d+)?)s)?/i.exec(message);
  if (match && (match[1] || match[2] || match[3])) {
    const hours = Number(match[1] || 0);
    const mins = Number(match[2] || 0);
    const secs = Number(match[3] || 0);
    const ms = Math.round((hours * 3600 + mins * 60 + secs) * 1000);
    if (ms > 0) {
      return Math.min(MAX_QUOTA_COOLDOWN_MS, Math.max(60_000, ms));
    }
  }
  return DEFAULT_QUOTA_COOLDOWN_MS;
}

function isQuotaOrMissingModelError(err: unknown): boolean {
  const { statusCode, statusText, cleanMessage } = parseUpstreamApiError(err);
  if (statusCode === 404 || /NOT_FOUND|not found for API version/i.test(cleanMessage)) {
    return true;
  }
  if (
    statusCode === 429 &&
    /quota|exceeded your current quota|plan and billing|limit:\s*0|free_tier/i.test(cleanMessage)
  ) {
    return true;
  }
  return /NOT_FOUND/i.test(statusText);
}

function isTransientUpstreamError(err: unknown): boolean {
  const { statusCode, statusText, cleanMessage } = parseUpstreamApiError(err);
  if ([404, 429, 500, 502, 503, 504].includes(statusCode)) return true;
  if (/UNAVAILABLE|RESOURCE_EXHAUSTED|INTERNAL|ABORTED|NOT_FOUND/i.test(statusText)) return true;
  if ((err as Error)?.name === "TimeoutError" || (err as Error)?.name === "AbortError") {
    return true;
  }
  return /high demand|temporarily unavailable|try again later|ECONNRESET|ETIMEDOUT|fetch failed|overloaded|timed out|aborted/i.test(
    cleanMessage
  );
}

function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function withGeminiRetry<T>(
  candidateModels: string[],
  fn: (modelName: string, signal: AbortSignal) => Promise<T>,
  canRetry: () => boolean = () => true,
  perAttemptTimeoutMs = 15_000
): Promise<T> {
  const deduped = Array.from(new Set(candidateModels.filter(Boolean)));
  const nowMs = Date.now();
  const healthyModels = deduped.filter((m) => (modelQuotaCooldownUntil.get(m) ?? 0) <= nowMs);

  if (healthyModels.length === 0 && deduped.length > 0) {
    const earliestReset = Math.min(
      ...deduped.map((m) => modelQuotaCooldownUntil.get(m) ?? nowMs + DEFAULT_QUOTA_COOLDOWN_MS)
    );
    const retryAfterMs = Math.max(5_000, earliestReset - nowMs);
    const err = new Error(
      "AI model quota cooldown active. Switching to fallback automatically."
    ) as Error & { statusCode?: number; retryAfterMs?: number; isQuotaCooldown?: boolean };
    err.statusCode = 429;
    err.retryAfterMs = retryAfterMs;
    err.isQuotaCooldown = true;
    throw err;
  }

  const delays = [200];
  let lastError: unknown;

  for (let mIdx = 0; mIdx < healthyModels.length; mIdx++) {
    const modelName = healthyModels[mIdx];
    const maxAttempts = mIdx === 0 && perAttemptTimeoutMs > 6000 ? 2 : 1;

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      try {
        return await fn(modelName, AbortSignal.timeout(perAttemptTimeoutMs));
      } catch (err) {
        lastError = err;
        if (!isTransientUpstreamError(err) || !canRetry()) {
          const parsed = parseUpstreamApiError(err);
          const cleanErr = new Error(parsed.cleanMessage) as Error & { statusCode?: number };
          cleanErr.statusCode = parsed.statusCode;
          throw cleanErr;
        }
        if (isQuotaOrMissingModelError(err)) {
          const parsed = parseUpstreamApiError(err);
          const cooldownMs = parseQuotaRetryMs(parsed.cleanMessage);
          modelQuotaCooldownUntil.set(modelName, Date.now() + cooldownMs);
          break;
        }
        if (attempt < maxAttempts - 1) {
          const jitter = Math.floor(Math.random() * 100);
          await sleepMs((delays[attempt] || 200) + jitter);
        }
      }
    }
  }

  const parsed = parseUpstreamApiError(lastError);
  const finalErr = new Error(parsed.cleanMessage) as Error & {
    statusCode?: number;
    retryAfterMs?: number;
    isQuotaCooldown?: boolean;
  };
  finalErr.statusCode = parsed.statusCode;
  if (isQuotaOrMissingModelError(lastError)) {
    finalErr.isQuotaCooldown = true;
    finalErr.retryAfterMs = parseQuotaRetryMs(parsed.cleanMessage);
  }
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
        ? [
            "gemini-4-hydrogen",
            "gemini-3.1-flash-lite-preview",
            "gemini-flash-lite-latest",
            "gemini-3.1-flash-lite",
            "gemini-3-flash-preview",
          ]
        : [resolvedModel];

    const result = await withGeminiRetry(candidates, (candidateModel, abortSignal) =>
      ai.models.generateContent({
        model: candidateModel,
        contents,
        config: {
          abortSignal,
          ...(systemInstruction ? { systemInstruction } : {}),
        },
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
        ? [
            "gemini-4-hydrogen",
            "gemini-3.1-flash-lite-preview",
            "gemini-flash-lite-latest",
            "gemini-3.1-flash-lite",
            "gemini-3-flash-preview",
          ]
        : [resolvedModel];

    await withGeminiRetry(
      candidates,
      async (candidateModel, abortSignal) => {
        const stream = await ai.models.generateContentStream({
          model: candidateModel,
          contents,
          config: {
            abortSignal,
            ...(systemInstruction ? { systemInstruction } : {}),
          },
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

const workspaceContextSchema = z
  .object({
    activeTab: z
      .enum([
        "work",
        "chat",
        "agents",
        "tasks",
        "council",
        "memory",
        "workflows",
        "business",
        "pricing",
        "admin",
        "spectacle",
      ])
      .default("chat"),
    isSplit: z.boolean().optional(),
    activePaneId: z.enum(["A", "B"]).optional(),
    draftPrompt: z.string().max(4000).optional(),
  })
  .optional();

const chatSchema = z.object({
  prompt: z.string().min(1).max(30_000),
  provider: z.enum(["gemini", "openai", "anthropic", "ollama"]).default("gemini"),
  model: z.string().max(120).optional(),
  conversationId: z.string().uuid().optional(),
  voiceMode: z.boolean().optional(),
  workspaceContext: workspaceContextSchema,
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
      db.prepare("INSERT INTO organizations (id, name, plan, created_at) VALUES (?, ?, ?, ?)").run(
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
    issuePersistentSession(req, res, userId, organizationId);
    const token = jwt.sign({ sub: userId }, jwtSecret, {
      expiresIn: "7d",
      issuer: "artex-ai",
    });
    res.status(201).json({
      token,
      user: { id: userId, email: normalizedEmail, role: "owner" },
      organization: { id: organizationId, name: data.organization.trim(), plan: data.plan },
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

    const org = db
      .prepare("SELECT id, name, plan FROM organizations WHERE id = ?")
      .get(user.organization_id) as { id: string; name: string; plan: string } | undefined;

    issuePersistentSession(req, res, user.id, user.organization_id);
    const token = jwt.sign({ sub: user.id }, jwtSecret, {
      expiresIn: "7d",
      issuer: "artex-ai",
    });
    audit(user.organization_id, user.id, "account.login");
    res.json({
      token,
      user: { id: user.id, email: user.email, role: user.role },
      organization: org || null,
    });
  })
);

app.get("/api/v1/auth/me", auth, (req: AuthedRequest, res) => {
  const org = db
    .prepare("SELECT id, name, plan FROM organizations WHERE id = ?")
    .get(orgId(req)) as { id: string; name: string; plan: string } | undefined;
  const freshToken = jwt.sign({ sub: req.user!.id }, jwtSecret, {
    expiresIn: "7d",
    issuer: "artex-ai",
  });
  res.json({
    token: freshToken,
    user: {
      id: req.user!.id,
      email: req.user!.email,
      role: req.user!.role,
    },
    organization: org || null,
  });
});

app.post("/api/v1/auth/logout", (req: Request, res: Response) => {
  clearPersistentSession(req, res);
  res.status(204).end();
});

function getFirebaseProjectIdFromConfig(): string | undefined {
  try {
    const cfgPath = path.resolve("firebase-applet-config.json");
    if (fs.existsSync(cfgPath)) {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, "utf8")) as { projectId?: string };
      if (parsed?.projectId) return parsed.projectId;
    }
  } catch {
    // Fallback to environment variables
  }
  return process.env.GOOGLE_CLOUD_PROJECT || process.env.GCLOUD_PROJECT || undefined;
}

function getAdminAuthInstance() {
  if (getFirebaseAdminApps().length === 0) {
    const projectId = getFirebaseProjectIdFromConfig();
    initializeFirebaseAdminApp(projectId ? { projectId } : {});
  }
  return getFirebaseAdminAuth();
}

app.post(
  "/api/v1/auth/firebase",
  asyncRoute(async (req, res) => {
    const data = z
      .object({
        idToken: z.string().min(20).max(8000),
        organization: z.string().min(1).max(100).optional(),
        plan: z
          .enum([
            "free",
            "core-essential",
            "core-integrations",
            "core-enterprise",
            "api-only",
            "white-label",
          ])
          .optional(),
      })
      .parse(req.body);

    let decoded;
    try {
      decoded = await getAdminAuthInstance().verifyIdToken(data.idToken);
    } catch {
      res.status(401).json({ error: "Invalid Firebase authentication token" });
      return;
    }

    const normalizedEmail = (decoded.email || "").trim().toLowerCase();
    if (!normalizedEmail || decoded.email_verified !== true) {
      res.status(403).json({ error: "A verified Google email address is required" });
      return;
    }

    let user = db
      .prepare("SELECT id, organization_id, email, role FROM users WHERE email = ?")
      .get(normalizedEmail) as AuthenticatedUser | undefined;

    if (!user) {
      const userId = uid();
      const organizationId = uid();
      const orgName =
        data.organization?.trim() ||
        (typeof decoded.name === "string" && decoded.name.trim()) ||
        normalizedEmail.split("@")[0] ||
        "ARTEX Workspace";
      const chosenPlan = data.plan || "core-essential";
      const randomPasswordHash = await bcrypt.hash(crypto.randomBytes(32).toString("hex"), 10);

      const createTx = db.transaction(() => {
        db.prepare("INSERT INTO organizations (id, name, plan, created_at) VALUES (?, ?, ?, ?)").run(
          organizationId,
          orgName.slice(0, 100),
          chosenPlan,
          now()
        );
        db.prepare("INSERT INTO users VALUES (?, ?, ?, ?, 'owner', ?)").run(
          userId,
          organizationId,
          normalizedEmail,
          randomPasswordHash,
          now()
        );
      });
      createTx();
      user = {
        id: userId,
        organization_id: organizationId,
        email: normalizedEmail,
        role: "owner",
      };
      audit(organizationId, userId, "account.firebase_registered", {
        firebaseUid: decoded.uid,
      });
    } else {
      audit(user.organization_id, user.id, "account.firebase_login", {
        firebaseUid: decoded.uid,
      });
    }

    const org = db
      .prepare("SELECT id, name, plan FROM organizations WHERE id = ?")
      .get(user.organization_id) as { id: string; name: string; plan: string } | undefined;

    issuePersistentSession(req, res, user.id, user.organization_id);
    const token = jwt.sign({ sub: user.id }, jwtSecret, {
      expiresIn: "7d",
      issuer: "artex-ai",
    });

    res.json({
      token,
      user: { id: user.id, email: user.email, role: user.role },
      organization: org || null,
    });
  })
);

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
    let model = data.model?.trim() || DEFAULT_MODELS[provider];
    let answer = "";
    let actions: WorkspaceAction[] = [];

    if (provider === "gemini") {
      const result = await runGeminiWorkspaceAgentTurn({
        ai: getGeminiClient(),
        withGeminiRetry: (candidates, fn) =>
          withGeminiRetry(
            candidates,
            fn,
            () => true,
            data.voiceMode ? 7_500 : 15_000
          ),
        db,
        organizationId: orgId(req),
        userId: req.user!.id,
        userRole: req.user!.role,
        model,
        voiceMode: data.voiceMode,
        prompt: data.prompt,
        history,
        clientContext: data.workspaceContext as WorkspaceClientContext | undefined,
        runTaskFn: runTask,
        generateFn: generate,
        auditFn: audit,
        uidFn: uid,
        nowFn: now,
      });
      answer = result.answer;
      actions = result.actions;
      model = result.usedModel;
    } else {
      const workspaceSnapshot = buildWorkspaceSnapshotText(
        db,
        orgId(req),
        req.user!.id,
        data.workspaceContext as WorkspaceClientContext | undefined
      );
      answer = await generate({
        provider,
        model,
        prompt: data.prompt,
        history,
        systemInstruction: workspaceSnapshot,
      });
    }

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
      actionsCount: actions.length,
    });
    res.json({ conversationId: conversation.id, provider, model, answer, actions });
  })
);

app.get("/api/v1/conversations", auth, (req: AuthedRequest, res) => {
  const rows = db
    .prepare(
      `SELECT c.id, c.title, c.created_at,
              (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id) AS message_count,
              (SELECT substr(content, 1, 120) FROM messages m WHERE m.conversation_id = c.id ORDER BY created_at DESC LIMIT 1) AS last_message_preview
       FROM conversations c
       WHERE c.organization_id = ? AND c.user_id = ?
       ORDER BY c.created_at DESC LIMIT 100`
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
  const convId = String(conversation.id);
  const messages = db
    .prepare(
      "SELECT id, role, content, provider, model, created_at FROM messages WHERE conversation_id = ? ORDER BY created_at"
    )
    .all(convId);
  const documents = (
    db
      .prepare(
        `SELECT id, conversation_id, filename, mime_type, size_bytes,
                CASE WHEN text_content IS NOT NULL THEN 1 ELSE 0 END AS has_text,
                SUBSTR(COALESCE(text_content, ''), 1, 220) AS preview_text,
                created_at
         FROM documents
         WHERE organization_id = ? AND user_id = ? AND conversation_id = ?
         ORDER BY created_at DESC LIMIT 50`
      )
      .all(orgId(req), req.user!.id, convId) as Array<Record<string, unknown>>
  ).map((r) => ({
    id: r.id,
    conversationId: r.conversation_id,
    filename: r.filename,
    mimeType: r.mime_type,
    sizeBytes: r.size_bytes,
    hasText: Boolean(r.has_text),
    previewText: r.preview_text,
    createdAt: r.created_at,
  }));
  const pipelineRuns = db
    .prepare(
      "SELECT id, pipeline_id, plugin_ids_json, status, stages_json, final_output, created_at FROM pipeline_runs WHERE organization_id = ? AND user_id = ? AND conversation_id = ? ORDER BY created_at DESC LIMIT 10"
    )
    .all(orgId(req), req.user!.id, convId);
  res.json({ ...conversation, messages, documents, pipelineRuns });
});

app.delete("/api/v1/conversations/:id", auth, (req: AuthedRequest, res) => {
  const conv = db
    .prepare(
      "SELECT id FROM conversations WHERE id = ? AND organization_id = ? AND user_id = ?"
    )
    .get(req.params.id, orgId(req), req.user!.id) as { id: string } | undefined;
  if (!conv) {
    res.status(404).json({ error: "Conversation not found" });
    return;
  }
  const removeTx = db.transaction(() => {
    db.prepare("UPDATE documents SET conversation_id = NULL WHERE conversation_id = ?").run(conv.id);
    db.prepare("UPDATE pipeline_runs SET conversation_id = NULL WHERE conversation_id = ?").run(conv.id);
    db.prepare("DELETE FROM messages WHERE conversation_id = ?").run(conv.id);
    db.prepare("DELETE FROM conversations WHERE id = ?").run(conv.id);
  });
  removeTx();
  audit(orgId(req), req.user!.id, "conversation.deleted", { conversationId: conv.id });
  res.status(204).end();
});

app.post("/api/v1/conversations/record-local-turn", auth, (req: AuthedRequest, res) => {
  const data = z
    .object({
      conversationId: z.string().uuid().optional(),
      prompt: z.string().min(1).max(30_000),
      answer: z.string().min(1).max(100_000),
      provider: z.enum(["ollama"]).default("ollama"),
      model: z.string().min(1).max(120).default("llama3.2:3b"),
      documentIds: z.array(z.string().uuid()).max(6).optional().default([]),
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

  const attachedNames: string[] = [];
  for (const docId of data.documentIds) {
    const doc = db
      .prepare(
        "SELECT id, filename FROM documents WHERE id = ? AND organization_id = ? AND user_id = ?"
      )
      .get(docId, org, userId) as { id: string; filename: string } | undefined;
    if (doc) {
      attachedNames.push(doc.filename);
      db.prepare("UPDATE documents SET conversation_id = COALESCE(conversation_id, ?) WHERE id = ?").run(
        conversationId,
        doc.id
      );
    }
  }

  const attachmentNote =
    attachedNames.length > 0 ? `\n\n[Attached documents: ${attachedNames.join(", ")}]` : "";

  const writeTx = db.transaction(() => {
    const t0 = now();
    db.prepare("INSERT INTO messages VALUES (?, ?, ?, ?, ?, ?, ?)").run(
      uid(),
      conversationId!,
      "user",
      `${data.prompt}${attachmentNote}`,
      data.provider,
      data.model,
      t0
    );
    db.prepare("INSERT INTO messages VALUES (?, ?, ?, ?, ?, ?, ?)").run(
      uid(),
      conversationId!,
      "assistant",
      data.answer,
      data.provider,
      data.model,
      now()
    );
    db.prepare("INSERT INTO usage VALUES (?, ?, ?, ?, ?, ?, ?, ?)").run(
      uid(),
      org,
      userId,
      data.provider,
      data.model,
      data.prompt.length,
      data.answer.length,
      now()
    );
  });
  writeTx();

  audit(org, userId, "conversation.local_turn_recorded", {
    conversationId,
    provider: data.provider,
    model: data.model,
  });

  res.status(201).json({
    conversationId,
    provider: data.provider,
    model: data.model,
  });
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
      role: z.string().min(2).max(2000),
      provider: z.enum(["gemini", "openai", "anthropic", "ollama"]),
      model: z.string().min(1).max(120),
      pluginIds: z.array(z.enum(PLUGIN_IDS)).max(45).optional().default([]),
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
      role: z.string().min(2).max(2000).optional(),
      provider: z.enum(["gemini", "openai", "anthropic", "ollama"]).optional(),
      model: z.string().min(1).max(120).optional(),
      pluginIds: z.array(z.enum(PLUGIN_IDS)).max(45).optional(),
    })
    .parse(req.body);
  const agent = db
    .prepare("SELECT * FROM agents WHERE id = ? AND organization_id = ?")
    .get(req.params.id, orgId(req)) as
    | {
        id: string;
        enabled: number;
        name: string;
        role: string;
        provider: string;
        model: string;
        plugin_ids: string;
      }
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
    "UPDATE agents SET enabled = ?, name = ?, role = ?, provider = ?, model = ?, plugin_ids = ? WHERE id = ? AND organization_id = ?"
  ).run(
    data.enabled === undefined ? agent.enabled : Number(data.enabled),
    data.name?.trim() || agent.name,
    data.role?.trim() || agent.role,
    data.provider || agent.provider,
    data.model?.trim() || agent.model,
    nextPluginIds,
    agent.id,
    orgId(req)
  );
  audit(orgId(req), req.user!.id, "agent.updated", { agentId: agent.id });
  const updated = db.prepare("SELECT * FROM agents WHERE id = ?").get(agent.id) as Record<
    string,
    unknown
  >;
  res.json(serializeAgentRow(updated));
});

app.delete("/api/v1/agents/:id", auth, owner, (req: AuthedRequest, res) => {
  const agent = db
    .prepare("SELECT id, name FROM agents WHERE id = ? AND organization_id = ?")
    .get(req.params.id, orgId(req)) as { id: string; name: string } | undefined;
  if (!agent) {
    res.status(404).json({ error: "Agent not found" });
    return;
  }
  const removeTx = db.transaction(() => {
    db.prepare("UPDATE tasks SET agent_id = NULL WHERE agent_id = ? AND organization_id = ?").run(
      agent.id,
      orgId(req)
    );
    db.prepare(
      "UPDATE pipeline_runs SET agent_id = NULL WHERE agent_id = ? AND organization_id = ?"
    ).run(agent.id, orgId(req));
    db.prepare("DELETE FROM agents WHERE id = ? AND organization_id = ?").run(
      agent.id,
      orgId(req)
    );
  });
  removeTx();
  audit(orgId(req), req.user!.id, "agent.deleted", { agentId: agent.id, name: agent.name });
  res.status(204).end();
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

app.delete("/api/v1/tasks/:id", auth, (req: AuthedRequest, res) => {
  const task = db
    .prepare("SELECT id FROM tasks WHERE id = ? AND organization_id = ?")
    .get(req.params.id, orgId(req)) as { id: string } | undefined;
  if (!task) {
    res.status(404).json({ error: "Task not found" });
    return;
  }
  const removeTx = db.transaction(() => {
    db.prepare("DELETE FROM task_events WHERE task_id = ?").run(task.id);
    db.prepare("DELETE FROM tasks WHERE id = ?").run(task.id);
  });
  removeTx();
  audit(orgId(req), req.user!.id, "task.deleted", { taskId: task.id });
  res.status(204).end();
});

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
        pluginIds: z.array(z.enum(PLUGIN_IDS)).max(45).optional().default([]),
        agentId: z.string().uuid().optional(),
        conversationId: z.string().uuid().optional(),
        documentIds: z.array(z.string().uuid()).max(6).optional().default([]),
        provider: z.enum(["gemini", "openai", "anthropic", "ollama"]).default("gemini"),
        model: z.string().max(120).optional(),
        locale: z.enum(["en", "he"]).default("en"),
        voiceMode: z.boolean().optional(),
        workspaceContext: workspaceContextSchema,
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

    const isConversationalWorkspaceTurn =
      data.pipelineId === "auto-adaptive" &&
      data.pluginIds.length === 0 &&
      documents.length === 0 &&
      !/\b(api|endpoint|swagger|openapi|graphql|rest|spa|bola|idor|bfla|jwt|oauth|ssrf|subdomain|recon|bbot|audit|source|sink|ghidra|decompile|assembly|patch|diff|cve|playwright|browser|dom|rea|scopesentry|third[- ]?party|supply[- ]?chain|sha256)\b/i.test(
        data.prompt
      );

    const resolvedStages = resolvePipelineStages(data.pipelineId as PipelineId, activePlugins);
    const stages = isConversationalWorkspaceTurn ? [resolvedStages[0]] : resolvedStages;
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

    const pluginSystemInstruction = buildPluginSystemInstruction(activePlugins, {
      agentName: selectedAgent?.name,
      agentRole: selectedAgent?.role,
      locale: data.locale,
    });
    const workspaceSnapshot = buildWorkspaceSnapshotText(
      db,
      org,
      userId,
      data.workspaceContext as WorkspaceClientContext | undefined
    );
    const systemInstruction = `${pluginSystemInstruction}\n\n${workspaceSnapshot}`;
    const docTextContext = buildDocumentPromptText(documents);
    const inlineParts = provider === "gemini" ? buildGeminiInlineParts(documents) : [];

    const stageOutputs: Array<{ title: string; pluginId: PluginId; output: string }> = [];
    const collectedActions: WorkspaceAction[] = [];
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
        const stagePrompt = isConversationalWorkspaceTurn
          ? `${data.prompt}${docTextContext}`
          : [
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

        let stageText = "";
        if (provider === "gemini" && idx === 0) {
          const toolTurn = await runGeminiWorkspaceAgentTurn({
            ai: getGeminiClient(),
            withGeminiRetry: (candidates, fn) =>
              withGeminiRetry(
                candidates,
                fn,
                () => true,
                data.voiceMode ? 7_500 : 15_000
              ),
            db,
            organizationId: org,
            userId,
            userRole: req.user!.role,
            model,
            voiceMode: data.voiceMode,
            prompt: stagePrompt,
            history,
            systemInstruction,
            inlineParts,
            clientContext: data.workspaceContext as WorkspaceClientContext | undefined,
            runTaskFn: runTask,
            generateFn: generate,
            auditFn: audit,
            uidFn: uid,
            nowFn: now,
          });
          stageText = toolTurn.answer;
          collectedActions.push(...toolTurn.actions);
          stageState.output = stageText;
          emit({
            type: "stage:chunk",
            runId,
            stageId: stage.id,
            delta: stageText,
          });
        } else {
          stageText = await generateStream({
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
        }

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
        actionsCount: collectedActions.length,
      });

      if (collectedActions.length > 0) {
        emit({
          type: "workspace:actions",
          actions: collectedActions,
        });
      }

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

    let usedTranscribeModel = "gemini-3.1-flash-lite-preview";
    const response = await withGeminiRetry(
      [
        "gemini-3.1-flash-lite-preview",
        "gemini-flash-lite-latest",
        "gemini-3.1-flash-lite",
        "gemini-3.5-transcribe",
        "gemini-4-hydrogen",
      ],
      (candidateModel, abortSignal) => {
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
          config: {
            abortSignal,
          },
        });
      },
      () => true,
      12_000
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

function wrapPcmAsWavIfNeeded(
  base64Audio: string,
  rawMimeType: string
): { base64Audio: string; mimeType: string } {
  const normalizedMime = rawMimeType.toLowerCase();
  if (!normalizedMime.includes("l16") && !normalizedMime.includes("pcm")) {
    return { base64Audio, mimeType: rawMimeType };
  }

  const pcmBuf = Buffer.from(base64Audio, "base64");
  if (pcmBuf.length >= 4 && pcmBuf.subarray(0, 4).toString("ascii") === "RIFF") {
    return { base64Audio, mimeType: "audio/wav" };
  }

  const rateMatch = /rate=(\d+)/i.exec(rawMimeType);
  const sampleRate = rateMatch ? Math.max(8000, Math.min(96000, Number(rateMatch[1]))) : 24000;
  const numChannels = 1;
  const bitsPerSample = 16;
  const byteRate = sampleRate * numChannels * (bitsPerSample / 8);
  const blockAlign = numChannels * (bitsPerSample / 8);
  const wavHeader = Buffer.alloc(44);

  wavHeader.write("RIFF", 0);
  wavHeader.writeUInt32LE(36 + pcmBuf.length, 4);
  wavHeader.write("WAVE", 8);
  wavHeader.write("fmt ", 12);
  wavHeader.writeUInt32LE(16, 16);
  wavHeader.writeUInt16LE(1, 20);
  wavHeader.writeUInt16LE(numChannels, 22);
  wavHeader.writeUInt32LE(sampleRate, 24);
  wavHeader.writeUInt32LE(byteRate, 28);
  wavHeader.writeUInt16LE(blockAlign, 32);
  wavHeader.writeUInt16LE(bitsPerSample, 34);
  wavHeader.write("data", 36);
  wavHeader.writeUInt32LE(pcmBuf.length, 40);

  return {
    base64Audio: Buffer.concat([wavHeader, pcmBuf]).toString("base64"),
    mimeType: "audio/wav",
  };
}

let ttsQuotaBlockedUntil = 0;
let lastTtsQuotaWarnAt = 0;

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

    const nowMs = Date.now();
    if (nowMs < ttsQuotaBlockedUntil) {
      res.json({
        audioBase64: null,
        mimeType: null,
        voiceName: data.voiceName,
        fallback: "browser",
        reason: "tts_quota_exhausted",
        retryAfterMs: ttsQuotaBlockedUntil - nowMs,
      });
      return;
    }

    const ttsAi = getTtsGeminiClient();
    const ttsCandidates = [
      "gemini-2.5-flash-preview-tts",
      "gemini-2.5-pro-preview-tts",
      "gemini-3.8-flash-lite-tts",
      "gemini-3.1-flash-tts-preview",
      "gemini-3.8-flash-tts",
    ];

    let usedTtsModel = "gemini-2.5-flash-preview-tts";
    let response;
    try {
      response = await withGeminiRetry(
        ttsCandidates,
        (candidateModel, abortSignal) => {
          usedTtsModel = candidateModel;
          return ttsAi.models.generateContent({
            model: candidateModel,
            contents: [
              {
                role: "user",
                parts: [{ text: spokenText }],
              },
            ],
            config: {
              abortSignal,
              responseModalities: ["AUDIO"],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName: data.voiceName },
                },
              },
            },
          });
        },
        () => true,
        6_500
      );
    } catch (err) {
      const parsed = parseUpstreamApiError(err);
      const retryAfterMs =
        (err as { retryAfterMs?: number })?.retryAfterMs ||
        (parsed.statusCode === 429 ? DEFAULT_QUOTA_COOLDOWN_MS : 120_000);
      if (parsed.statusCode === 429 || parsed.statusCode === 503 || parsed.statusCode === 504) {
        ttsQuotaBlockedUntil = Date.now() + Math.min(retryAfterMs, MAX_QUOTA_COOLDOWN_MS);
        if (Date.now() - lastTtsQuotaWarnAt > 300_000) {
          lastTtsQuotaWarnAt = Date.now();
          console.warn(
            JSON.stringify({
              level: "warn",
              statusCode: parsed.statusCode,
              message: "Cloud TTS unavailable or quota exhausted; using browser speech fallback.",
              retryAfterMs,
              path: req.path,
              time: now(),
            })
          );
        }
        res.json({
          audioBase64: null,
          mimeType: null,
          voiceName: data.voiceName,
          fallback: "browser",
          reason: "tts_quota_exhausted",
          retryAfterMs,
        });
        return;
      }
      throw err;
    }

    const audioPart = response.candidates?.[0]?.content?.parts?.find(
      (part) => Boolean(part.inlineData?.data)
    );
    const rawBase64Audio = audioPart?.inlineData?.data;
    const rawMimeType = audioPart?.inlineData?.mimeType || "audio/wav";

    if (!rawBase64Audio) {
      res.json({
        audioBase64: null,
        mimeType: null,
        voiceName: data.voiceName,
        fallback: "browser",
        reason: "empty_tts_audio",
        retryAfterMs: 60_000,
      });
      return;
    }

    const { base64Audio, mimeType } = wrapPcmAsWavIfNeeded(rawBase64Audio, rawMimeType);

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

app.delete("/api/v1/workflows/:id", auth, owner, (req: AuthedRequest, res) => {
  const workflow = db
    .prepare("SELECT id FROM workflows WHERE id = ? AND organization_id = ?")
    .get(req.params.id, orgId(req)) as { id: string } | undefined;
  if (!workflow) {
    res.status(404).json({ error: "Workflow not found" });
    return;
  }
  const removeTx = db.transaction(() => {
    db.prepare("DELETE FROM workflow_runs WHERE workflow_id = ?").run(workflow.id);
    db.prepare("DELETE FROM workflows WHERE id = ?").run(workflow.id);
  });
  removeTx();
  audit(orgId(req), req.user!.id, "workflow.deleted", { workflowId: workflow.id });
  res.status(204).end();
});

app.get("/api/v1/analytics/usage", auth, (req: AuthedRequest, res) => {
  res.json(
    db
      .prepare(
        `SELECT provider, model, COUNT(*) AS requests,
          SUM(input_chars) AS input_characters, SUM(output_chars) AS output_characters,
          CAST(SUM((input_chars + 3) / 4) AS INTEGER) AS estimated_input_tokens,
          CAST(SUM((output_chars + 3) / 4) AS INTEGER) AS estimated_output_tokens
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
      .prepare("SELECT id, name, plan, brand_voice, created_at FROM organizations WHERE id = ?")
      .get(org),
  });
});

app.get("/api/v1/admin/brand-voice", auth, (req: AuthedRequest, res) => {
  const row = db
    .prepare("SELECT brand_voice FROM organizations WHERE id = ?")
    .get(orgId(req)) as { brand_voice?: string } | undefined;
  res.json({ brandVoice: row?.brand_voice || "" });
});

app.patch("/api/v1/admin/brand-voice", auth, owner, (req: AuthedRequest, res) => {
  const data = z
    .object({
      brandVoice: z.string().max(4000),
    })
    .parse(req.body);
  const cleaned = data.brandVoice.trim();
  const org = orgId(req);
  db.prepare("UPDATE organizations SET brand_voice = ? WHERE id = ?").run(cleaned, org);
  audit(org, req.user!.id, "brand_voice.updated", { length: cleaned.length });
  res.json({ brandVoice: cleaned });
});

app.get("/api/v1/workspace/backup/export", auth, (req: AuthedRequest, res) => {
  const org = orgId(req);
  const userId = req.user!.id;

  const orgRow = db
    .prepare("SELECT name, plan, brand_voice FROM organizations WHERE id = ?")
    .get(org) as { name: string; plan: string; brand_voice?: string } | undefined;

  const agentRows = db
    .prepare(
      "SELECT id, name, role, provider, model, plugin_ids, enabled, created_at FROM agents WHERE organization_id = ? ORDER BY created_at DESC LIMIT 200"
    )
    .all(org) as Array<{
    id: string;
    name: string;
    role: string;
    provider: string;
    model: string;
    plugin_ids: string;
    enabled: number;
    created_at: string;
  }>;

  const memoryRows = db
    .prepare(
      "SELECT id, scope, content, metadata, created_at FROM memories WHERE organization_id = ? AND (scope = 'shared' OR user_id = ?) ORDER BY created_at DESC LIMIT 200"
    )
    .all(org, userId) as Array<{
    id: string;
    scope: string;
    content: string;
    metadata: string;
    created_at: string;
  }>;

  const workflowRows = db
    .prepare(
      "SELECT id, name, definition, enabled, created_at FROM workflows WHERE organization_id = ? ORDER BY created_at DESC LIMIT 100"
    )
    .all(org) as Array<{
    id: string;
    name: string;
    definition: string;
    enabled: number;
    created_at: string;
  }>;

  const taskRows = db
    .prepare(
      "SELECT id, agent_id, title, description, status, result, error, created_at, updated_at FROM tasks WHERE organization_id = ? ORDER BY created_at DESC LIMIT 200"
    )
    .all(org) as Array<{
    id: string;
    agent_id: string | null;
    title: string;
    description: string;
    status: string;
    result: string | null;
    error: string | null;
    created_at: string;
    updated_at: string;
  }>;

  const convRows = db
    .prepare(
      "SELECT id, title, created_at FROM conversations WHERE organization_id = ? AND user_id = ? ORDER BY created_at DESC LIMIT 100"
    )
    .all(org, userId) as Array<{
    id: string;
    title: string;
    created_at: string;
  }>;

  const msgStmt = db.prepare(
    "SELECT id, conversation_id, role, content, provider, model, created_at FROM messages WHERE conversation_id = ? ORDER BY created_at ASC LIMIT 200"
  );

  const conversations = convRows.map((c) => {
    const msgs = msgStmt.all(c.id) as Array<{
      id: string;
      conversation_id: string;
      role: string;
      content: string;
      provider: string | null;
      model: string | null;
      created_at: string;
    }>;
    return {
      id: c.id,
      title: c.title,
      createdAt: c.created_at,
      messages: msgs.map((m) => ({
        id: m.id,
        conversationId: m.conversation_id,
        role: m.role,
        content: m.content,
        provider: m.provider || "gemini",
        model: m.model || "",
        createdAt: m.created_at,
      })),
    };
  });

  const docRows = db
    .prepare(
      "SELECT id, conversation_id, filename, mime_type, size_bytes, COALESCE(text_content, '') AS text_content, created_at FROM documents WHERE organization_id = ? AND user_id = ? ORDER BY created_at DESC LIMIT 100"
    )
    .all(org, userId) as Array<{
    id: string;
    conversation_id: string | null;
    filename: string;
    mime_type: string;
    size_bytes: number;
    text_content: string;
    created_at: string;
  }>;

  const engagementRows = db
    .prepare(
      "SELECT id, client_name, ghl_contact_id, ghl_opportunity_id, scope, contract_value, currency, status, plugin_ids_json, notes, created_at, updated_at FROM business_engagements WHERE organization_id = ? ORDER BY created_at DESC LIMIT 100"
    )
    .all(org) as Array<{
    id: string;
    client_name: string;
    ghl_contact_id: string;
    ghl_opportunity_id: string;
    scope: string;
    contract_value: number;
    currency: string;
    status: string;
    plugin_ids_json: string;
    notes: string;
    created_at: string;
    updated_at: string;
  }>;

  const findingRows = db
    .prepare(
      "SELECT id, engagement_id, title, severity, cvss_score, asset, evidence, remediation, status, created_at, updated_at FROM engagement_findings WHERE organization_id = ? ORDER BY created_at DESC LIMIT 300"
    )
    .all(org) as Array<{
    id: string;
    engagement_id: string;
    title: string;
    severity: string;
    cvss_score: number;
    asset: string;
    evidence: string;
    remediation: string;
    status: string;
    created_at: string;
    updated_at: string;
  }>;

  const invoiceRows = db
    .prepare(
      "SELECT id, engagement_id, client_name, client_email, title, amount, currency, status, provider, external_ref, payment_url, due_date, paid_at, created_at, updated_at FROM business_invoices WHERE organization_id = ? ORDER BY created_at DESC LIMIT 200"
    )
    .all(org) as Array<Record<string, unknown>>;

  const subscriptionRows = db
    .prepare(
      "SELECT id, engagement_id, client_name, client_email, plan_name, amount, currency, interval_unit, status, provider, external_ref, checkout_url, next_billing_date, created_at, updated_at FROM business_subscriptions WHERE organization_id = ? ORDER BY created_at DESC LIMIT 200"
    )
    .all(org) as Array<Record<string, unknown>>;

  const contractRows = db
    .prepare(
      "SELECT id, engagement_id, client_name, client_email, contract_type, title, terms_markdown, contract_value, currency, status, signer_name, signer_email, signed_at, signature_hash, created_at, updated_at FROM business_contracts WHERE organization_id = ? ORDER BY created_at DESC LIMIT 200"
    )
    .all(org) as Array<Record<string, unknown>>;

  const scheduledJobRows = db
    .prepare(
      "SELECT id, name, action_type, target_id, payload_json, interval_minutes, enabled, last_run_at, next_run_at, last_status, last_summary, created_at, updated_at FROM scheduled_jobs WHERE organization_id = ? ORDER BY created_at DESC LIMIT 100"
    )
    .all(org) as Array<Record<string, unknown>>;

  res.json({
    version: 1,
    exportedAt: now(),
    organization: {
      name: orgRow?.name || "ARTEX Workspace",
      plan: orgRow?.plan || "free",
      brandVoice: orgRow?.brand_voice || "",
    },
    agents: agentRows.map((a) => ({
      id: a.id,
      name: a.name,
      role: a.role,
      provider: a.provider,
      model: a.model,
      pluginIds: parsePluginIdsColumn(a.plugin_ids),
      enabled: a.enabled === 1,
      createdAt: a.created_at,
    })),
    memories: memoryRows.map((m) => {
      let parsedMeta: Record<string, unknown> = {};
      try {
        const obj = JSON.parse(m.metadata || "{}");
        if (obj && typeof obj === "object" && !Array.isArray(obj)) {
          parsedMeta = obj as Record<string, unknown>;
        }
      } catch {
        parsedMeta = {};
      }
      return {
        id: m.id,
        scope: m.scope === "shared" ? "shared" : "private",
        content: m.content,
        metadata: parsedMeta,
        createdAt: m.created_at,
      };
    }),
    workflows: workflowRows.map((w) => {
      let parsedSteps: unknown[] = [];
      try {
        const arr = JSON.parse(w.definition || "[]");
        if (Array.isArray(arr)) parsedSteps = arr;
      } catch {
        parsedSteps = [];
      }
      return {
        id: w.id,
        name: w.name,
        steps: parsedSteps,
        enabled: w.enabled === 1,
        createdAt: w.created_at,
      };
    }),
    tasks: taskRows.map((t) => ({
      id: t.id,
      agentId: t.agent_id || "",
      title: t.title,
      description: t.description,
      status: t.status,
      result: t.result || "",
      error: t.error || "",
      createdAt: t.created_at,
      updatedAt: t.updated_at,
    })),
    conversations,
    documents: docRows.map((d) => ({
      id: d.id,
      conversationId: d.conversation_id || "",
      filename: d.filename,
      mimeType: d.mime_type,
      sizeBytes: d.size_bytes,
      textContent: d.text_content,
      createdAt: d.created_at,
    })),
    engagements: engagementRows.map((e) => ({
      id: e.id,
      clientName: e.client_name,
      ghlContactId: e.ghl_contact_id,
      ghlOpportunityId: e.ghl_opportunity_id,
      scope: e.scope,
      contractValue: e.contract_value,
      currency: e.currency,
      status: e.status,
      pluginIds: parsePluginIdsColumn(e.plugin_ids_json),
      notes: e.notes,
      createdAt: e.created_at,
      updatedAt: e.updated_at,
    })),
    findings: findingRows.map((f) => ({
      id: f.id,
      engagementId: f.engagement_id,
      title: f.title,
      severity: f.severity,
      cvssScore: f.cvss_score,
      asset: f.asset,
      evidence: f.evidence,
      remediation: f.remediation,
      status: f.status,
      createdAt: f.created_at,
      updatedAt: f.updated_at,
    })),
    invoices: invoiceRows.map((inv) => ({
      id: inv.id,
      engagementId: inv.engagement_id,
      clientName: inv.client_name,
      clientEmail: inv.client_email,
      title: inv.title,
      amount: Number(inv.amount || 0),
      currency: inv.currency,
      status: inv.status,
      provider: inv.provider,
      externalRef: inv.external_ref,
      paymentUrl: inv.payment_url,
      dueDate: inv.due_date,
      paidAt: inv.paid_at,
      createdAt: inv.created_at,
      updatedAt: inv.updated_at,
    })),
    subscriptions: subscriptionRows.map((sub) => ({
      id: sub.id,
      engagementId: sub.engagement_id,
      clientName: sub.client_name,
      clientEmail: sub.client_email,
      planName: sub.plan_name,
      amount: Number(sub.amount || 0),
      currency: sub.currency,
      intervalUnit: sub.interval_unit,
      status: sub.status,
      provider: sub.provider,
      externalRef: sub.external_ref,
      checkoutUrl: sub.checkout_url,
      nextBillingDate: sub.next_billing_date,
      createdAt: sub.created_at,
      updatedAt: sub.updated_at,
    })),
    contracts: contractRows.map((c) => ({
      id: c.id,
      engagementId: c.engagement_id,
      clientName: c.client_name,
      clientEmail: c.client_email,
      contractType: c.contract_type,
      title: c.title,
      termsMarkdown: c.terms_markdown,
      contractValue: Number(c.contract_value || 0),
      currency: c.currency,
      status: c.status,
      signerName: c.signer_name,
      signerEmail: c.signer_email,
      signedAt: c.signed_at,
      signatureHash: c.signature_hash,
      createdAt: c.created_at,
      updatedAt: c.updated_at,
    })),
    scheduledJobs: scheduledJobRows.map((j) => ({
      id: j.id,
      name: j.name,
      actionType: j.action_type,
      targetId: j.target_id,
      payloadJson: j.payload_json,
      intervalMinutes: Number(j.interval_minutes || 60),
      enabled: Number(j.enabled) === 1,
      lastRunAt: j.last_run_at,
      nextRunAt: j.next_run_at,
      lastStatus: j.last_status,
      lastSummary: j.last_summary,
      createdAt: j.created_at,
      updatedAt: j.updated_at,
    })),
    revenueModel: getOrgRevenueModel(org),
  });
});

app.post("/api/v1/workspace/backup/restore", auth, (req: AuthedRequest, res) => {
  const backupSchema = z.object({
    version: z.literal(1).optional().default(1),
    exportedAt: z.string().max(64).optional(),
    overwriteOrg: z.boolean().optional(),
    organization: z
      .object({
        name: z.string().min(1).max(120).optional(),
        plan: z
          .enum([
            "free",
            "core-essential",
            "core-integrations",
            "core-enterprise",
            "api-only",
            "white-label",
          ])
          .optional(),
        brandVoice: z.string().max(4000).optional(),
      })
      .optional(),
    agents: z
      .array(
        z.object({
          id: z.string().min(1).max(128),
          name: z.string().min(1).max(120),
          role: z.string().min(1).max(2500),
          provider: z.enum(["gemini", "openai", "anthropic", "ollama"]).default("gemini"),
          model: z.string().min(1).max(120).default("gemini-4-hydrogen"),
          pluginIds: z.array(z.string().max(64)).max(45).default([]),
          enabled: z.boolean().default(true),
          createdAt: z.string().max(64).optional(),
        })
      )
      .max(200)
      .default([]),
    memories: z
      .array(
        z.object({
          id: z.string().min(1).max(128),
          scope: z.enum(["private", "shared"]).default("private"),
          content: z.string().min(1).max(25000),
          metadata: z.record(z.string(), z.unknown()).default({}),
          createdAt: z.string().max(64).optional(),
        })
      )
      .max(200)
      .default([]),
    workflows: z
      .array(
        z.object({
          id: z.string().min(1).max(128),
          name: z.string().min(1).max(120),
          steps: z
            .array(
              z.object({
                type: z.literal("agent_task").default("agent_task"),
                agentId: z.string().max(128),
                title: z.string().min(1).max(160),
                description: z.string().max(12000),
              })
            )
            .min(1)
            .max(30),
          enabled: z.boolean().default(true),
          createdAt: z.string().max(64).optional(),
        })
      )
      .max(100)
      .default([]),
    tasks: z
      .array(
        z.object({
          id: z.string().min(1).max(128),
          agentId: z.string().max(128).optional().default(""),
          title: z.string().min(1).max(200),
          description: z.string().max(15000).default(""),
          status: z.enum(["queued", "running", "completed", "failed"]).default("queued"),
          result: z.string().max(50000).default(""),
          error: z.string().max(5000).default(""),
          createdAt: z.string().max(64).optional(),
          updatedAt: z.string().max(64).optional(),
        })
      )
      .max(200)
      .default([]),
    conversations: z
      .array(
        z.object({
          id: z.string().min(1).max(128),
          title: z.string().min(1).max(200),
          createdAt: z.string().max(64).optional(),
          messages: z
            .array(
              z.object({
                id: z.string().min(1).max(128),
                conversationId: z.string().max(128).optional(),
                role: z.enum(["user", "assistant", "system"]).default("assistant"),
                content: z.string().min(1).max(50000),
                provider: z.string().max(40).default("gemini"),
                model: z.string().max(120).default(""),
                createdAt: z.string().max(64).optional(),
              })
            )
            .max(200)
            .default([]),
        })
      )
      .max(100)
      .default([]),
    documents: z
      .array(
        z.object({
          id: z.string().min(1).max(128),
          conversationId: z.string().max(128).optional().default(""),
          filename: z.string().min(1).max(220),
          mimeType: z.string().min(1).max(120).default("text/plain"),
          sizeBytes: z.number().int().min(0).max(52_428_800).default(0),
          textContent: z.string().max(1_500_000).default(""),
          createdAt: z.string().max(64).optional(),
        })
      )
      .max(100)
      .default([]),
    engagements: z
      .array(
        z.object({
          id: z.string().min(1).max(128),
          clientName: z.string().min(1).max(180),
          ghlContactId: z.string().max(128).optional().default(""),
          ghlOpportunityId: z.string().max(128).optional().default(""),
          scope: z.string().max(10_000).optional().default(""),
          contractValue: z.number().min(0).max(100_000_000).optional().default(0),
          currency: z.string().min(1).max(10).optional().default("USD"),
          status: z.enum(["scoping", "active", "retesting", "completed", "archived"]).default("scoping"),
          pluginIds: z.array(z.string().max(64)).max(45).default([]),
          notes: z.string().max(15_000).optional().default(""),
          createdAt: z.string().max(64).optional(),
          updatedAt: z.string().max(64).optional(),
        })
      )
      .max(100)
      .default([]),
    findings: z
      .array(
        z.object({
          id: z.string().min(1).max(128),
          engagementId: z.string().min(1).max(128),
          title: z.string().min(1).max(240),
          severity: z.enum(["critical", "high", "medium", "low", "info"]).default("medium"),
          cvssScore: z.number().min(0).max(10).default(5.0),
          asset: z.string().max(400).optional().default(""),
          evidence: z.string().max(25_000).optional().default(""),
          remediation: z.string().max(25_000).optional().default(""),
          status: z.enum(["open", "in_progress", "fixed", "verified"]).default("open"),
          createdAt: z.string().max(64).optional(),
          updatedAt: z.string().max(64).optional(),
        })
      )
      .max(300)
      .default([]),
    invoices: z
      .array(
        z.object({
          id: z.string().min(1).max(128),
          engagementId: z.string().max(128).optional().default(""),
          clientName: z.string().min(1).max(180),
          clientEmail: z.string().max(254).optional().default(""),
          title: z.string().min(1).max(220),
          amount: z.number().min(0).max(100_000_000).default(0),
          currency: z.string().min(1).max(10).default("USD"),
          status: z.enum(["draft", "sent", "paid", "void"]).default("draft"),
          provider: z.enum(["artex", "stripe", "ghl"]).default("artex"),
          externalRef: z.string().max(240).optional().default(""),
          paymentUrl: z.string().max(1000).optional().default(""),
          dueDate: z.string().max(64).optional().default(""),
          paidAt: z.string().max(64).nullable().optional(),
          createdAt: z.string().max(64).optional(),
          updatedAt: z.string().max(64).optional(),
        })
      )
      .max(200)
      .default([]),
    subscriptions: z
      .array(
        z.object({
          id: z.string().min(1).max(128),
          engagementId: z.string().max(128).optional().default(""),
          clientName: z.string().min(1).max(180),
          clientEmail: z.string().max(254).optional().default(""),
          planName: z.string().min(1).max(220),
          amount: z.number().min(0).max(100_000_000).default(0),
          currency: z.string().min(1).max(10).default("USD"),
          intervalUnit: z.enum(["monthly", "quarterly", "annual"]).default("monthly"),
          status: z.enum(["active", "paused", "canceled"]).default("active"),
          provider: z.enum(["artex", "stripe"]).default("artex"),
          externalRef: z.string().max(240).optional().default(""),
          checkoutUrl: z.string().max(1000).optional().default(""),
          nextBillingDate: z.string().max(64).optional().default(""),
          createdAt: z.string().max(64).optional(),
          updatedAt: z.string().max(64).optional(),
        })
      )
      .max(200)
      .default([]),
    contracts: z
      .array(
        z.object({
          id: z.string().min(1).max(128),
          engagementId: z.string().max(128).optional().default(""),
          clientName: z.string().min(1).max(180),
          clientEmail: z.string().max(254).optional().default(""),
          contractType: z.enum(["MSA", "SOW", "NDA", "Retainer"]).default("SOW"),
          title: z.string().min(1).max(240),
          termsMarkdown: z.string().max(60_000).default(""),
          contractValue: z.number().min(0).max(100_000_000).default(0),
          currency: z.string().min(1).max(10).default("USD"),
          status: z.enum(["draft", "sent", "signed", "void"]).default("draft"),
          signerName: z.string().max(180).optional().default(""),
          signerEmail: z.string().max(254).optional().default(""),
          signedAt: z.string().max(64).nullable().optional(),
          signatureHash: z.string().max(128).optional().default(""),
          createdAt: z.string().max(64).optional(),
          updatedAt: z.string().max(64).optional(),
        })
      )
      .max(200)
      .default([]),
    scheduledJobs: z
      .array(
        z.object({
          id: z.string().min(1).max(128),
          name: z.string().min(1).max(180),
          actionType: z
            .enum([
              "run_workflow",
              "agent_task",
              "retainer_billing_check",
              "ghl_health_sync",
              "stripe_billing_loop_sync",
            ])
            .default("retainer_billing_check"),
          targetId: z.string().max(128).optional().default(""),
          payloadJson: z.string().max(8000).optional().default("{}"),
          intervalMinutes: z.number().int().min(1).max(10080).default(60),
          enabled: z.boolean().default(true),
          lastRunAt: z.string().max(64).nullable().optional(),
          nextRunAt: z.string().max(64).optional(),
          lastStatus: z.string().max(64).optional().default("scheduled"),
          lastSummary: z.string().max(2000).optional().default(""),
          createdAt: z.string().max(64).optional(),
          updatedAt: z.string().max(64).optional(),
        })
      )
      .max(100)
      .default([]),
    revenueModel: z.record(z.string(), z.unknown()).optional(),
  });

  const data = backupSchema.parse(req.body);
  const org = orgId(req);
  const userId = req.user!.id;
  const fallbackNow = now();

  const restored = {
    agents: 0,
    memories: 0,
    workflows: 0,
    tasks: 0,
    conversations: 0,
    messages: 0,
    documents: 0,
    engagements: 0,
    findings: 0,
    invoices: 0,
    subscriptions: 0,
    contracts: 0,
    scheduledJobs: 0,
  };

  const restoreTx = db.transaction(() => {
    if (data.organization && ["owner", "admin"].includes(req.user!.role)) {
      const currentOrg = db
        .prepare("SELECT name, plan, brand_voice FROM organizations WHERE id = ?")
        .get(org) as { name: string; plan: string; brand_voice: string } | undefined;
      if (currentOrg) {
        if (data.overwriteOrg) {
          db.prepare("UPDATE organizations SET name = ?, plan = ?, brand_voice = ? WHERE id = ?").run(
            data.organization.name?.trim() || currentOrg.name,
            data.organization.plan || currentOrg.plan,
            data.organization.brandVoice ?? currentOrg.brand_voice,
            org
          );
        } else {
          if (!currentOrg.brand_voice && data.organization.brandVoice) {
            db.prepare("UPDATE organizations SET brand_voice = ? WHERE id = ?").run(
              data.organization.brandVoice,
              org
            );
          }
          if (
            data.organization.plan &&
            currentOrg.plan === "free" &&
            data.organization.plan !== "free"
          ) {
            db.prepare("UPDATE organizations SET plan = ? WHERE id = ?").run(
              data.organization.plan,
              org
            );
          }
        }
      }
    }

    const validAgentIds = new Set(
      (db.prepare("SELECT id FROM agents WHERE organization_id = ?").all(org) as Array<{ id: string }>).map(
        (r) => r.id
      )
    );

    for (const a of data.agents) {
      const existing = db
        .prepare("SELECT id, organization_id FROM agents WHERE id = ?")
        .get(a.id) as { id: string; organization_id: string } | undefined;
      if (existing) {
        if (existing.organization_id === org) {
          validAgentIds.add(a.id);
        }
        continue;
      }
      const cleanPlugins = a.pluginIds.filter(isValidPluginId);
      db.prepare(
        "INSERT INTO agents (id, organization_id, name, role, provider, model, enabled, created_at, plugin_ids) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
      ).run(
        a.id,
        org,
        a.name.trim(),
        a.role.trim(),
        a.provider,
        a.model.trim(),
        a.enabled ? 1 : 0,
        a.createdAt || fallbackNow,
        JSON.stringify(Array.from(new Set(cleanPlugins)))
      );
      validAgentIds.add(a.id);
      restored.agents++;
    }

    for (const m of data.memories) {
      const existing = db
        .prepare("SELECT id FROM memories WHERE id = ?")
        .get(m.id) as { id: string } | undefined;
      if (existing) continue;
      db.prepare("INSERT INTO memories VALUES (?, ?, ?, ?, ?, ?, ?)").run(
        m.id,
        org,
        userId,
        m.scope,
        m.content,
        JSON.stringify(m.metadata || {}),
        m.createdAt || fallbackNow
      );
      db.prepare("INSERT INTO memory_search VALUES (?, ?, ?)").run(m.id, org, m.content);
      restored.memories++;
    }

    for (const w of data.workflows) {
      const existing = db
        .prepare("SELECT id FROM workflows WHERE id = ?")
        .get(w.id) as { id: string } | undefined;
      if (existing) continue;
      db.prepare("INSERT INTO workflows VALUES (?, ?, ?, ?, ?, ?)").run(
        w.id,
        org,
        w.name.trim(),
        JSON.stringify(w.steps),
        w.enabled ? 1 : 0,
        w.createdAt || fallbackNow
      );
      restored.workflows++;
    }

    for (const t of data.tasks) {
      const existing = db
        .prepare("SELECT id FROM tasks WHERE id = ?")
        .get(t.id) as { id: string } | undefined;
      if (existing) continue;
      const resolvedAgentId = t.agentId && validAgentIds.has(t.agentId) ? t.agentId : null;
      db.prepare(
        "INSERT INTO tasks VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
      ).run(
        t.id,
        org,
        resolvedAgentId,
        t.title,
        t.description,
        t.status,
        t.result || null,
        t.error || null,
        userId,
        t.createdAt || fallbackNow,
        t.updatedAt || t.createdAt || fallbackNow
      );
      restored.tasks++;
    }

    const validConvIds = new Set(
      (
        db
          .prepare("SELECT id FROM conversations WHERE organization_id = ? AND user_id = ?")
          .all(org, userId) as Array<{ id: string }>
      ).map((r) => r.id)
    );

    for (const c of data.conversations) {
      const existingConv = db
        .prepare("SELECT id, organization_id, user_id FROM conversations WHERE id = ?")
        .get(c.id) as { id: string; organization_id: string; user_id: string } | undefined;

      let targetConvId = c.id;
      if (existingConv) {
        if (existingConv.organization_id !== org || existingConv.user_id !== userId) {
          continue;
        }
        validConvIds.add(targetConvId);
      } else {
        db.prepare("INSERT INTO conversations VALUES (?, ?, ?, ?, ?)").run(
          targetConvId,
          org,
          userId,
          c.title.slice(0, 200),
          c.createdAt || fallbackNow
        );
        validConvIds.add(targetConvId);
        restored.conversations++;
      }

      for (const msg of c.messages) {
        const existingMsg = db
          .prepare("SELECT id FROM messages WHERE id = ?")
          .get(msg.id) as { id: string } | undefined;
        if (existingMsg) continue;
        db.prepare("INSERT INTO messages VALUES (?, ?, ?, ?, ?, ?, ?)").run(
          msg.id,
          targetConvId,
          msg.role,
          msg.content,
          msg.provider || "gemini",
          msg.model || "",
          msg.createdAt || fallbackNow
        );
        restored.messages++;
      }
    }

    for (const d of data.documents) {
      const existingDoc = db
        .prepare("SELECT id FROM documents WHERE id = ?")
        .get(d.id) as { id: string } | undefined;
      if (existingDoc) continue;
      const resolvedConvId =
        d.conversationId && validConvIds.has(d.conversationId) ? d.conversationId : null;
      db.prepare(
        "INSERT INTO documents (id, organization_id, user_id, conversation_id, filename, mime_type, size_bytes, text_content, base64_data, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)"
      ).run(
        d.id,
        org,
        userId,
        resolvedConvId,
        d.filename,
        d.mimeType,
        d.sizeBytes,
        d.textContent || null,
        d.createdAt || fallbackNow
      );
      restored.documents++;
    }

    const validEngagementIds = new Set(
      (
        db
          .prepare("SELECT id FROM business_engagements WHERE organization_id = ?")
          .all(org) as Array<{ id: string }>
      ).map((r) => r.id)
    );

    for (const eng of data.engagements) {
      const existingEng = db
        .prepare("SELECT id, organization_id FROM business_engagements WHERE id = ?")
        .get(eng.id) as { id: string; organization_id: string } | undefined;
      if (existingEng) {
        if (existingEng.organization_id === org) validEngagementIds.add(eng.id);
        continue;
      }
      const cleanPlugins = eng.pluginIds.filter(isValidPluginId);
      db.prepare(
        `INSERT INTO business_engagements
         (id, organization_id, client_name, ghl_contact_id, ghl_opportunity_id, scope, contract_value, currency, status, plugin_ids_json, notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        eng.id,
        org,
        eng.clientName.trim(),
        eng.ghlContactId || "",
        eng.ghlOpportunityId || "",
        eng.scope || "",
        Number(eng.contractValue || 0),
        eng.currency || "USD",
        eng.status,
        JSON.stringify(Array.from(new Set(cleanPlugins))),
        eng.notes || "",
        eng.createdAt || fallbackNow,
        eng.updatedAt || eng.createdAt || fallbackNow
      );
      validEngagementIds.add(eng.id);
      restored.engagements++;
    }

    for (const f of data.findings) {
      if (!validEngagementIds.has(f.engagementId)) continue;
      const existingFinding = db
        .prepare("SELECT id FROM engagement_findings WHERE id = ?")
        .get(f.id) as { id: string } | undefined;
      if (existingFinding) continue;
      db.prepare(
        `INSERT INTO engagement_findings
         (id, engagement_id, organization_id, title, severity, cvss_score, asset, evidence, remediation, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        f.id,
        f.engagementId,
        org,
        f.title.trim(),
        f.severity,
        f.cvssScore,
        f.asset || "",
        f.evidence || "",
        f.remediation || "",
        f.status,
        f.createdAt || fallbackNow,
        f.updatedAt || f.createdAt || fallbackNow
      );
      restored.findings++;
    }

    for (const inv of data.invoices) {
      const existing = db.prepare("SELECT id FROM business_invoices WHERE id = ?").get(inv.id);
      if (existing) continue;
      db.prepare(
        `INSERT INTO business_invoices
         (id, organization_id, engagement_id, client_name, client_email, title, amount, currency, status, provider, external_ref, payment_url, due_date, paid_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        inv.id,
        org,
        inv.engagementId || "",
        inv.clientName.trim(),
        inv.clientEmail || "",
        inv.title.trim(),
        inv.amount,
        inv.currency,
        inv.status,
        inv.provider,
        inv.externalRef || "",
        inv.paymentUrl || "",
        inv.dueDate || "",
        inv.paidAt || null,
        inv.createdAt || fallbackNow,
        inv.updatedAt || inv.createdAt || fallbackNow
      );
      restored.invoices++;
    }

    for (const sub of data.subscriptions) {
      const existing = db.prepare("SELECT id FROM business_subscriptions WHERE id = ?").get(sub.id);
      if (existing) continue;
      db.prepare(
        `INSERT INTO business_subscriptions
         (id, organization_id, engagement_id, client_name, client_email, plan_name, amount, currency, interval_unit, status, provider, external_ref, checkout_url, next_billing_date, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        sub.id,
        org,
        sub.engagementId || "",
        sub.clientName.trim(),
        sub.clientEmail || "",
        sub.planName.trim(),
        sub.amount,
        sub.currency,
        sub.intervalUnit,
        sub.status,
        sub.provider,
        sub.externalRef || "",
        sub.checkoutUrl || "",
        sub.nextBillingDate || "",
        sub.createdAt || fallbackNow,
        sub.updatedAt || sub.createdAt || fallbackNow
      );
      restored.subscriptions++;
    }

    for (const c of data.contracts) {
      const existing = db.prepare("SELECT id FROM business_contracts WHERE id = ?").get(c.id);
      if (existing) continue;
      db.prepare(
        `INSERT INTO business_contracts
         (id, organization_id, engagement_id, client_name, client_email, contract_type, title, terms_markdown, contract_value, currency, status, signer_name, signer_email, signed_at, signature_hash, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        c.id,
        org,
        c.engagementId || "",
        c.clientName.trim(),
        c.clientEmail || "",
        c.contractType,
        c.title.trim(),
        c.termsMarkdown || "",
        c.contractValue,
        c.currency,
        c.status,
        c.signerName || "",
        c.signerEmail || "",
        c.signedAt || null,
        c.signatureHash || "",
        c.createdAt || fallbackNow,
        c.updatedAt || c.createdAt || fallbackNow
      );
      restored.contracts++;
    }

    for (const job of data.scheduledJobs) {
      const existing = db.prepare("SELECT id FROM scheduled_jobs WHERE id = ?").get(job.id);
      if (existing) continue;
      db.prepare(
        `INSERT INTO scheduled_jobs
         (id, organization_id, created_by, name, action_type, target_id, payload_json, interval_minutes, enabled, last_run_at, next_run_at, last_status, last_summary, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        job.id,
        org,
        userId,
        job.name.trim(),
        job.actionType,
        job.targetId || "",
        job.payloadJson || "{}",
        job.intervalMinutes,
        job.enabled ? 1 : 0,
        job.lastRunAt || null,
        job.nextRunAt || computeNextRunIso(job.intervalMinutes),
        job.lastStatus || "scheduled",
        job.lastSummary || "",
        job.createdAt || fallbackNow,
        job.updatedAt || job.createdAt || fallbackNow
      );
      restored.scheduledJobs++;
    }

    if (data.revenueModel && typeof data.revenueModel === "object") {
      const existingModel = db
        .prepare("SELECT organization_id FROM business_revenue_models WHERE organization_id = ?")
        .get(org);
      if (!existingModel) {
        db.prepare(
          "INSERT INTO business_revenue_models (organization_id, model_json, updated_at) VALUES (?, ?, ?)"
        ).run(org, JSON.stringify(data.revenueModel), fallbackNow);
      }
    }
  });

  restoreTx();
  audit(org, userId, "workspace.restored", restored);
  res.json({ restored });
});

// ---------------------------------------------------------------------------
// GoHighLevel (GHL) API v2 Integration + Business & Security Delivery Routes
// ---------------------------------------------------------------------------

interface GhlIntegrationRow {
  organization_id: string;
  auth_mode: string;
  location_id: string;
  pit_token: string;
  oauth_client_id: string;
  oauth_client_secret: string;
  oauth_access_token: string;
  oauth_refresh_token: string;
  oauth_expires_at: string | null;
  webhook_secret: string;
  location_name: string;
  last_tested_at: string | null;
  last_test_status: string;
  last_test_message: string;
  updated_at: string;
}

const VALID_CHECKLIST_KEYS = new Set(GHL_CORE_CHECKLIST.map((item) => item.key));

function resolveBaseAppUrl(req: Request): string {
  const envUrl = (process.env.APP_URL || "").trim().replace(/\/+$/, "");
  if (envUrl && envUrl !== "MY_APP_URL" && /^https?:\/\//i.test(envUrl)) {
    return envUrl;
  }
  const host = String(req.headers["x-forwarded-host"] || req.headers.host || "").trim();
  if (host && /^[a-zA-Z0-9.:-]+$/.test(host)) {
    const proto = isHttpsRequest(req) ? "https" : "http";
    return `${proto}://${host}`;
  }
  return `http://localhost:${port}`;
}

function getGhlIntegrationRow(org: string): GhlIntegrationRow | undefined {
  return db
    .prepare("SELECT * FROM ghl_integrations WHERE organization_id = ?")
    .get(org) as GhlIntegrationRow | undefined;
}

async function resolveActiveGhlToken(org: string): Promise<{
  token: string;
  locationId: string;
  authMode: "pit" | "oauth";
}> {
  const row = getGhlIntegrationRow(org);
  if (!row) {
    const err = new Error("GoHighLevel integration is not configured yet.") as Error & {
      statusCode?: number;
    };
    err.statusCode = 400;
    throw err;
  }
  const locationId = (row.location_id || "").trim();
  if (!locationId) {
    const err = new Error("GoHighLevel Location ID is required.") as Error & {
      statusCode?: number;
    };
    err.statusCode = 400;
    throw err;
  }

  if (row.auth_mode === "oauth" && row.oauth_access_token) {
    const expiresMs = row.oauth_expires_at ? Date.parse(row.oauth_expires_at) : 0;
    if (expiresMs && Date.now() > expiresMs - 120_000 && row.oauth_refresh_token) {
      const clientId = (row.oauth_client_id || process.env.GHL_CLIENT_ID || "").trim();
      const clientSecret = (row.oauth_client_secret || process.env.GHL_CLIENT_SECRET || "").trim();
      if (clientId && clientSecret) {
        const refreshed = await refreshGhlOAuthToken({
          clientId,
          clientSecret,
          refreshToken: row.oauth_refresh_token,
        });
        const newExpires = refreshed.expires_in
          ? new Date(Date.now() + Number(refreshed.expires_in) * 1000).toISOString()
          : null;
        db.prepare(
          "UPDATE ghl_integrations SET oauth_access_token = ?, oauth_refresh_token = ?, oauth_expires_at = ?, updated_at = ? WHERE organization_id = ?"
        ).run(
          refreshed.access_token,
          refreshed.refresh_token || row.oauth_refresh_token,
          newExpires,
          now(),
          org
        );
        return { token: refreshed.access_token, locationId, authMode: "oauth" };
      }
    }
    return { token: row.oauth_access_token, locationId, authMode: "oauth" };
  }

  if (row.pit_token) {
    return { token: row.pit_token, locationId, authMode: "pit" };
  }
  if (row.oauth_access_token) {
    return { token: row.oauth_access_token, locationId, authMode: "oauth" };
  }

  const err = new Error("Configure a GoHighLevel Private Integration Token or OAuth connection first.") as Error & {
    statusCode?: number;
  };
  err.statusCode = 400;
  throw err;
}

function buildMaskedGhlConfigPayload(req: Request, org: string) {
  const row = getGhlIntegrationRow(org);
  const baseUrl = resolveBaseAppUrl(req);
  const checklistRows = db
    .prepare(
      "SELECT item_key, checked, note, updated_at FROM ghl_checklist_state WHERE organization_id = ?"
    )
    .all(org) as Array<{ item_key: string; checked: number; note: string; updated_at: string }>;
  const checklistMap: Record<string, { checked: boolean; note: string; updatedAt: string }> = {};
  for (const r of checklistRows) {
    checklistMap[r.item_key] = {
      checked: r.checked === 1,
      note: r.note || "",
      updatedAt: r.updated_at,
    };
  }

  const webhooks = db
    .prepare(
      "SELECT id, event_type, contact_id, location_id, payload_json, received_at FROM ghl_webhook_events WHERE organization_id = ? ORDER BY received_at DESC LIMIT 25"
    )
    .all(org) as Array<{
    id: string;
    event_type: string;
    contact_id: string;
    location_id: string;
    payload_json: string;
    received_at: string;
  }>;

  const hasToken = Boolean(row?.pit_token || row?.oauth_access_token);
  const effectiveAuthMode = row?.auth_mode === "oauth" ? "oauth" : "pit";

  return {
    configured: Boolean(hasToken && row?.location_id),
    authMode: effectiveAuthMode,
    locationId: row?.location_id || "",
    locationName: row?.location_name || "",
    hasPitToken: Boolean(row?.pit_token),
    pitTokenPreview: maskSecret(row?.pit_token),
    hasOAuthToken: Boolean(row?.oauth_access_token),
    oauthExpiresAt: row?.oauth_expires_at || null,
    oauthClientId: row?.oauth_client_id || (process.env.GHL_CLIENT_ID ? "(env configured)" : ""),
    hasOAuthClientSecret: Boolean(row?.oauth_client_secret || process.env.GHL_CLIENT_SECRET),
    hasWebhookSecret: Boolean(row?.webhook_secret),
    webhookSecretPreview: maskSecret(row?.webhook_secret),
    webhookUrl: `${baseUrl}/api/v1/ghl/webhook/${encodeURIComponent(org)}`,
    oauthCallbackUrl: `${baseUrl}/api/v1/ghl/oauth/callback`,
    lastTestedAt: row?.last_tested_at || null,
    lastTestStatus: row?.last_test_status || "unconfigured",
    lastTestMessage: row?.last_test_message || "",
    checklist: checklistMap,
    recentWebhooks: webhooks.map((w) => ({
      id: w.id,
      eventType: w.event_type,
      contactId: w.contact_id,
      locationId: w.location_id,
      payloadPreview: w.payload_json.slice(0, 500),
      receivedAt: w.received_at,
    })),
  };
}

app.get("/api/v1/ghl/config", auth, (req: AuthedRequest, res) => {
  res.json(buildMaskedGhlConfigPayload(req, orgId(req)));
});

app.put("/api/v1/ghl/config", auth, owner, (req: AuthedRequest, res) => {
  const data = z
    .object({
      authMode: z.enum(["pit", "oauth"]).optional(),
      locationId: z.string().max(128).optional(),
      pitToken: z.string().max(4000).optional(),
      oauthClientId: z.string().max(300).optional(),
      oauthClientSecret: z.string().max(1000).optional(),
      webhookSecret: z.string().max(500).optional(),
      generateWebhookSecret: z.boolean().optional(),
      clearPitToken: z.boolean().optional(),
      clearOAuth: z.boolean().optional(),
    })
    .parse(req.body);

  const org = orgId(req);
  const existing = getGhlIntegrationRow(org);
  const timestamp = now();

  const nextAuthMode = data.authMode || existing?.auth_mode || "pit";
  const nextLocationId =
    data.locationId !== undefined ? data.locationId.trim() : existing?.location_id || "";
  const nextPitToken = data.clearPitToken
    ? ""
    : data.pitToken !== undefined && data.pitToken.trim() !== ""
    ? data.pitToken.trim()
    : existing?.pit_token || "";
  const nextClientId =
    data.oauthClientId !== undefined && data.oauthClientId !== "(env configured)"
      ? data.oauthClientId.trim()
      : existing?.oauth_client_id || "";
  const nextClientSecret =
    data.oauthClientSecret !== undefined && data.oauthClientSecret.trim() !== ""
      ? data.oauthClientSecret.trim()
      : existing?.oauth_client_secret || "";

  let generatedWebhookSecret: string | undefined;
  let nextWebhookSecret = existing?.webhook_secret || "";
  if (data.generateWebhookSecret) {
    generatedWebhookSecret = `ghl_wh_${crypto.randomBytes(24).toString("hex")}`;
    nextWebhookSecret = generatedWebhookSecret;
  } else if (data.webhookSecret !== undefined && data.webhookSecret.trim() !== "") {
    nextWebhookSecret = data.webhookSecret.trim();
  }

  const nextOAuthAccess = data.clearOAuth ? "" : existing?.oauth_access_token || "";
  const nextOAuthRefresh = data.clearOAuth ? "" : existing?.oauth_refresh_token || "";
  const nextOAuthExpires = data.clearOAuth ? null : existing?.oauth_expires_at || null;

  db.prepare(
    `INSERT INTO ghl_integrations (
       organization_id, auth_mode, location_id, pit_token, oauth_client_id, oauth_client_secret,
       oauth_access_token, oauth_refresh_token, oauth_expires_at, webhook_secret, location_name,
       last_tested_at, last_test_status, last_test_message, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(organization_id) DO UPDATE SET
       auth_mode = excluded.auth_mode,
       location_id = excluded.location_id,
       pit_token = excluded.pit_token,
       oauth_client_id = excluded.oauth_client_id,
       oauth_client_secret = excluded.oauth_client_secret,
       oauth_access_token = excluded.oauth_access_token,
       oauth_refresh_token = excluded.oauth_refresh_token,
       oauth_expires_at = excluded.oauth_expires_at,
       webhook_secret = excluded.webhook_secret,
       updated_at = excluded.updated_at`
  ).run(
    org,
    nextAuthMode,
    nextLocationId,
    nextPitToken,
    nextClientId,
    nextClientSecret,
    nextOAuthAccess,
    nextOAuthRefresh,
    nextOAuthExpires,
    nextWebhookSecret,
    existing?.location_name || "",
    existing?.last_tested_at || null,
    existing?.last_test_status || "unconfigured",
    existing?.last_test_message || "",
    timestamp
  );

  audit(org, req.user!.id, "ghl.config_updated", {
    authMode: nextAuthMode,
    hasLocationId: Boolean(nextLocationId),
  });

  res.json({
    ...buildMaskedGhlConfigPayload(req, org),
    ...(generatedWebhookSecret ? { generatedWebhookSecret } : {}),
  });
});

app.post(
  "/api/v1/ghl/test",
  auth,
  owner,
  asyncRoute(async (req: AuthedRequest, res) => {
    const org = orgId(req);
    const { token, locationId } = await resolveActiveGhlToken(org);
    try {
      const result = await fetchGhlLocation(token, locationId);
      const locObj = (result.location || result) as Record<string, unknown>;
      const locName =
        (typeof locObj.name === "string" && locObj.name) ||
        (typeof locObj.companyName === "string" && locObj.companyName) ||
        locationId;
      db.prepare(
        "UPDATE ghl_integrations SET location_name = ?, last_tested_at = ?, last_test_status = 'connected', last_test_message = ?, updated_at = ? WHERE organization_id = ?"
      ).run(locName, now(), `Connected to ${locName} (API v2 2021-07-28)`, now(), org);
      audit(org, req.user!.id, "ghl.connection_tested", { status: "connected", locationId });
      res.json({
        ok: true,
        locationName: locName,
        config: buildMaskedGhlConfigPayload(req, org),
      });
    } catch (err) {
      const msg = (err as Error).message || "Connection test failed";
      db.prepare(
        "UPDATE ghl_integrations SET last_tested_at = ?, last_test_status = 'error', last_test_message = ?, updated_at = ? WHERE organization_id = ?"
      ).run(now(), msg.slice(0, 300), now(), org);
      res.status(400).json({ error: msg, config: buildMaskedGhlConfigPayload(req, org) });
    }
  })
);

app.get("/api/v1/ghl/oauth/url", auth, owner, (req: AuthedRequest, res) => {
  const org = orgId(req);
  const row = getGhlIntegrationRow(org);
  const clientId = (row?.oauth_client_id || process.env.GHL_CLIENT_ID || "").trim();
  if (!clientId) {
    res.status(400).json({
      error: "Save your GoHighLevel OAuth Client ID first (or configure GHL_CLIENT_ID on the server).",
    });
    return;
  }
  const baseUrl = resolveBaseAppUrl(req);
  const redirectUri = `${baseUrl}/api/v1/ghl/oauth/callback`;
  const state = jwt.sign(
    { org, userId: req.user!.id, purpose: "ghl_oauth" },
    jwtSecret,
    { expiresIn: "15m" }
  );
  const url = buildGhlOAuthAuthorizeUrl({
    clientId,
    redirectUri,
    state,
  });
  res.json({ url, redirectUri });
});

app.get(
  ["/api/v1/ghl/oauth/callback", "/api/v1/ghl/oauth/callback/"],
  asyncRoute(async (req: Request, res: Response) => {
    const code = typeof req.query.code === "string" ? req.query.code.trim() : "";
    const state = typeof req.query.state === "string" ? req.query.state.trim() : "";
    if (!code || !state) {
      res.status(400).type("html").send("<html><body><h3>GoHighLevel authorization incomplete.</h3><script>setTimeout(()=>window.close(),1800);</script></body></html>");
      return;
    }

    let claims: { org?: string; userId?: string; purpose?: string };
    try {
      claims = jwt.verify(state, jwtSecret) as typeof claims;
    } catch {
      res.status(400).type("html").send("<html><body><h3>Authorization session expired. Please retry from Business Hub.</h3><script>setTimeout(()=>window.close(),1800);</script></body></html>");
      return;
    }
    if (claims.purpose !== "ghl_oauth" || !claims.org) {
      res.status(400).type("html").send("<html><body><h3>Invalid authorization state.</h3></body></html>");
      return;
    }

    const row = getGhlIntegrationRow(claims.org);
    const clientId = (row?.oauth_client_id || process.env.GHL_CLIENT_ID || "").trim();
    const clientSecret = (row?.oauth_client_secret || process.env.GHL_CLIENT_SECRET || "").trim();
    if (!clientId || !clientSecret) {
      res.status(400).type("html").send("<html><body><h3>GoHighLevel OAuth client credentials missing on server.</h3></body></html>");
      return;
    }

    const baseUrl = resolveBaseAppUrl(req);
    const redirectUri = `${baseUrl}/api/v1/ghl/oauth/callback`;
    const tokenData = await exchangeGhlOAuthCode({
      clientId,
      clientSecret,
      code,
      redirectUri,
    });

    const locationId = (tokenData.locationId || row?.location_id || "").trim();
    const expiresAt = tokenData.expires_in
      ? new Date(Date.now() + Number(tokenData.expires_in) * 1000).toISOString()
      : null;

    db.prepare(
      `INSERT INTO ghl_integrations (
         organization_id, auth_mode, location_id, oauth_access_token, oauth_refresh_token, oauth_expires_at,
         last_tested_at, last_test_status, last_test_message, updated_at
       ) VALUES (?, 'oauth', ?, ?, ?, ?, ?, 'connected', 'Connected via GoHighLevel OAuth 2.0', ?)
       ON CONFLICT(organization_id) DO UPDATE SET
         auth_mode = 'oauth',
         location_id = CASE WHEN excluded.location_id != '' THEN excluded.location_id ELSE ghl_integrations.location_id END,
         oauth_access_token = excluded.oauth_access_token,
         oauth_refresh_token = CASE WHEN excluded.oauth_refresh_token != '' THEN excluded.oauth_refresh_token ELSE ghl_integrations.oauth_refresh_token END,
         oauth_expires_at = excluded.oauth_expires_at,
         last_tested_at = excluded.last_tested_at,
         last_test_status = 'connected',
         last_test_message = 'Connected via GoHighLevel OAuth 2.0',
         updated_at = excluded.updated_at`
    ).run(
      claims.org,
      locationId,
      tokenData.access_token,
      tokenData.refresh_token || "",
      expiresAt,
      now(),
      now()
    );

    audit(claims.org, claims.userId || null, "ghl.oauth_connected", { locationId });

    const payloadJson = JSON.stringify({ type: "GHL_OAUTH_SUCCESS", locationId });
    res.type("html").send(`<!DOCTYPE html>
<html>
  <body style="font-family:sans-serif;background:#1A1A1D;color:#E0E0E0;padding:24px;text-align:center;">
    <h3>GoHighLevel Connected</h3>
    <p>You can close this window and return to ARTEX AI.</p>
    <script>
      try {
        if (window.opener) {
          window.opener.postMessage(${payloadJson}, '*');
        }
      } catch (e) {}
      setTimeout(function() { window.close(); }, 600);
    </script>
  </body>
</html>`);
  })
);

app.post("/api/v1/ghl/webhook/:orgId", (req: Request, res: Response) => {
  const org = String(req.params.orgId || "").trim();
  const integration = getGhlIntegrationRow(org);
  if (!integration || !integration.webhook_secret) {
    res.status(401).json({ error: "Webhook secret is not configured" });
    return;
  }

  const headerSecret =
    (typeof req.headers["x-ghl-webhook-secret"] === "string" &&
      req.headers["x-ghl-webhook-secret"].trim()) ||
    (typeof req.headers["x-webhook-secret"] === "string" &&
      req.headers["x-webhook-secret"].trim()) ||
    (typeof req.headers.authorization === "string" &&
      req.headers.authorization.replace(/^Bearer\s+/i, "").trim()) ||
    "";

  if (!headerSecret || !timingSafeTokenMatch(integration.webhook_secret, headerSecret)) {
    res.status(401).json({ error: "Invalid webhook secret" });
    return;
  }

  const body = req.body && typeof req.body === "object" ? (req.body as Record<string, unknown>) : {};
  const eventType =
    (typeof body.type === "string" && body.type) ||
    (typeof body.event === "string" && body.event) ||
    "ghl.event";
  const contactId =
    (typeof body.contactId === "string" && body.contactId) ||
    (typeof body.contact_id === "string" && body.contact_id) ||
    "";
  const locationId =
    (typeof body.locationId === "string" && body.locationId) ||
    (typeof body.location_id === "string" && body.location_id) ||
    integration.location_id;

  const eventId = uid();
  const serialized = JSON.stringify(body).slice(0, 16_000);
  db.prepare(
    "INSERT INTO ghl_webhook_events (id, organization_id, event_type, contact_id, location_id, payload_json, received_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
  ).run(eventId, org, eventType.slice(0, 120), contactId.slice(0, 128), locationId.slice(0, 128), serialized, now());

  audit(org, null, "ghl.webhook_received", { eventId, eventType });
  res.json({ received: true, eventId });
});

app.get(
  "/api/v1/ghl/contacts",
  auth,
  asyncRoute(async (req: AuthedRequest, res) => {
    const org = orgId(req);
    const { token, locationId } = await resolveActiveGhlToken(org);
    const q = typeof req.query.q === "string" ? req.query.q : undefined;
    const data = await listGhlContacts(token, locationId, q, 25);
    res.json({ contacts: data.contacts || [], meta: data.meta || {} });
  })
);

app.post(
  "/api/v1/ghl/contacts",
  auth,
  asyncRoute(async (req: AuthedRequest, res) => {
    const payload = z
      .object({
        firstName: z.string().max(100).optional(),
        lastName: z.string().max(100).optional(),
        email: z.string().email().max(254).optional(),
        phone: z.string().max(40).optional(),
        companyName: z.string().max(160).optional(),
        tags: z.array(z.string().max(60)).max(10).optional(),
      })
      .refine((v) => Boolean(v.firstName || v.email || v.phone), {
        message: "Provide at least a name, email, or phone number",
      })
      .parse(req.body);
    const org = orgId(req);
    const { token, locationId } = await resolveActiveGhlToken(org);
    const created = await createGhlContact(token, locationId, payload);
    audit(org, req.user!.id, "ghl.contact_created", { email: payload.email || "" });
    res.status(201).json(created);
  })
);

app.get(
  "/api/v1/ghl/pipelines",
  auth,
  asyncRoute(async (req: AuthedRequest, res) => {
    const org = orgId(req);
    const { token, locationId } = await resolveActiveGhlToken(org);
    const data = await listGhlPipelines(token, locationId);
    res.json({ pipelines: data.pipelines || [] });
  })
);

app.get(
  "/api/v1/ghl/opportunities",
  auth,
  asyncRoute(async (req: AuthedRequest, res) => {
    const org = orgId(req);
    const { token, locationId } = await resolveActiveGhlToken(org);
    const q = typeof req.query.q === "string" ? req.query.q : undefined;
    const pipelineId = typeof req.query.pipelineId === "string" ? req.query.pipelineId : undefined;
    const data = await searchGhlOpportunities(token, locationId, { query: q, pipelineId, limit: 25 });
    res.json({ opportunities: data.opportunities || [], meta: data.meta || {} });
  })
);

app.post(
  "/api/v1/ghl/opportunities",
  auth,
  asyncRoute(async (req: AuthedRequest, res) => {
    const payload = z
      .object({
        pipelineId: z.string().min(3).max(128),
        pipelineStageId: z.string().max(128).optional(),
        contactId: z.string().min(3).max(128),
        name: z.string().min(1).max(180),
        monetaryValue: z.number().min(0).max(100_000_000).optional(),
        status: z.enum(["open", "won", "lost", "abandoned"]).optional(),
      })
      .parse(req.body);
    const org = orgId(req);
    const { token, locationId } = await resolveActiveGhlToken(org);
    const created = await createGhlOpportunity(token, locationId, payload);
    audit(org, req.user!.id, "ghl.opportunity_created", { name: payload.name });
    res.status(201).json(created);
  })
);

app.get(
  "/api/v1/ghl/conversations",
  auth,
  asyncRoute(async (req: AuthedRequest, res) => {
    const org = orgId(req);
    const { token, locationId } = await resolveActiveGhlToken(org);
    const q = typeof req.query.q === "string" ? req.query.q : undefined;
    const data = await searchGhlConversations(token, locationId, q, 25);
    res.json({ conversations: data.conversations || [] });
  })
);

app.post(
  "/api/v1/ghl/conversations/messages",
  auth,
  asyncRoute(async (req: AuthedRequest, res) => {
    const payload = z
      .object({
        type: z.enum(["Email", "SMS"]).default("Email"),
        contactId: z.string().min(3).max(128),
        subject: z.string().max(200).optional(),
        message: z.string().min(1).max(10_000),
      })
      .parse(req.body);
    const org = orgId(req);
    const { token } = await resolveActiveGhlToken(org);
    const sent = await sendGhlMessage(token, payload);
    audit(org, req.user!.id, "ghl.message_sent", { type: payload.type, contactId: payload.contactId });
    res.status(201).json(sent);
  })
);

app.get(
  "/api/v1/ghl/calendars",
  auth,
  asyncRoute(async (req: AuthedRequest, res) => {
    const org = orgId(req);
    const { token, locationId } = await resolveActiveGhlToken(org);
    const data = await listGhlCalendars(token, locationId);
    res.json({ calendars: data.calendars || [] });
  })
);

app.get(
  "/api/v1/ghl/invoices",
  auth,
  asyncRoute(async (req: AuthedRequest, res) => {
    const org = orgId(req);
    const { token, locationId } = await resolveActiveGhlToken(org);
    const data = await listGhlInvoices(token, locationId, 25);
    res.json({ invoices: data.invoices || [] });
  })
);

app.put("/api/v1/ghl/checklist", auth, (req: AuthedRequest, res) => {
  const data = z
    .object({
      key: z.string().min(1).max(80),
      checked: z.boolean(),
      note: z.string().max(500).optional().default(""),
    })
    .parse(req.body);

  if (!VALID_CHECKLIST_KEYS.has(data.key)) {
    res.status(400).json({ error: "Unknown GHL checklist item key" });
    return;
  }

  const org = orgId(req);
  const timestamp = now();
  db.prepare(
    `INSERT INTO ghl_checklist_state (organization_id, item_key, checked, note, updated_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(organization_id, item_key) DO UPDATE SET
       checked = excluded.checked,
       note = excluded.note,
       updated_at = excluded.updated_at`
  ).run(org, data.key, data.checked ? 1 : 0, data.note, timestamp);

  res.json(buildMaskedGhlConfigPayload(req, org).checklist);
});

// Business & Cybersecurity Engagements + Findings + Protected Report Export
app.get("/api/v1/business/engagements", auth, (req: AuthedRequest, res) => {
  const org = orgId(req);
  const rows = db
    .prepare(
      `SELECT e.*,
              (SELECT COUNT(*) FROM engagement_findings f WHERE f.engagement_id = e.id) AS findings_count,
              (SELECT COUNT(*) FROM engagement_findings f WHERE f.engagement_id = e.id AND f.status IN ('open', 'in_progress')) AS open_findings_count
       FROM business_engagements e
       WHERE e.organization_id = ?
       ORDER BY e.updated_at DESC LIMIT 100`
    )
    .all(org) as Array<Record<string, unknown>>;

  res.json(
    rows.map((r) => ({
      id: r.id,
      clientName: r.client_name,
      ghlContactId: r.ghl_contact_id || "",
      ghlOpportunityId: r.ghl_opportunity_id || "",
      scope: r.scope || "",
      contractValue: Number(r.contract_value || 0),
      currency: String(r.currency || "USD"),
      status: String(r.status || "scoping"),
      pluginIds: parsePluginIdsColumn(String(r.plugin_ids_json || "[]")),
      notes: String(r.notes || ""),
      findingsCount: Number(r.findings_count || 0),
      openFindingsCount: Number(r.open_findings_count || 0),
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }))
  );
});

app.post("/api/v1/business/engagements", auth, (req: AuthedRequest, res) => {
  const data = z
    .object({
      clientName: z.string().min(1).max(180),
      ghlContactId: z.string().max(128).optional().default(""),
      ghlOpportunityId: z.string().max(128).optional().default(""),
      scope: z.string().max(10_000).optional().default(""),
      contractValue: z.number().min(0).max(100_000_000).optional().default(0),
      currency: z.string().min(1).max(10).optional().default("USD"),
      status: z.enum(["scoping", "active", "retesting", "completed", "archived"]).default("scoping"),
      pluginIds: z.array(z.enum(PLUGIN_IDS)).max(45).optional().default([]),
      notes: z.string().max(15_000).optional().default(""),
    })
    .parse(req.body);

  const org = orgId(req);
  const id = uid();
  const ts = now();
  const cleanPlugins = Array.from(new Set(data.pluginIds.filter(isValidPluginId)));

  db.prepare(
    `INSERT INTO business_engagements
     (id, organization_id, client_name, ghl_contact_id, ghl_opportunity_id, scope, contract_value, currency, status, plugin_ids_json, notes, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    org,
    data.clientName.trim(),
    data.ghlContactId.trim(),
    data.ghlOpportunityId.trim(),
    data.scope.trim(),
    data.contractValue,
    data.currency.trim().toUpperCase(),
    data.status,
    JSON.stringify(cleanPlugins),
    data.notes.trim(),
    ts,
    ts
  );

  audit(org, req.user!.id, "business.engagement_created", { id, clientName: data.clientName.trim() });
  res.status(201).json({
    id,
    clientName: data.clientName.trim(),
    ghlContactId: data.ghlContactId.trim(),
    ghlOpportunityId: data.ghlOpportunityId.trim(),
    scope: data.scope.trim(),
    contractValue: data.contractValue,
    currency: data.currency.trim().toUpperCase(),
    status: data.status,
    pluginIds: cleanPlugins,
    notes: data.notes.trim(),
    findingsCount: 0,
    openFindingsCount: 0,
    createdAt: ts,
    updatedAt: ts,
  });
});

app.patch("/api/v1/business/engagements/:id", auth, (req: AuthedRequest, res) => {
  const data = z
    .object({
      clientName: z.string().min(1).max(180).optional(),
      scope: z.string().max(10_000).optional(),
      contractValue: z.number().min(0).max(100_000_000).optional(),
      status: z.enum(["scoping", "active", "retesting", "completed", "archived"]).optional(),
      pluginIds: z.array(z.enum(PLUGIN_IDS)).max(45).optional(),
      notes: z.string().max(15_000).optional(),
    })
    .parse(req.body);

  const org = orgId(req);
  const existing = db
    .prepare("SELECT * FROM business_engagements WHERE id = ? AND organization_id = ?")
    .get(req.params.id, org) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: "Engagement not found" });
    return;
  }

  const nextPlugins = data.pluginIds
    ? Array.from(new Set(data.pluginIds.filter(isValidPluginId)))
    : parsePluginIdsColumn(String(existing.plugin_ids_json || "[]"));

  db.prepare(
    `UPDATE business_engagements SET
       client_name = ?, scope = ?, contract_value = ?, status = ?, plugin_ids_json = ?, notes = ?, updated_at = ?
     WHERE id = ? AND organization_id = ?`
  ).run(
    data.clientName?.trim() || String(existing.client_name),
    data.scope !== undefined ? data.scope.trim() : String(existing.scope || ""),
    data.contractValue !== undefined ? data.contractValue : Number(existing.contract_value || 0),
    data.status || String(existing.status || "scoping"),
    JSON.stringify(nextPlugins),
    data.notes !== undefined ? data.notes.trim() : String(existing.notes || ""),
    now(),
    req.params.id,
    org
  );

  res.json({ updated: true });
});

app.delete("/api/v1/business/engagements/:id", auth, (req: AuthedRequest, res) => {
  const org = orgId(req);
  const result = db
    .prepare("DELETE FROM business_engagements WHERE id = ? AND organization_id = ?")
    .run(req.params.id, org);
  if (!result.changes) {
    res.status(404).json({ error: "Engagement not found" });
    return;
  }
  audit(org, req.user!.id, "business.engagement_deleted", { id: req.params.id });
  res.status(204).end();
});

app.get("/api/v1/business/engagements/:id/findings", auth, (req: AuthedRequest, res) => {
  const org = orgId(req);
  const eng = db
    .prepare("SELECT id FROM business_engagements WHERE id = ? AND organization_id = ?")
    .get(req.params.id, org);
  if (!eng) {
    res.status(404).json({ error: "Engagement not found" });
    return;
  }
  const rows = db
    .prepare(
      "SELECT * FROM engagement_findings WHERE engagement_id = ? AND organization_id = ? ORDER BY cvss_score DESC, created_at DESC"
    )
    .all(req.params.id, org) as Array<Record<string, unknown>>;

  res.json(
    rows.map((f) => ({
      id: f.id,
      engagementId: f.engagement_id,
      title: f.title,
      severity: f.severity,
      cvssScore: Number(f.cvss_score || 0),
      asset: f.asset || "",
      evidence: f.evidence || "",
      remediation: f.remediation || "",
      status: f.status,
      createdAt: f.created_at,
      updatedAt: f.updated_at,
    }))
  );
});

app.post("/api/v1/business/engagements/:id/findings", auth, (req: AuthedRequest, res) => {
  const org = orgId(req);
  const eng = db
    .prepare("SELECT id FROM business_engagements WHERE id = ? AND organization_id = ?")
    .get(req.params.id, org);
  if (!eng) {
    res.status(404).json({ error: "Engagement not found" });
    return;
  }

  const data = z
    .object({
      title: z.string().min(1).max(240),
      severity: z.enum(["critical", "high", "medium", "low", "info"]).default("medium"),
      cvssScore: z.number().min(0).max(10).default(5.0),
      asset: z.string().max(400).optional().default(""),
      evidence: z.string().max(25_000).optional().default(""),
      remediation: z.string().max(25_000).optional().default(""),
      status: z.enum(["open", "in_progress", "fixed", "verified"]).default("open"),
    })
    .parse(req.body);

  const findingId = uid();
  const ts = now();
  db.prepare(
    `INSERT INTO engagement_findings
     (id, engagement_id, organization_id, title, severity, cvss_score, asset, evidence, remediation, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    findingId,
    req.params.id,
    org,
    data.title.trim(),
    data.severity,
    data.cvssScore,
    data.asset.trim(),
    data.evidence.trim(),
    data.remediation.trim(),
    data.status,
    ts,
    ts
  );
  db.prepare("UPDATE business_engagements SET updated_at = ? WHERE id = ?").run(ts, req.params.id);

  res.status(201).json({
    id: findingId,
    engagementId: req.params.id,
    title: data.title.trim(),
    severity: data.severity,
    cvssScore: data.cvssScore,
    asset: data.asset.trim(),
    evidence: data.evidence.trim(),
    remediation: data.remediation.trim(),
    status: data.status,
    createdAt: ts,
    updatedAt: ts,
  });
});

app.patch("/api/v1/business/findings/:id", auth, (req: AuthedRequest, res) => {
  const data = z
    .object({
      status: z.enum(["open", "in_progress", "fixed", "verified"]).optional(),
      severity: z.enum(["critical", "high", "medium", "low", "info"]).optional(),
      cvssScore: z.number().min(0).max(10).optional(),
      remediation: z.string().max(25_000).optional(),
    })
    .parse(req.body);

  const org = orgId(req);
  const existing = db
    .prepare("SELECT * FROM engagement_findings WHERE id = ? AND organization_id = ?")
    .get(req.params.id, org) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: "Finding not found" });
    return;
  }

  db.prepare(
    "UPDATE engagement_findings SET status = ?, severity = ?, cvss_score = ?, remediation = ?, updated_at = ? WHERE id = ? AND organization_id = ?"
  ).run(
    data.status || String(existing.status),
    data.severity || String(existing.severity),
    data.cvssScore !== undefined ? data.cvssScore : Number(existing.cvss_score),
    data.remediation !== undefined ? data.remediation.trim() : String(existing.remediation || ""),
    now(),
    req.params.id,
    org
  );

  res.json({ updated: true });
});

app.delete("/api/v1/business/findings/:id", auth, (req: AuthedRequest, res) => {
  const result = db
    .prepare("DELETE FROM engagement_findings WHERE id = ? AND organization_id = ?")
    .run(req.params.id, orgId(req));
  if (!result.changes) {
    res.status(404).json({ error: "Finding not found" });
    return;
  }
  res.status(204).end();
});

app.post("/api/v1/business/engagements/:id/report", auth, (req: AuthedRequest, res) => {
  const org = orgId(req);
  const eng = db
    .prepare("SELECT * FROM business_engagements WHERE id = ? AND organization_id = ?")
    .get(req.params.id, org) as Record<string, unknown> | undefined;
  if (!eng) {
    res.status(404).json({ error: "Engagement not found" });
    return;
  }

  const findings = db
    .prepare(
      "SELECT * FROM engagement_findings WHERE engagement_id = ? AND organization_id = ? ORDER BY cvss_score DESC, created_at DESC"
    )
    .all(req.params.id, org) as Array<Record<string, unknown>>;

  const counts = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
  for (const f of findings) {
    const sev = String(f.severity || "medium") as keyof typeof counts;
    if (sev in counts) counts[sev]++;
  }

  const clientName = String(eng.client_name || "Client");
  const plugins = parsePluginIdsColumn(String(eng.plugin_ids_json || "[]"));
  const safeSlug = clientName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "engagement";
  const lines: string[] = [
    `# ARTEX AI — Authorized Security Assessment Report`,
    ``,
    `- **Client:** ${clientName}`,
    `- **Engagement ID:** ${eng.id}`,
    `- **Status:** ${eng.status}`,
    `- **Generated:** ${now()}`,
    `- **Bound Security Plugins (${plugins.length}):** ${plugins.join(", ") || "ScopeSentry"}`,
    ``,
    `## Executive Summary`,
    ``,
    eng.scope ? `**Authorized Scope:** ${eng.scope}` : `**Authorized Scope:** Defined in ARTEX Engagement Hub.`,
    ``,
    `| Severity | Count |`,
    `|---|---|`,
    `| Critical | ${counts.critical} |`,
    `| High | ${counts.high} |`,
    `| Medium | ${counts.medium} |`,
    `| Low | ${counts.low} |`,
    `| Info | ${counts.info} |`,
    ``,
    `## Technical Findings (${findings.length})`,
    ``,
  ];

  if (findings.length === 0) {
    lines.push("No technical findings recorded yet for this engagement.");
  } else {
    findings.forEach((f, index) => {
      lines.push(
        `### ${index + 1}. ${f.title}`,
        `- **Severity:** ${String(f.severity).toUpperCase()} (CVSS ${f.cvss_score})`,
        `- **Status:** ${f.status}`,
        `- **Target / Asset:** ${f.asset || "N/A"}`,
        ``,
        `**Evidence:**`,
        `${f.evidence || "Stored inside protected ARTEX evidence vault."}`,
        ``,
        `**Recommended Remediation:**`,
        `${f.remediation || "Apply vendor patch / security hardening and request retest."}`,
        ``
      );
    });
  }

  res.json({
    filename: `artex-security-report-${safeSlug}.md`,
    markdown: lines.join("\n"),
    summary: {
      clientName,
      totalFindings: findings.length,
      counts,
    },
  });
});

// ---------------------------------------------------------------------------
// Business Operations: Revenue, Recurring Billing, Contracts/E-Sign,
// External Communications (Twilio/Resend/GHL), and Background Scheduler
// ---------------------------------------------------------------------------

function getProviderSettingsRow(org: string): ProviderSettingsRow | undefined {
  return db
    .prepare("SELECT * FROM business_provider_settings WHERE organization_id = ?")
    .get(org) as ProviderSettingsRow | undefined;
}

let schedulerTimer: ReturnType<typeof setInterval> | null = null;
const activeScheduledJobIds = new Set<string>();

async function executeScheduledJobById(
  jobId: string,
  triggerSource: "scheduler" | "manual"
): Promise<{
  runId: string;
  status: "completed" | "failed";
  summary: string;
  error: string;
}> {
  const job = db
    .prepare("SELECT * FROM scheduled_jobs WHERE id = ?")
    .get(jobId) as Record<string, unknown> | undefined;
  if (!job) {
    throw Object.assign(new Error("Scheduled job not found"), { statusCode: 404 });
  }
  const org = String(job.organization_id);
  const runId = uid();
  const startedAt = now();
  db.prepare(
    `INSERT INTO scheduled_job_runs
     (id, job_id, organization_id, trigger_source, status, summary, error, started_at, finished_at)
     VALUES (?, ?, ?, ?, 'running', '', '', ?, NULL)`
  ).run(runId, jobId, org, triggerSource, startedAt);

  let status: "completed" | "failed" = "completed";
  let summary = "";
  let errorMsg = "";

  try {
    const actionType = String(job.action_type);
    const targetId = String(job.target_id || "");
    const payload = (() => {
      try {
        return JSON.parse(String(job.payload_json || "{}")) as Record<string, unknown>;
      } catch {
        return {};
      }
    })();

    if (actionType === "retainer_billing_check") {
      const subs = db
        .prepare("SELECT id, client_name, amount, interval_unit, status FROM business_subscriptions WHERE organization_id = ?")
        .all(org) as Array<Record<string, unknown>>;
      const activeSubs = subs.filter((s) => s.status === "active");
      const mrr = activeSubs.reduce(
        (acc, s) => acc + normalizeMonthlyEquivalent(Number(s.amount || 0), String(s.interval_unit || "monthly")),
        0
      );
      const unpaidInvoices = (
        db
          .prepare("SELECT COUNT(*) AS count, COALESCE(SUM(amount), 0) AS total FROM business_invoices WHERE organization_id = ? AND status IN ('draft', 'sent')")
          .get(org) as { count: number; total: number }
      );
      summary = `Retainer check complete: ${activeSubs.length} active retainer(s), MRR $${mrr.toFixed(2)}, ${unpaidInvoices.count} open invoice(s) totaling $${Number(unpaidInvoices.total || 0).toFixed(2)}.`;
    } else if (actionType === "ghl_health_sync") {
      const ghlRow = getGhlIntegrationRow(org);
      if (!ghlRow || (!ghlRow.pit_token && !ghlRow.oauth_access_token) || !ghlRow.location_id) {
        summary = "GoHighLevel sync skipped: location or token not yet configured.";
      } else {
        const resolved = await resolveActiveGhlToken(org);
        const loc = await fetchGhlLocation(resolved.token, resolved.locationId);
        const locName = String(
          (loc.location as Record<string, unknown> | undefined)?.name || loc.name || resolved.locationId
        );
        db.prepare(
          "UPDATE ghl_integrations SET location_name = ?, last_tested_at = ?, last_test_status = 'ok', last_test_message = ?, updated_at = ? WHERE organization_id = ?"
        ).run(locName, now(), "Verified by scheduled sync", now(), org);
        summary = `GoHighLevel location "${locName}" verified via API v2.`;
      }
    } else if (actionType === "agent_task") {
      const agent = targetId
        ? (db
            .prepare("SELECT id, name FROM agents WHERE id = ? AND organization_id = ? AND enabled = 1")
            .get(targetId, org) as { id: string; name: string } | undefined)
        : undefined;
      if (!agent) {
        throw new Error("Target agent is missing or disabled for scheduled task.");
      }
      const taskId = uid();
      const ts = now();
      const taskTitle = String(payload.title || job.name || "Scheduled Agent Task").slice(0, 180);
      const taskDesc = String(payload.description || `Execute scheduled operation: ${job.name}`).slice(0, 8000);
      db.prepare("INSERT INTO tasks VALUES (?, ?, ?, ?, ?, 'queued', NULL, NULL, ?, ?, ?)").run(
        taskId,
        org,
        agent.id,
        taskTitle,
        taskDesc,
        String(job.created_by),
        ts,
        ts
      );
      await runTask(taskId, org, String(job.created_by));
      const finishedTask = db
        .prepare("SELECT status, result, error FROM tasks WHERE id = ?")
        .get(taskId) as { status: string; result?: string; error?: string } | undefined;
      if (finishedTask?.status === "failed") {
        throw new Error(finishedTask.error || "Scheduled agent task failed");
      }
      summary = `Agent "${agent.name}" completed task "${taskTitle}" (${String(finishedTask?.result || "").slice(0, 180)})`;
    } else if (actionType === "run_workflow") {
      const workflow = targetId
        ? (db
            .prepare("SELECT id, name, definition FROM workflows WHERE id = ? AND organization_id = ? AND enabled = 1")
            .get(targetId, org) as { id: string; name: string; definition: string } | undefined)
        : undefined;
      if (!workflow) {
        throw new Error("Target workflow is missing or disabled.");
      }
      const wfRunId = uid();
      db.prepare("INSERT INTO workflow_runs VALUES (?, ?, ?, 'running', NULL, NULL, ?, NULL)").run(
        wfRunId,
        workflow.id,
        org,
        now()
      );
      const steps = JSON.parse(workflow.definition) as Array<{
        agentId: string;
        title: string;
        description: string;
      }>;
      const outputs: Array<unknown> = [];
      for (const step of steps) {
        const taskId = uid();
        const ts = now();
        db.prepare("INSERT INTO tasks VALUES (?, ?, ?, ?, ?, 'queued', NULL, NULL, ?, ?, ?)").run(
          taskId,
          org,
          step.agentId,
          step.title,
          step.description,
          String(job.created_by),
          ts,
          ts
        );
        await runTask(taskId, org, String(job.created_by));
        outputs.push(db.prepare("SELECT id, title, status FROM tasks WHERE id = ?").get(taskId));
      }
      db.prepare("UPDATE workflow_runs SET status = 'completed', result = ?, finished_at = ? WHERE id = ?").run(
        JSON.stringify(outputs),
        now(),
        wfRunId
      );
      summary = `Workflow "${workflow.name}" ran ${steps.length} step(s).`;
    } else if (actionType === "stripe_billing_loop_sync") {
      const loopResult = await runAutomatedBillingLoopForOrg(org, "scheduler");
      summary = loopResult.summary;
    } else {
      throw new Error(`Unsupported scheduled action type: ${actionType}`);
    }
  } catch (err) {
    status = "failed";
    errorMsg = (err as Error).message || String(err);
    summary = errorMsg.slice(0, 500);
  }

  const finishedAt = now();
  const nextRunAt = computeNextRunIso(Number(job.interval_minutes || 60), new Date(finishedAt));
  db.prepare(
    "UPDATE scheduled_job_runs SET status = ?, summary = ?, error = ?, finished_at = ? WHERE id = ?"
  ).run(status, summary, errorMsg, finishedAt, runId);
  db.prepare(
    "UPDATE scheduled_jobs SET last_run_at = ?, next_run_at = ?, last_status = ?, last_summary = ?, updated_at = ? WHERE id = ?"
  ).run(finishedAt, nextRunAt, status, summary.slice(0, 500), finishedAt, jobId);

  return { runId, status, summary, error: errorMsg };
}

function startBackgroundScheduler() {
  if (schedulerTimer) return;
  schedulerTimer = setInterval(() => {
    const dueJobs = db
      .prepare(
        `SELECT j.id
         FROM scheduled_jobs j
         LEFT JOIN business_provider_settings s ON s.organization_id = j.organization_id
         WHERE j.enabled = 1
           AND COALESCE(s.scheduler_enabled, 1) = 1
           AND j.next_run_at <= ?
         ORDER BY j.next_run_at ASC
         LIMIT 5`
      )
      .all(now()) as Array<{ id: string }>;

    for (const row of dueJobs) {
      if (activeScheduledJobIds.has(row.id)) continue;
      activeScheduledJobIds.add(row.id);
      void executeScheduledJobById(row.id, "scheduler")
        .catch((err) => {
          console.error(
            JSON.stringify({
              level: "error",
              message: `Scheduled job ${row.id} failed: ${(err as Error).message}`,
              time: now(),
            })
          );
        })
        .finally(() => {
          activeScheduledJobIds.delete(row.id);
        });
    }
  }, 30_000);
  schedulerTimer.unref?.();
}

function buildBusinessReadinessReport(org: string) {
  const settingsRow = getProviderSettingsRow(org);
  const maskedProviders = buildMaskedProviderPayload(settingsRow);
  const secrets = resolveProviderSecrets(settingsRow);
  const ghlRow = getGhlIntegrationRow(org);
  const ghlConfigured = Boolean((ghlRow?.pit_token || ghlRow?.oauth_access_token) && ghlRow?.location_id);

  const invoiceStats = db
    .prepare(
      `SELECT
         COUNT(*) AS total,
         COALESCE(SUM(CASE WHEN status = 'paid' THEN amount ELSE 0 END), 0) AS paid_total,
         COALESCE(SUM(CASE WHEN status IN ('draft', 'sent') THEN amount ELSE 0 END), 0) AS open_total
       FROM business_invoices WHERE organization_id = ?`
    )
    .get(org) as { total: number; paid_total: number; open_total: number };

  const subStats = db
    .prepare(
      "SELECT id, amount, interval_unit, status FROM business_subscriptions WHERE organization_id = ?"
    )
    .all(org) as Array<{ id: string; amount: number; interval_unit: string; status: string }>;
  const activeSubs = subStats.filter((s) => s.status === "active");
  const mrr = activeSubs.reduce(
    (sum, s) => sum + normalizeMonthlyEquivalent(Number(s.amount || 0), s.interval_unit),
    0
  );

  const contractStats = db
    .prepare(
      `SELECT
         COUNT(*) AS total,
         COALESCE(SUM(CASE WHEN status = 'signed' THEN 1 ELSE 0 END), 0) AS signed_count
       FROM business_contracts WHERE organization_id = ?`
    )
    .get(org) as { total: number; signed_count: number };

  const jobStats = db
    .prepare(
      `SELECT
         COUNT(*) AS total,
         COALESCE(SUM(CASE WHEN enabled = 1 THEN 1 ELSE 0 END), 0) AS enabled_count
       FROM scheduled_jobs WHERE organization_id = ?`
    )
    .get(org) as { total: number; enabled_count: number };

  const commStats = db
    .prepare("SELECT COUNT(*) AS total FROM business_comm_logs WHERE organization_id = ?")
    .get(org) as { total: number };

  const stripeKeyConfigured = Boolean(secrets.stripeSecretKey);
  const stripePriceConfigured = Boolean(secrets.stripeDefaultPriceId);
  const twilioConfigured = maskedProviders.hasTwilioCredentials;
  const resendConfigured = Boolean(secrets.resendApiKey && secrets.resendFromEmail);

  const revenueConnected = stripeKeyConfigured || ghlConfigured || invoiceStats.total > 0;
  const recurringConnected =
    (stripeKeyConfigured && (stripePriceConfigured || activeSubs.length > 0)) ||
    activeSubs.length > 0;
  const contractsConnected = true; // Built-in ARTEX SHA-256 E-Signature workflow is active
  const externalCommsConnected = twilioConfigured || resendConfigured || ghlConfigured;
  const schedulerConnected = maskedProviders.schedulerEnabled;

  return {
    revenue: {
      connected: revenueConnected,
      status: stripeKeyConfigured ? "stripe_connected" : ghlConfigured ? "ghl_connected" : invoiceStats.total > 0 ? "ledger_active" : "not_configured",
      summary: stripeKeyConfigured
        ? `Stripe Checkout + ARTEX Invoice Ledger active (${invoiceStats.total} invoices, $${Number(invoiceStats.paid_total || 0).toFixed(2)} collected).`
        : ghlConfigured
        ? `GoHighLevel Invoices + ARTEX Invoice Ledger active (${invoiceStats.total} invoices).`
        : invoiceStats.total > 0
        ? `ARTEX Invoice Ledger active (${invoiceStats.total} invoices, $${Number(invoiceStats.open_total || 0).toFixed(2)} open). Connect Stripe for instant Checkout links.`
        : "Create an invoice or connect Stripe / GoHighLevel to enable revenue collection.",
      metrics: {
        stripeConfigured: stripeKeyConfigured,
        ghlConfigured,
        invoiceCount: invoiceStats.total,
        paidTotal: Number(invoiceStats.paid_total || 0),
        openTotal: Number(invoiceStats.open_total || 0),
      },
    },
    recurringRevenue: {
      connected: recurringConnected,
      status:
        stripeKeyConfigured && activeSubs.length > 0
          ? "stripe_recurring"
          : stripeKeyConfigured && stripePriceConfigured
          ? "stripe_plan_ready"
          : activeSubs.length > 0
          ? "retainer_ledger_active"
          : "not_configured",
      summary:
        activeSubs.length > 0
          ? `${activeSubs.length} active retainer plan(s) tracked ($${mrr.toFixed(2)} MRR)${stripeKeyConfigured ? " · Stripe Recurring Checkout ready" : ""}.`
          : stripeKeyConfigured && stripePriceConfigured
          ? "Stripe Subscription billing configured and ready for recurring plans."
          : "Add a recurring retainer plan or Stripe recurring billing configuration to track MRR.",
      metrics: {
        activeSubscriptions: activeSubs.length,
        totalSubscriptions: subStats.length,
        mrr: Number(mrr.toFixed(2)),
        arr: Number((mrr * 12).toFixed(2)),
        stripePriceConfigured,
      },
    },
    contracts: {
      connected: contractsConnected,
      status: maskedProviders.hasEsignWebhookSecret ? "hybrid_esign" : "artex_esign",
      summary: `ARTEX SHA-256 E-Signature & Contract workflow active (${contractStats.signed_count}/${contractStats.total} signed)${maskedProviders.hasEsignWebhookSecret ? " · Webhook verification enabled" : ""}.`,
      metrics: {
        provider: maskedProviders.contractsProvider,
        totalContracts: contractStats.total,
        signedContracts: contractStats.signed_count,
        webhookSecretConfigured: maskedProviders.hasEsignWebhookSecret,
      },
    },
    externalCommunications: {
      connected: externalCommsConnected,
      status: externalCommsConnected ? "connected" : "not_configured",
      summary: externalCommsConnected
        ? `Active channels: ${[
            twilioConfigured ? "Twilio Voice & SMS" : null,
            resendConfigured ? "Resend Email" : null,
            ghlConfigured ? "GoHighLevel Email/SMS" : null,
          ]
            .filter(Boolean)
            .join(", ")} (${commStats.total} logged dispatches).`
        : "Configure Twilio (Voice/SMS), Resend (Email), or GoHighLevel to enable outbound communications.",
      metrics: {
        twilioConfigured,
        resendConfigured,
        ghlConfigured,
        dispatchCount: commStats.total,
      },
    },
    scheduledOperations: {
      connected: schedulerConnected,
      status: schedulerConnected ? (jobStats.enabled_count > 0 ? "running" : "engine_ready") : "paused",
      summary: schedulerConnected
        ? `Background worker active (30s tick) · ${jobStats.enabled_count} enabled job(s) of ${jobStats.total} configured.`
        : "Background scheduler paused by workspace policy.",
      metrics: {
        engineRunning: Boolean(schedulerTimer),
        schedulerEnabled: maskedProviders.schedulerEnabled,
        totalJobs: jobStats.total,
        enabledJobs: jobStats.enabled_count,
      },
    },
    providers: maskedProviders,
  };
}

app.get("/api/v1/business/readiness", auth, (req: AuthedRequest, res) => {
  res.json(buildBusinessReadinessReport(orgId(req)));
});

app.get("/api/v1/business/providers", auth, (req: AuthedRequest, res) => {
  res.json(buildMaskedProviderPayload(getProviderSettingsRow(orgId(req))));
});

app.put("/api/v1/business/providers", auth, owner, (req: AuthedRequest, res) => {
  const data = z
    .object({
      revenueMode: z.enum(["stripe", "ghl", "hybrid"]).optional(),
      stripeSecretKey: z.string().max(500).optional(),
      stripeWebhookSecret: z.string().max(500).optional(),
      stripeDefaultPriceId: z.string().max(240).optional(),
      contractsProvider: z.enum(["artex_esign", "webhook_esign"]).optional(),
      esignWebhookSecret: z.string().max(500).optional(),
      esignSignerTitle: z.string().max(160).optional(),
      commsProvider: z.enum(["twilio", "resend", "ghl", "multi"]).optional(),
      twilioAccountSid: z.string().max(120).optional(),
      twilioAuthToken: z.string().max(240).optional(),
      twilioFromNumber: z.string().max(32).optional(),
      resendApiKey: z.string().max(500).optional(),
      resendFromEmail: z.string().max(254).optional(),
      schedulerEnabled: z.boolean().optional(),
      schedulerTimezone: z.string().max(64).optional(),
    })
    .parse(req.body);

  const org = orgId(req);
  const existing = getProviderSettingsRow(org);
  const ts = now();

  const nextTwilioSid =
    data.twilioAccountSid !== undefined ? data.twilioAccountSid.trim() : existing?.twilio_account_sid || "";
  if (nextTwilioSid && !/^AC[a-fA-F0-9]{32}$/.test(nextTwilioSid)) {
    res.status(400).json({ error: "Twilio Account SID must match AC followed by 32 hex characters" });
    return;
  }

  db.prepare(
    `INSERT INTO business_provider_settings (
       organization_id, revenue_mode, stripe_secret_key, stripe_webhook_secret, stripe_default_price_id,
       contracts_provider, esign_webhook_secret, esign_signer_title, comms_provider,
       twilio_account_sid, twilio_auth_token, twilio_from_number, resend_api_key, resend_from_email,
       scheduler_enabled, scheduler_timezone, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(organization_id) DO UPDATE SET
       revenue_mode = excluded.revenue_mode,
       stripe_secret_key = excluded.stripe_secret_key,
       stripe_webhook_secret = excluded.stripe_webhook_secret,
       stripe_default_price_id = excluded.stripe_default_price_id,
       contracts_provider = excluded.contracts_provider,
       esign_webhook_secret = excluded.esign_webhook_secret,
       esign_signer_title = excluded.esign_signer_title,
       comms_provider = excluded.comms_provider,
       twilio_account_sid = excluded.twilio_account_sid,
       twilio_auth_token = excluded.twilio_auth_token,
       twilio_from_number = excluded.twilio_from_number,
       resend_api_key = excluded.resend_api_key,
       resend_from_email = excluded.resend_from_email,
       scheduler_enabled = excluded.scheduler_enabled,
       scheduler_timezone = excluded.scheduler_timezone,
       updated_at = excluded.updated_at`
  ).run(
    org,
    data.revenueMode || existing?.revenue_mode || "hybrid",
    data.stripeSecretKey !== undefined ? data.stripeSecretKey.trim() : existing?.stripe_secret_key || "",
    data.stripeWebhookSecret !== undefined
      ? data.stripeWebhookSecret.trim()
      : existing?.stripe_webhook_secret || "",
    data.stripeDefaultPriceId !== undefined
      ? data.stripeDefaultPriceId.trim()
      : existing?.stripe_default_price_id || "",
    data.contractsProvider || existing?.contracts_provider || "artex_esign",
    data.esignWebhookSecret !== undefined
      ? data.esignWebhookSecret.trim()
      : existing?.esign_webhook_secret || "",
    data.esignSignerTitle !== undefined
      ? data.esignSignerTitle.trim()
      : existing?.esign_signer_title || "Authorized Security Officer",
    data.commsProvider || existing?.comms_provider || "twilio",
    nextTwilioSid,
    data.twilioAuthToken !== undefined ? data.twilioAuthToken.trim() : existing?.twilio_auth_token || "",
    data.twilioFromNumber !== undefined ? data.twilioFromNumber.trim() : existing?.twilio_from_number || "",
    data.resendApiKey !== undefined ? data.resendApiKey.trim() : existing?.resend_api_key || "",
    data.resendFromEmail !== undefined ? data.resendFromEmail.trim() : existing?.resend_from_email || "",
    data.schedulerEnabled !== undefined ? (data.schedulerEnabled ? 1 : 0) : existing?.scheduler_enabled ?? 1,
    data.schedulerTimezone !== undefined ? data.schedulerTimezone.trim() : existing?.scheduler_timezone || "UTC",
    ts
  );

  audit(org, req.user!.id, "business.providers_updated", {
    revenueMode: data.revenueMode || existing?.revenue_mode || "hybrid",
    commsProvider: data.commsProvider || existing?.comms_provider || "twilio",
  });
  res.json(buildBusinessReadinessReport(org));
});

// Invoices (One-Time Revenue & Stripe Payment Links)
app.get("/api/v1/business/invoices", auth, (req: AuthedRequest, res) => {
  const rows = db
    .prepare("SELECT * FROM business_invoices WHERE organization_id = ? ORDER BY created_at DESC LIMIT 200")
    .all(orgId(req)) as Array<Record<string, unknown>>;
  res.json(
    rows.map((r) => ({
      id: r.id,
      engagementId: r.engagement_id || "",
      clientName: r.client_name,
      clientEmail: r.client_email || "",
      title: r.title,
      amount: Number(r.amount || 0),
      currency: String(r.currency || "USD"),
      status: String(r.status || "draft"),
      provider: String(r.provider || "artex"),
      externalRef: String(r.external_ref || ""),
      paymentUrl: String(r.payment_url || ""),
      dueDate: String(r.due_date || ""),
      paidAt: r.paid_at || null,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }))
  );
});

app.post("/api/v1/business/invoices", auth, (req: AuthedRequest, res) => {
  const data = z
    .object({
      engagementId: z.string().max(128).optional().default(""),
      clientName: z.string().min(1).max(180),
      clientEmail: z.string().email().max(254).or(z.literal("")).optional().default(""),
      title: z.string().min(1).max(220),
      amount: z.number().min(0).max(100_000_000),
      currency: z.string().min(1).max(10).optional().default("USD"),
      status: z.enum(["draft", "sent", "paid", "void"]).optional().default("draft"),
      dueDate: z.string().max(64).optional().default(""),
    })
    .parse(req.body);

  const org = orgId(req);
  const id = uid();
  const ts = now();
  const paidAt = data.status === "paid" ? ts : null;

  db.prepare(
    `INSERT INTO business_invoices
     (id, organization_id, engagement_id, client_name, client_email, title, amount, currency, status, provider, external_ref, payment_url, due_date, paid_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'artex', '', '', ?, ?, ?, ?)`
  ).run(
    id,
    org,
    data.engagementId.trim(),
    data.clientName.trim(),
    data.clientEmail.trim(),
    data.title.trim(),
    data.amount,
    data.currency.trim().toUpperCase(),
    data.status,
    data.dueDate.trim(),
    paidAt,
    ts,
    ts
  );

  audit(org, req.user!.id, "business.invoice_created", { id, amount: data.amount });
  res.status(201).json({
    id,
    engagementId: data.engagementId.trim(),
    clientName: data.clientName.trim(),
    clientEmail: data.clientEmail.trim(),
    title: data.title.trim(),
    amount: data.amount,
    currency: data.currency.trim().toUpperCase(),
    status: data.status,
    provider: "artex",
    externalRef: "",
    paymentUrl: "",
    dueDate: data.dueDate.trim(),
    paidAt,
    createdAt: ts,
    updatedAt: ts,
  });
});

app.patch("/api/v1/business/invoices/:id", auth, (req: AuthedRequest, res) => {
  const data = z
    .object({
      status: z.enum(["draft", "sent", "paid", "void"]).optional(),
      amount: z.number().min(0).max(100_000_000).optional(),
      dueDate: z.string().max(64).optional(),
    })
    .parse(req.body);

  const org = orgId(req);
  const existing = db
    .prepare("SELECT * FROM business_invoices WHERE id = ? AND organization_id = ?")
    .get(req.params.id, org) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: "Invoice not found" });
    return;
  }

  const nextStatus = data.status || String(existing.status);
  const paidAt =
    nextStatus === "paid"
      ? (existing.paid_at as string | null) || now()
      : null;

  db.prepare(
    "UPDATE business_invoices SET status = ?, amount = ?, due_date = ?, paid_at = ?, updated_at = ? WHERE id = ? AND organization_id = ?"
  ).run(
    nextStatus,
    data.amount !== undefined ? data.amount : Number(existing.amount || 0),
    data.dueDate !== undefined ? data.dueDate.trim() : String(existing.due_date || ""),
    paidAt,
    now(),
    req.params.id,
    org
  );
  res.json({ updated: true, status: nextStatus, paidAt });
});

app.post(
  "/api/v1/business/invoices/:id/checkout",
  auth,
  asyncRoute(async (req, res) => {
    const org = orgId(req);
    const inv = db
      .prepare("SELECT * FROM business_invoices WHERE id = ? AND organization_id = ?")
      .get(req.params.id, org) as Record<string, unknown> | undefined;
    if (!inv) {
      res.status(404).json({ error: "Invoice not found" });
      return;
    }
    const secrets = resolveProviderSecrets(getProviderSettingsRow(org));
    if (!secrets.stripeSecretKey) {
      res.status(400).json({ error: "Configure a Stripe Secret Key in Providers first to generate a live payment link." });
      return;
    }
    const baseUrl = resolveBaseAppUrl(req);
    const checkout = await createStripeOneTimeCheckout({
      secretKey: secrets.stripeSecretKey,
      title: `${inv.client_name}: ${inv.title}`,
      clientEmail: String(inv.client_email || ""),
      amount: Number(inv.amount || 0),
      currency: String(inv.currency || "USD"),
      successUrl: `${baseUrl}/?invoice_paid=${encodeURIComponent(String(inv.id))}`,
      cancelUrl: `${baseUrl}/?invoice_cancelled=${encodeURIComponent(String(inv.id))}`,
      metadata: { organizationId: org, invoiceId: String(inv.id) },
    });

    db.prepare(
      "UPDATE business_invoices SET provider = 'stripe', external_ref = ?, payment_url = ?, status = CASE WHEN status = 'draft' THEN 'sent' ELSE status END, updated_at = ? WHERE id = ? AND organization_id = ?"
    ).run(checkout.sessionId, checkout.url, now(), inv.id, org);

    res.json({ paymentUrl: checkout.url, sessionId: checkout.sessionId });
  })
);

app.delete("/api/v1/business/invoices/:id", auth, (req: AuthedRequest, res) => {
  const result = db
    .prepare("DELETE FROM business_invoices WHERE id = ? AND organization_id = ?")
    .run(req.params.id, orgId(req));
  if (!result.changes) {
    res.status(404).json({ error: "Invoice not found" });
    return;
  }
  res.status(204).end();
});

// Recurring Revenue / Retainers
app.get("/api/v1/business/subscriptions", auth, (req: AuthedRequest, res) => {
  const rows = db
    .prepare("SELECT * FROM business_subscriptions WHERE organization_id = ? ORDER BY created_at DESC LIMIT 200")
    .all(orgId(req)) as Array<Record<string, unknown>>;
  res.json(
    rows.map((r) => ({
      id: r.id,
      engagementId: r.engagement_id || "",
      clientName: r.client_name,
      clientEmail: r.client_email || "",
      planName: r.plan_name,
      amount: Number(r.amount || 0),
      monthlyEquivalent: normalizeMonthlyEquivalent(Number(r.amount || 0), String(r.interval_unit || "monthly")),
      currency: String(r.currency || "USD"),
      intervalUnit: String(r.interval_unit || "monthly"),
      status: String(r.status || "active"),
      provider: String(r.provider || "artex"),
      externalRef: String(r.external_ref || ""),
      checkoutUrl: String(r.checkout_url || ""),
      nextBillingDate: String(r.next_billing_date || ""),
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }))
  );
});

app.post("/api/v1/business/subscriptions", auth, (req: AuthedRequest, res) => {
  const data = z
    .object({
      engagementId: z.string().max(128).optional().default(""),
      clientName: z.string().min(1).max(180),
      clientEmail: z.string().email().max(254).or(z.literal("")).optional().default(""),
      planName: z.string().min(1).max(220),
      amount: z.number().min(0).max(100_000_000),
      currency: z.string().min(1).max(10).optional().default("USD"),
      intervalUnit: z.enum(["monthly", "quarterly", "annual"]).default("monthly"),
      nextBillingDate: z.string().max(64).optional().default(""),
    })
    .parse(req.body);

  const org = orgId(req);
  const id = uid();
  const ts = now();
  const nextDate =
    data.nextBillingDate.trim() ||
    new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);

  db.prepare(
    `INSERT INTO business_subscriptions
     (id, organization_id, engagement_id, client_name, client_email, plan_name, amount, currency, interval_unit, status, provider, external_ref, checkout_url, next_billing_date, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', 'artex', '', '', ?, ?, ?)`
  ).run(
    id,
    org,
    data.engagementId.trim(),
    data.clientName.trim(),
    data.clientEmail.trim(),
    data.planName.trim(),
    data.amount,
    data.currency.trim().toUpperCase(),
    data.intervalUnit,
    nextDate,
    ts,
    ts
  );

  audit(org, req.user!.id, "business.subscription_created", { id, amount: data.amount, intervalUnit: data.intervalUnit });
  res.status(201).json({
    id,
    engagementId: data.engagementId.trim(),
    clientName: data.clientName.trim(),
    clientEmail: data.clientEmail.trim(),
    planName: data.planName.trim(),
    amount: data.amount,
    monthlyEquivalent: normalizeMonthlyEquivalent(data.amount, data.intervalUnit),
    currency: data.currency.trim().toUpperCase(),
    intervalUnit: data.intervalUnit,
    status: "active",
    provider: "artex",
    externalRef: "",
    checkoutUrl: "",
    nextBillingDate: nextDate,
    createdAt: ts,
    updatedAt: ts,
  });
});

app.patch("/api/v1/business/subscriptions/:id", auth, (req: AuthedRequest, res) => {
  const data = z
    .object({
      status: z.enum(["active", "paused", "canceled"]).optional(),
      amount: z.number().min(0).max(100_000_000).optional(),
      nextBillingDate: z.string().max(64).optional(),
    })
    .parse(req.body);

  const org = orgId(req);
  const existing = db
    .prepare("SELECT * FROM business_subscriptions WHERE id = ? AND organization_id = ?")
    .get(req.params.id, org) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: "Subscription not found" });
    return;
  }

  db.prepare(
    "UPDATE business_subscriptions SET status = ?, amount = ?, next_billing_date = ?, updated_at = ? WHERE id = ? AND organization_id = ?"
  ).run(
    data.status || String(existing.status),
    data.amount !== undefined ? data.amount : Number(existing.amount || 0),
    data.nextBillingDate !== undefined ? data.nextBillingDate.trim() : String(existing.next_billing_date || ""),
    now(),
    req.params.id,
    org
  );
  res.json({ updated: true });
});

app.post(
  "/api/v1/business/subscriptions/:id/checkout",
  auth,
  asyncRoute(async (req, res) => {
    const org = orgId(req);
    const sub = db
      .prepare("SELECT * FROM business_subscriptions WHERE id = ? AND organization_id = ?")
      .get(req.params.id, org) as Record<string, unknown> | undefined;
    if (!sub) {
      res.status(404).json({ error: "Subscription not found" });
      return;
    }
    const secrets = resolveProviderSecrets(getProviderSettingsRow(org));
    if (!secrets.stripeSecretKey) {
      res.status(400).json({ error: "Configure a Stripe Secret Key in Providers first to launch recurring checkout." });
      return;
    }
    const intervalUnit =
      sub.interval_unit === "annual"
        ? "annual"
        : sub.interval_unit === "quarterly"
        ? "quarterly"
        : "monthly";
    const baseUrl = resolveBaseAppUrl(req);
    const checkout = await createStripeRecurringCheckout({
      secretKey: secrets.stripeSecretKey,
      planName: `${sub.client_name}: ${sub.plan_name}`,
      clientEmail: String(sub.client_email || ""),
      amount: Number(sub.amount || 0),
      currency: String(sub.currency || "USD"),
      intervalUnit,
      successUrl: `${baseUrl}/?retainer_active=${encodeURIComponent(String(sub.id))}`,
      cancelUrl: `${baseUrl}/?retainer_cancelled=${encodeURIComponent(String(sub.id))}`,
      metadata: { organizationId: org, subscriptionId: String(sub.id) },
    });

    db.prepare(
      "UPDATE business_subscriptions SET provider = 'stripe', external_ref = ?, checkout_url = ?, updated_at = ? WHERE id = ? AND organization_id = ?"
    ).run(checkout.sessionId, checkout.url, now(), sub.id, org);

    res.json({ checkoutUrl: checkout.url, sessionId: checkout.sessionId });
  })
);

app.delete("/api/v1/business/subscriptions/:id", auth, (req: AuthedRequest, res) => {
  const result = db
    .prepare("DELETE FROM business_subscriptions WHERE id = ? AND organization_id = ?")
    .run(req.params.id, orgId(req));
  if (!result.changes) {
    res.status(404).json({ error: "Subscription not found" });
    return;
  }
  res.status(204).end();
});

// Contracts & Cryptographic E-Signature Workflow
app.get("/api/v1/business/contracts", auth, (req: AuthedRequest, res) => {
  const rows = db
    .prepare("SELECT * FROM business_contracts WHERE organization_id = ? ORDER BY created_at DESC LIMIT 200")
    .all(orgId(req)) as Array<Record<string, unknown>>;
  res.json(
    rows.map((c) => ({
      id: c.id,
      engagementId: c.engagement_id || "",
      clientName: c.client_name,
      clientEmail: c.client_email || "",
      contractType: String(c.contract_type || "SOW"),
      title: c.title,
      termsMarkdown: c.terms_markdown,
      contractValue: Number(c.contract_value || 0),
      currency: String(c.currency || "USD"),
      status: String(c.status || "draft"),
      signerName: String(c.signer_name || ""),
      signerEmail: String(c.signer_email || ""),
      signedAt: c.signed_at || null,
      signatureHash: String(c.signature_hash || ""),
      createdAt: c.created_at,
      updatedAt: c.updated_at,
    }))
  );
});

app.post("/api/v1/business/contracts", auth, (req: AuthedRequest, res) => {
  const data = z
    .object({
      engagementId: z.string().max(128).optional().default(""),
      clientName: z.string().min(1).max(180),
      clientEmail: z.string().email().max(254).or(z.literal("")).optional().default(""),
      contractType: z.enum(["MSA", "SOW", "NDA", "Retainer"]).default("SOW"),
      title: z.string().min(1).max(240),
      termsMarkdown: z.string().min(1).max(60_000),
      contractValue: z.number().min(0).max(100_000_000).optional().default(0),
      currency: z.string().min(1).max(10).optional().default("USD"),
    })
    .parse(req.body);

  const org = orgId(req);
  const id = uid();
  const ts = now();

  db.prepare(
    `INSERT INTO business_contracts
     (id, organization_id, engagement_id, client_name, client_email, contract_type, title, terms_markdown, contract_value, currency, status, signer_name, signer_email, signed_at, signature_hash, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', '', '', NULL, '', ?, ?)`
  ).run(
    id,
    org,
    data.engagementId.trim(),
    data.clientName.trim(),
    data.clientEmail.trim(),
    data.contractType,
    data.title.trim(),
    data.termsMarkdown,
    data.contractValue,
    data.currency.trim().toUpperCase(),
    ts,
    ts
  );

  audit(org, req.user!.id, "business.contract_created", { id, contractType: data.contractType });
  res.status(201).json({
    id,
    engagementId: data.engagementId.trim(),
    clientName: data.clientName.trim(),
    clientEmail: data.clientEmail.trim(),
    contractType: data.contractType,
    title: data.title.trim(),
    termsMarkdown: data.termsMarkdown,
    contractValue: data.contractValue,
    currency: data.currency.trim().toUpperCase(),
    status: "draft",
    signerName: "",
    signerEmail: "",
    signedAt: null,
    signatureHash: "",
    createdAt: ts,
    updatedAt: ts,
  });
});

app.patch("/api/v1/business/contracts/:id", auth, (req: AuthedRequest, res) => {
  const data = z
    .object({
      status: z.enum(["draft", "sent", "void"]).optional(),
      termsMarkdown: z.string().min(1).max(60_000).optional(),
    })
    .parse(req.body);

  const org = orgId(req);
  const existing = db
    .prepare("SELECT * FROM business_contracts WHERE id = ? AND organization_id = ?")
    .get(req.params.id, org) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: "Contract not found" });
    return;
  }
  if (existing.status === "signed" && data.termsMarkdown !== undefined) {
    res.status(400).json({ error: "Signed contracts are sealed and terms cannot be edited." });
    return;
  }

  db.prepare(
    "UPDATE business_contracts SET status = ?, terms_markdown = ?, updated_at = ? WHERE id = ? AND organization_id = ?"
  ).run(
    data.status || String(existing.status),
    data.termsMarkdown !== undefined ? data.termsMarkdown : String(existing.terms_markdown),
    now(),
    req.params.id,
    org
  );
  res.json({ updated: true });
});

app.post("/api/v1/business/contracts/:id/sign", auth, (req: AuthedRequest, res) => {
  const data = z
    .object({
      signerName: z.string().min(2).max(180),
      signerEmail: z.string().email().max(254),
      acceptedTerms: z.literal(true),
    })
    .parse(req.body);

  const org = orgId(req);
  const contract = db
    .prepare("SELECT * FROM business_contracts WHERE id = ? AND organization_id = ?")
    .get(req.params.id, org) as Record<string, unknown> | undefined;
  if (!contract) {
    res.status(404).json({ error: "Contract not found" });
    return;
  }
  if (contract.status === "void") {
    res.status(400).json({ error: "Void contracts cannot be signed." });
    return;
  }

  const signedAt = now();
  const signatureHash = computeContractSignatureSeal({
    contractId: String(contract.id),
    organizationId: org,
    title: String(contract.title),
    clientName: String(contract.client_name),
    termsMarkdown: String(contract.terms_markdown),
    signerName: data.signerName.trim(),
    signerEmail: data.signerEmail.trim(),
    signedAt,
  });

  db.prepare(
    "UPDATE business_contracts SET status = 'signed', signer_name = ?, signer_email = ?, signed_at = ?, signature_hash = ?, updated_at = ? WHERE id = ? AND organization_id = ?"
  ).run(
    data.signerName.trim(),
    data.signerEmail.trim(),
    signedAt,
    signatureHash,
    signedAt,
    req.params.id,
    org
  );

  audit(org, req.user!.id, "business.contract_signed", {
    id: req.params.id,
    signerEmail: data.signerEmail.trim(),
    signatureHash,
  });

  res.json({
    status: "signed",
    signerName: data.signerName.trim(),
    signerEmail: data.signerEmail.trim(),
    signedAt,
    signatureHash,
  });
});

app.delete("/api/v1/business/contracts/:id", auth, (req: AuthedRequest, res) => {
  const result = db
    .prepare("DELETE FROM business_contracts WHERE id = ? AND organization_id = ?")
    .run(req.params.id, orgId(req));
  if (!result.changes) {
    res.status(404).json({ error: "Contract not found" });
    return;
  }
  res.status(204).end();
});

// External Communications (Twilio Voice/SMS, Resend Email, GoHighLevel)
app.get("/api/v1/business/communications", auth, (req: AuthedRequest, res) => {
  const rows = db
    .prepare("SELECT * FROM business_comm_logs WHERE organization_id = ? ORDER BY created_at DESC LIMIT 100")
    .all(orgId(req)) as Array<Record<string, unknown>>;
  res.json(
    rows.map((r) => ({
      id: r.id,
      channel: r.channel,
      provider: r.provider,
      recipient: r.recipient,
      subject: r.subject || "",
      bodyPreview: r.body_preview || "",
      status: r.status,
      externalId: r.external_id || "",
      errorMessage: r.error_message || "",
      createdAt: r.created_at,
    }))
  );
});

app.post(
  "/api/v1/business/communications/send",
  auth,
  asyncRoute(async (req, res) => {
    const data = z
      .object({
        channel: z.enum(["email", "sms", "phone"]),
        provider: z.enum(["twilio", "resend", "ghl"]),
        recipient: z.string().min(3).max(254),
        subject: z.string().max(240).optional().default(""),
        message: z.string().min(1).max(8000),
      })
      .parse(req.body);

    const org = orgId(req);
    const secrets = resolveProviderSecrets(getProviderSettingsRow(org));
    const logId = uid();
    const ts = now();

    try {
      let externalId = "";
      if (data.provider === "twilio") {
        if (!secrets.twilioAccountSid || !secrets.twilioAuthToken || !secrets.twilioFromNumber) {
          throw Object.assign(
            new Error("Twilio Account SID, Auth Token, and From Number must be configured first."),
            { statusCode: 400 }
          );
        }
        if (data.channel === "sms") {
          const sent = await dispatchTwilioSms({
            accountSid: secrets.twilioAccountSid,
            authToken: secrets.twilioAuthToken,
            fromNumber: secrets.twilioFromNumber,
            toNumber: data.recipient.trim(),
            body: data.message,
          });
          externalId = sent.sid;
        } else if (data.channel === "phone") {
          const call = await dispatchTwilioVoiceCall({
            accountSid: secrets.twilioAccountSid,
            authToken: secrets.twilioAuthToken,
            fromNumber: secrets.twilioFromNumber,
            toNumber: data.recipient.trim(),
            spokenMessage: data.message,
          });
          externalId = call.sid;
        } else {
          throw Object.assign(new Error("Twilio supports sms or phone channels only."), { statusCode: 400 });
        }
      } else if (data.provider === "resend") {
        if (data.channel !== "email") {
          throw Object.assign(new Error("Resend supports email delivery only."), { statusCode: 400 });
        }
        if (!secrets.resendApiKey || !secrets.resendFromEmail) {
          throw Object.assign(
            new Error("Resend API Key and Verified From Email must be configured first."),
            { statusCode: 400 }
          );
        }
        if (!z.string().email().safeParse(data.recipient.trim()).success) {
          throw Object.assign(new Error("Valid recipient email address is required."), { statusCode: 400 });
        }
        const sent = await dispatchResendEmail({
          apiKey: secrets.resendApiKey,
          fromEmail: secrets.resendFromEmail,
          toEmail: data.recipient.trim(),
          subject: data.subject.trim() || "ARTEX AI Notification",
          textBody: data.message,
        });
        externalId = sent.id;
      } else {
        if (data.channel === "phone") {
          throw Object.assign(new Error("Use Twilio for direct outbound voice calls."), { statusCode: 400 });
        }
        const { token } = await resolveActiveGhlToken(org);
        const sent = await sendGhlMessage(token, {
          type: data.channel === "email" ? "Email" : "SMS",
          contactId: data.recipient.trim(),
          subject: data.subject.trim() || undefined,
          message: data.message,
        });
        externalId = String(sent.messageId || sent.id || "ghl_sent");
      }

      db.prepare(
        `INSERT INTO business_comm_logs
         (id, organization_id, channel, provider, recipient, subject, body_preview, status, external_id, error_message, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'sent', ?, '', ?)`
      ).run(
        logId,
        org,
        data.channel,
        data.provider,
        data.recipient.trim(),
        data.subject.trim(),
        data.message.slice(0, 300),
        externalId,
        ts
      );
      audit(org, req.user!.id, "business.comm_sent", {
        id: logId,
        channel: data.channel,
        provider: data.provider,
      });
      res.status(201).json({
        id: logId,
        channel: data.channel,
        provider: data.provider,
        recipient: data.recipient.trim(),
        subject: data.subject.trim(),
        bodyPreview: data.message.slice(0, 300),
        status: "sent",
        externalId,
        errorMessage: "",
        createdAt: ts,
      });
    } catch (err) {
      const msg = (err as Error).message || "Dispatch failed";
      db.prepare(
        `INSERT INTO business_comm_logs
         (id, organization_id, channel, provider, recipient, subject, body_preview, status, external_id, error_message, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'failed', '', ?, ?)`
      ).run(
        logId,
        org,
        data.channel,
        data.provider,
        data.recipient.trim(),
        data.subject.trim(),
        data.message.slice(0, 300),
        msg.slice(0, 400),
        ts
      );
      throw err;
    }
  })
);

// Scheduled Background Operations
app.get("/api/v1/business/scheduler/jobs", auth, (req: AuthedRequest, res) => {
  const rows = db
    .prepare("SELECT * FROM scheduled_jobs WHERE organization_id = ? ORDER BY created_at DESC LIMIT 100")
    .all(orgId(req)) as Array<Record<string, unknown>>;
  res.json(
    rows.map((j) => ({
      id: j.id,
      name: j.name,
      actionType: j.action_type,
      targetId: j.target_id || "",
      payloadJson: j.payload_json || "{}",
      intervalMinutes: Number(j.interval_minutes || 60),
      enabled: Number(j.enabled) === 1,
      lastRunAt: j.last_run_at || null,
      nextRunAt: j.next_run_at,
      lastStatus: String(j.last_status || "scheduled"),
      lastSummary: String(j.last_summary || ""),
      createdAt: j.created_at,
      updatedAt: j.updated_at,
    }))
  );
});

app.post("/api/v1/business/scheduler/jobs", auth, (req: AuthedRequest, res) => {
  const data = z
    .object({
      name: z.string().min(2).max(180),
      actionType: z.enum([
        "run_workflow",
        "agent_task",
        "retainer_billing_check",
        "ghl_health_sync",
        "stripe_billing_loop_sync",
      ]),
      targetId: z.string().max(128).optional().default(""),
      payloadJson: z.string().max(8000).optional().default("{}"),
      intervalMinutes: z.number().int().min(1).max(10080).default(60),
      enabled: z.boolean().optional().default(true),
    })
    .parse(req.body);

  const org = orgId(req);
  if (data.actionType === "run_workflow") {
    const wf = db
      .prepare("SELECT id FROM workflows WHERE id = ? AND organization_id = ? AND enabled = 1")
      .get(data.targetId.trim(), org);
    if (!wf) {
      res.status(400).json({ error: "Select a valid enabled workflow for run_workflow jobs." });
      return;
    }
  } else if (data.actionType === "agent_task") {
    const ag = db
      .prepare("SELECT id FROM agents WHERE id = ? AND organization_id = ? AND enabled = 1")
      .get(data.targetId.trim(), org);
    if (!ag) {
      res.status(400).json({ error: "Select a valid enabled AI agent for agent_task jobs." });
      return;
    }
  }

  const id = uid();
  const ts = now();
  const nextRunAt = computeNextRunIso(data.intervalMinutes, new Date(ts));

  db.prepare(
    `INSERT INTO scheduled_jobs
     (id, organization_id, created_by, name, action_type, target_id, payload_json, interval_minutes, enabled, last_run_at, next_run_at, last_status, last_summary, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, 'scheduled', '', ?, ?)`
  ).run(
    id,
    org,
    req.user!.id,
    data.name.trim(),
    data.actionType,
    data.targetId.trim(),
    data.payloadJson,
    data.intervalMinutes,
    data.enabled ? 1 : 0,
    nextRunAt,
    ts,
    ts
  );

  audit(org, req.user!.id, "business.scheduler_job_created", { id, actionType: data.actionType });
  res.status(201).json({
    id,
    name: data.name.trim(),
    actionType: data.actionType,
    targetId: data.targetId.trim(),
    payloadJson: data.payloadJson,
    intervalMinutes: data.intervalMinutes,
    enabled: data.enabled,
    lastRunAt: null,
    nextRunAt,
    lastStatus: "scheduled",
    lastSummary: "",
    createdAt: ts,
    updatedAt: ts,
  });
});

app.patch("/api/v1/business/scheduler/jobs/:id", auth, (req: AuthedRequest, res) => {
  const data = z
    .object({
      enabled: z.boolean().optional(),
      intervalMinutes: z.number().int().min(1).max(10080).optional(),
    })
    .parse(req.body);

  const org = orgId(req);
  const existing = db
    .prepare("SELECT * FROM scheduled_jobs WHERE id = ? AND organization_id = ?")
    .get(req.params.id, org) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: "Scheduled job not found" });
    return;
  }

  const nextInterval = data.intervalMinutes ?? Number(existing.interval_minutes || 60);
  const nextEnabled = data.enabled !== undefined ? (data.enabled ? 1 : 0) : Number(existing.enabled);
  const nextRunAt =
    data.intervalMinutes !== undefined
      ? computeNextRunIso(nextInterval)
      : String(existing.next_run_at);

  db.prepare(
    "UPDATE scheduled_jobs SET enabled = ?, interval_minutes = ?, next_run_at = ?, updated_at = ? WHERE id = ? AND organization_id = ?"
  ).run(nextEnabled, nextInterval, nextRunAt, now(), req.params.id, org);

  res.json({ updated: true, enabled: nextEnabled === 1, intervalMinutes: nextInterval, nextRunAt });
});

app.post(
  "/api/v1/business/scheduler/jobs/:id/run",
  auth,
  asyncRoute(async (req, res) => {
    const org = orgId(req);
    const existing = db
      .prepare("SELECT id FROM scheduled_jobs WHERE id = ? AND organization_id = ?")
      .get(req.params.id, org);
    if (!existing) {
      res.status(404).json({ error: "Scheduled job not found" });
      return;
    }
    const result = await executeScheduledJobById(req.params.id, "manual");
    res.json(result);
  })
);

app.delete("/api/v1/business/scheduler/jobs/:id", auth, (req: AuthedRequest, res) => {
  const result = db
    .prepare("DELETE FROM scheduled_jobs WHERE id = ? AND organization_id = ?")
    .run(req.params.id, orgId(req));
  if (!result.changes) {
    res.status(404).json({ error: "Scheduled job not found" });
    return;
  }
  res.status(204).end();
});

app.get("/api/v1/business/scheduler/runs", auth, (req: AuthedRequest, res) => {
  const rows = db
    .prepare(
      `SELECT r.*, j.name AS job_name, j.action_type
       FROM scheduled_job_runs r
       LEFT JOIN scheduled_jobs j ON j.id = r.job_id
       WHERE r.organization_id = ?
       ORDER BY r.started_at DESC
       LIMIT 60`
    )
    .all(orgId(req)) as Array<Record<string, unknown>>;
  res.json(
    rows.map((r) => ({
      id: r.id,
      jobId: r.job_id,
      jobName: r.job_name || "Job",
      actionType: r.action_type || "",
      triggerSource: r.trigger_source,
      status: r.status,
      summary: r.summary || "",
      error: r.error || "",
      startedAt: r.started_at,
      finishedAt: r.finished_at || null,
    }))
  );
});

// ---------------------------------------------------------------------------
// Revenue Model, Automated Stripe->GHL Billing Loop, Pilot & Investor Deck
// ---------------------------------------------------------------------------

function getOrgRevenueModel(org: string): RevenueModelConfig {
  const row = db
    .prepare("SELECT model_json FROM business_revenue_models WHERE organization_id = ?")
    .get(org) as { model_json?: string } | undefined;
  if (!row?.model_json) return DEFAULT_REVENUE_MODEL;
  try {
    const parsed = JSON.parse(row.model_json) as Partial<RevenueModelConfig>;
    return {
      ...DEFAULT_REVENUE_MODEL,
      ...parsed,
      costs: {
        ...DEFAULT_REVENUE_MODEL.costs,
        ...(parsed.costs || {}),
      },
      gtm: {
        ...DEFAULT_REVENUE_MODEL.gtm,
        ...(parsed.gtm || {}),
      },
      tiers: Array.isArray(parsed.tiers) && parsed.tiers.length === 4 ? parsed.tiers : DEFAULT_REVENUE_MODEL.tiers,
      validationSurvey: Array.isArray(parsed.validationSurvey) ? parsed.validationSurvey : [],
    };
  } catch {
    return DEFAULT_REVENUE_MODEL;
  }
}

async function runAutomatedBillingLoopForOrg(org: string, source: "manual" | "scheduler") {
  const secrets = resolveProviderSecrets(getProviderSettingsRow(org));
  let stripeSessionsPulled = 0;
  let invoicesUpdated = 0;
  let subscriptionsUpdated = 0;
  let ghlSynced = 0;

  if (secrets.stripeSecretKey) {
    const paidSessions = await pullRecentStripePaidSessions(secrets.stripeSecretKey);
    stripeSessionsPulled = paidSessions.length;
    for (const s of paidSessions) {
      if (s.organizationId && s.organizationId !== org) continue;
      if (s.invoiceId) {
        const res = db
          .prepare(
            "UPDATE business_invoices SET status = 'paid', paid_at = COALESCE(paid_at, ?), provider = 'stripe', external_ref = ?, updated_at = ? WHERE id = ? AND organization_id = ? AND status != 'paid'"
          )
          .run(now(), s.sessionId, now(), s.invoiceId, org);
        invoicesUpdated += res.changes;
      }
      if (s.subscriptionId) {
        const res = db
          .prepare(
            "UPDATE business_subscriptions SET status = 'active', provider = 'stripe', external_ref = ?, updated_at = ? WHERE id = ? AND organization_id = ? AND status != 'active'"
          )
          .run(s.sessionId, now(), s.subscriptionId, org);
        subscriptionsUpdated += res.changes;
      }
      const alreadyLogged = db
        .prepare("SELECT id FROM business_billing_sync_events WHERE organization_id = ? AND detail LIKE ?")
        .get(org, `%${s.sessionId}%`);
      if (!alreadyLogged) {
        const ghlRes = await syncCustomerAndBillingEventToGhl({
          org,
          source,
          eventType: "stripe.checkout.reconciled",
          customerName: s.customerName,
          customerEmail: s.customerEmail,
          amount: s.amountTotal,
          currency: s.currency,
          detail: `Reconciled Stripe session ${s.sessionId}`,
        });
        if (ghlRes.ghlSyncStatus === "synced") ghlSynced++;
      }
    }
  } else {
    // Reconcile paid ARTEX ledger invoices against GoHighLevel if GHL is configured
    const recentPaid = db
      .prepare("SELECT id, client_name, client_email, amount, currency FROM business_invoices WHERE organization_id = ? AND status = 'paid' ORDER BY updated_at DESC LIMIT 10")
      .all(org) as Array<Record<string, unknown>>;
    for (const inv of recentPaid) {
      const marker = `invoice:${inv.id}`;
      const already = db
        .prepare("SELECT id FROM business_billing_sync_events WHERE organization_id = ? AND detail LIKE ?")
        .get(org, `%${marker}%`);
      if (!already) {
        const ghlRes = await syncCustomerAndBillingEventToGhl({
          org,
          source,
          eventType: "ledger.invoice.reconciled",
          customerName: String(inv.client_name || ""),
          customerEmail: String(inv.client_email || ""),
          amount: Number(inv.amount || 0),
          currency: String(inv.currency || "USD"),
          detail: `Reconciled ${marker}`,
        });
        if (ghlRes.ghlSyncStatus === "synced") ghlSynced++;
      }
    }
  }

  const summary = secrets.stripeSecretKey
    ? `Stripe pull complete: ${stripeSessionsPulled} paid session(s) checked, ${invoicesUpdated} invoice(s) marked paid, ${subscriptionsUpdated} retainer(s) activated, ${ghlSynced} GHL CRM contact(s) synced.`
    : `Ledger-to-CRM sync complete (${ghlSynced} GHL contact(s) synced). Add Stripe Secret Key to pull live Stripe events.`;

  return {
    stripeConfigured: Boolean(secrets.stripeSecretKey),
    stripeSessionsPulled,
    invoicesUpdated,
    subscriptionsUpdated,
    ghlSynced,
    summary,
  };
}

app.get("/api/v1/business/revenue-model", auth, (req: AuthedRequest, res) => {
  const model = getOrgRevenueModel(orgId(req));
  res.json({
    model,
    projection: compute12MonthProjection(model),
  });
});

app.put("/api/v1/business/revenue-model", auth, (req: AuthedRequest, res) => {
  const schema = z.object({
    tiers: z
      .array(
        z.object({
          id: z.enum(["starter", "growth", "professional", "enterprise"]),
          name: z.string().min(1).max(60),
          userRange: z.string().min(1).max(60),
          pricePerUser: z.number().min(0).max(50_000),
          assumedSeats: z.number().int().min(1).max(100_000),
          benchmarkNote: z.string().max(180),
        })
      )
      .length(4),
    earlyAdopterDiscountPct: z.number().min(0).max(75),
    applyEarlyAdopterDiscount: z.boolean(),
    complianceExportPackPrice: z.number().min(0).max(50_000),
    compliancePackAttachRatePct: z.number().min(0).max(100),
    perScanOverageRate: z.number().min(0).max(100),
    monthlyBillableScans: z.number().min(0).max(100_000_000),
    freemiumScansPerMonth: z.number().int().min(0).max(10_000),
    applyGhlChannelSavings: z.boolean(),
    opexTargetPct: z.number().min(5).max(95),
    costs: z.object({
      cloudHosting: z.number().min(0).max(1_000_000),
      telecomSaas: z.number().min(0).max(1_000_000),
      thirdPartyApis: z.number().min(0).max(1_000_000),
      supportAndSales: z.number().min(0).max(1_000_000),
      marketing: z.number().min(0).max(1_000_000),
      complianceAudits: z.number().min(0).max(1_000_000),
      ghlPartnerSavings: z.number().min(0).max(1_000_000),
    }),
    validationSurvey: z
      .array(
        z.object({
          id: z.string().min(1).max(128),
          companyName: z.string().min(1).max(160),
          contactRole: z.string().max(120).default("Owner"),
          willingToPayPerMonth: z.number().min(0).max(100_000),
          interestedTier: z.enum(["starter", "growth", "professional", "enterprise"]),
          notes: z.string().max(1000).default(""),
          recordedAt: z.string().max(64),
        })
      )
      .max(100),
    gtm: z.object({
      betaCustomersTarget: z.number().int().min(1).max(1000),
      betaCustomersCurrent: z.number().int().min(0).max(1000),
      timeToFirstImpactDays: z.number().min(0).max(365),
      ghlMarketplaceListed: z.boolean(),
      monthlyChurnPct: z.number().min(0).max(100),
    }),
  });

  const data = schema.parse(req.body);
  const org = orgId(req);
  db.prepare(
    `INSERT INTO business_revenue_models (organization_id, model_json, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(organization_id) DO UPDATE SET model_json = excluded.model_json, updated_at = excluded.updated_at`
  ).run(org, JSON.stringify(data), now());

  audit(org, req.user!.id, "business.revenue_model_updated", {});
  res.json({
    model: data,
    projection: compute12MonthProjection(data),
  });
});

app.get("/api/v1/business/billing-loop/events", auth, (req: AuthedRequest, res) => {
  const rows = db
    .prepare(
      "SELECT * FROM business_billing_sync_events WHERE organization_id = ? ORDER BY created_at DESC LIMIT 60"
    )
    .all(orgId(req)) as Array<Record<string, unknown>>;
  res.json({
    webhookUrl: `${resolveBaseAppUrl(req)}/api/v1/billing/webhook/${encodeURIComponent(orgId(req))}`,
    events: rows.map((r) => ({
      id: r.id,
      source: r.source,
      eventType: r.event_type,
      customerName: r.customer_name || "",
      customerEmail: r.customer_email || "",
      amount: Number(r.amount || 0),
      currency: r.currency || "USD",
      ghlSyncStatus: r.ghl_sync_status,
      ghlContactId: r.ghl_contact_id || "",
      detail: r.detail || "",
      createdAt: r.created_at,
    })),
  });
});

app.post(
  "/api/v1/business/billing-loop/sync",
  auth,
  asyncRoute(async (req, res) => {
    const result = await runAutomatedBillingLoopForOrg(orgId(req), "manual");
    audit(orgId(req), req.user!.id, "business.billing_loop_synced", result);
    res.json(result);
  })
);

app.post("/api/v1/business/pilot-package", auth, (req: AuthedRequest, res) => {
  const data = z
    .object({
      clientName: z.string().min(1).max(180),
      clientEmail: z.string().email().max(254).or(z.literal("")).optional().default(""),
      pilotAmount: z.number().min(500).max(1_000_000).optional().default(5000),
      scopeSummary: z.string().max(4000).optional().default("90-Day Agency Pilot: Auto-Audit, Findings Vault & Automated Billing Integration"),
    })
    .parse(req.body);

  const org = orgId(req);
  const ts = now();
  const engagementId = uid();
  const contractId = uid();
  const invoiceId = uid();
  const cleanName = data.clientName.trim();

  const pilotTerms = [
    `# ARTEX AI — $${data.pilotAmount.toLocaleString()} Agency Pilot Statement of Work`,
    ``,
    `1. **Pilot Scope:** ${data.scopeSummary}`,
    `2. **Time-to-First-Impact Target:** Initial security scan and executive findings report delivered within 14 days of kickoff.`,
    `3. **Commercial Terms:** $${data.pilotAmount.toLocaleString()} USD pilot fee, with early-adopter eligibility (25% first-year SaaS discount upon conversion).`,
    `4. **Protected Evidence Isolation:** Vulnerability findings remain strictly inside ARTEX AI's isolated vault.`,
  ].join("\n");

  db.transaction(() => {
    db.prepare(
      `INSERT INTO business_engagements
       (id, organization_id, client_name, ghl_contact_id, ghl_opportunity_id, scope, contract_value, currency, status, plugin_ids_json, notes, created_at, updated_at)
       VALUES (?, ?, ?, '', '', ?, ?, 'USD', 'scoping', '["scopesentry","api-security","codeaudit"]', 'Created via Pilot Generator', ?, ?)`
    ).run(engagementId, org, cleanName, data.scopeSummary, data.pilotAmount, ts, ts);

    db.prepare(
      `INSERT INTO business_contracts
       (id, organization_id, engagement_id, client_name, client_email, contract_type, title, terms_markdown, contract_value, currency, status, signer_name, signer_email, signed_at, signature_hash, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'SOW', ?, ?, ?, 'USD', 'sent', '', '', NULL, '', ?, ?)`
    ).run(
      contractId,
      org,
      engagementId,
      cleanName,
      data.clientEmail.trim(),
      `${cleanName} — $${data.pilotAmount.toLocaleString()} Agency Pilot SOW`,
      pilotTerms,
      data.pilotAmount,
      ts,
      ts
    );

    db.prepare(
      `INSERT INTO business_invoices
       (id, organization_id, engagement_id, client_name, client_email, title, amount, currency, status, provider, external_ref, payment_url, due_date, paid_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'USD', 'sent', 'artex', '', '', ?, NULL, ?, ?)`
    ).run(
      invoiceId,
      org,
      engagementId,
      cleanName,
      data.clientEmail.trim(),
      `Pilot Engagement Deposit — ${cleanName}`,
      data.pilotAmount,
      new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10),
      ts,
      ts
    );
  })();

  audit(org, req.user!.id, "business.pilot_package_created", {
    engagementId,
    contractId,
    invoiceId,
    pilotAmount: data.pilotAmount,
  });

  res.status(201).json({
    engagementId,
    contractId,
    invoiceId,
    clientName: cleanName,
    pilotAmount: data.pilotAmount,
  });
});

app.post("/api/v1/business/investor-deck", auth, (req: AuthedRequest, res) => {
  const org = orgId(req);
  const orgRow = db
    .prepare("SELECT name, plan FROM organizations WHERE id = ?")
    .get(org) as { name?: string; plan?: string } | undefined;
  const model = getOrgRevenueModel(org);
  const projection = compute12MonthProjection(model);
  const m12 = projection.rows[projection.rows.length - 1];
  const m3 = projection.rows[1];

  const liveInvoicesPaid = Number(
    (
      db
        .prepare("SELECT COALESCE(SUM(amount), 0) AS total FROM business_invoices WHERE organization_id = ? AND status = 'paid'")
        .get(org) as { total: number }
    ).total || 0
  );
  const activeSubs = db
    .prepare("SELECT amount, interval_unit FROM business_subscriptions WHERE organization_id = ? AND status = 'active'")
    .all(org) as Array<{ amount: number; interval_unit: string }>;
  const liveMrr = activeSubs.reduce(
    (sum, s) => sum + normalizeMonthlyEquivalent(Number(s.amount || 0), s.interval_unit),
    0
  );

  const lines = [
    `# ${orgRow?.name || "ARTEX AI"} — 3-Slide Investor & Executive Brief`,
    `Generated: ${now()} · Validation Interviews Logged: ${model.validationSurvey.length}`,
    ``,
    `---`,
    ``,
    `## Slide 1: The Problem`,
    `- **Fragmented SMB & Mid-Market Security Operations:** Security teams and agencies juggle disconnected scanners, manual PDF reports, ad-hoc spreadsheets for invoicing/retainers, and insecure client evidence sharing.`,
    `- **Delayed Time-to-Value & Revenue Leakage:** Without automated continuous audits tied directly into CRM pipelines, agencies lose recurring retainer revenue and take >30 days to deliver initial risk value.`,
    `- **Market Gap:** Light-weight developer tools ($20-$80/user) lack CRM & contract/billing execution, while enterprise suites ($200-$500/user) price out agile agencies.`,
    ``,
    `---`,
    ``,
    `## Slide 2: The ARTEX AI Solution`,
    `- **Unified AI Security Delivery + GoHighLevel Revenue Engine:** 43 specialized security plugins (ScopeSentry, API Security, CodeAudit, Ghidra, Playwright, Patch Diff) paired with a Protected Findings Vault and native CRM sync.`,
    `- **Closed-Loop Commercial Stack (Built & Active):**`,
    `  - Automated Stripe Checkout -> GHL Customer Sync -> Retainer MRR Ledger (Current Live MRR: $${liveMrr.toLocaleString()} · Collected Invoices: $${liveInvoicesPaid.toLocaleString()}).`,
    `  - Cryptographic SHA-256 E-Signature SOW/MSA workflow + Twilio/Resend client alerts + 30s Background Operations Scheduler.`,
    `  - Optional Offline Local Ollama Bridge (127.0.0.1:11435) for privacy-sensitive engagements.`,
    ``,
    `---`,
    ``,
    `## Slide 3: TAM, Unit Economics & 12-Month Run-Rate`,
    `- **Pricing Tiers:** Starter ($${model.tiers[0].pricePerUser}/u), Growth ($${model.tiers[1].pricePerUser}/u), Professional ($${model.tiers[2].pricePerUser}/u), Enterprise ($${model.tiers[3].pricePerUser}/u) + Compliance Export ($${model.complianceExportPackPrice}/mo) + $${model.perScanOverageRate}/scan overage.`,
    `- **Cost Discipline:** Base monthly OPEX $${projection.monthlyFixedCost.toLocaleString()}/mo${model.applyGhlChannelSavings ? ` (includes -$${model.costs.ghlPartnerSavings.toLocaleString()}/mo GoHighLevel partner GTM savings)` : ""}.`,
    `- **Projected Milestones:**`,
    `  - **Month 3 (${m3.users} users):** $${m3.mrr.toLocaleString()} MRR · $${m3.grossRevenue.toLocaleString()} Gross · $${m3.netCashflow.toLocaleString()} Net`,
    `  - **Month 12 (${m12.users} users):** $${m12.mrr.toLocaleString()} MRR · $${m12.grossRevenue.toLocaleString()} Gross · $${m12.netCashflow.toLocaleString()} Net`,
    `  - **Estimated Break-Even:** ${projection.breakEvenMonth !== null ? `Month ${projection.breakEvenMonth}` : "Scale dependent"} · **Year 1 Projected Net:** $${projection.year1Net.toLocaleString()}`,
  ];

  res.json({
    filename: "artex-investor-deck-3slides.md",
    markdown: lines.join("\n"),
  });
});

app.use("/api", (_req, res) => {
  res.status(404).json({ error: "API endpoint not found" });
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
    const { createServer: createViteServer } = await import("vite");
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

  startBackgroundScheduler();

  app.listen(port, "0.0.0.0", () => {
    console.log(`ARTEX AI server running on http://0.0.0.0:${port}`);
  });
}

startServer();
