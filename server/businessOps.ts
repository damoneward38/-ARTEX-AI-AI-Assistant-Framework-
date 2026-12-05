import crypto from "node:crypto";
import Stripe from "stripe";
import { maskSecret } from "./ghl.ts";

export interface ProviderSettingsRow {
  organization_id: string;
  revenue_mode: string;
  stripe_secret_key: string;
  stripe_webhook_secret: string;
  stripe_default_price_id: string;
  contracts_provider: string;
  esign_webhook_secret: string;
  esign_signer_title: string;
  comms_provider: string;
  twilio_account_sid: string;
  twilio_auth_token: string;
  twilio_from_number: string;
  resend_api_key: string;
  resend_from_email: string;
  scheduler_enabled: number;
  scheduler_timezone: string;
  updated_at: string;
}

export interface MaskedProviderSettingsPayload {
  revenueMode: "stripe" | "ghl" | "hybrid";
  hasStripeSecretKey: boolean;
  stripeSecretKeyPreview: string;
  stripeViaEnv: boolean;
  hasStripeWebhookSecret: boolean;
  stripeWebhookSecretPreview: string;
  stripeDefaultPriceId: string;
  contractsProvider: "artex_esign" | "webhook_esign";
  hasEsignWebhookSecret: boolean;
  esignWebhookSecretPreview: string;
  esignSignerTitle: string;
  commsProvider: "twilio" | "resend" | "ghl" | "multi";
  hasTwilioCredentials: boolean;
  twilioAccountSidPreview: string;
  twilioFromNumber: string;
  twilioViaEnv: boolean;
  hasResendKey: boolean;
  resendKeyPreview: string;
  resendFromEmail: string;
  resendViaEnv: boolean;
  schedulerEnabled: boolean;
  schedulerTimezone: string;
  updatedAt: string | null;
}

export interface ResolvedProviderSecrets {
  stripeSecretKey: string;
  stripeWebhookSecret: string;
  stripeDefaultPriceId: string;
  esignWebhookSecret: string;
  twilioAccountSid: string;
  twilioAuthToken: string;
  twilioFromNumber: string;
  resendApiKey: string;
  resendFromEmail: string;
}

function cleanStr(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export function resolveProviderSecrets(row?: Partial<ProviderSettingsRow> | null): ResolvedProviderSecrets {
  return {
    stripeSecretKey: cleanStr(row?.stripe_secret_key) || cleanStr(process.env.STRIPE_SECRET_KEY),
    stripeWebhookSecret:
      cleanStr(row?.stripe_webhook_secret) || cleanStr(process.env.STRIPE_WEBHOOK_SECRET),
    stripeDefaultPriceId:
      cleanStr(row?.stripe_default_price_id) || cleanStr(process.env.STRIPE_PRICE_ID),
    esignWebhookSecret:
      cleanStr(row?.esign_webhook_secret) || cleanStr(process.env.ESIGN_WEBHOOK_SECRET),
    twilioAccountSid:
      cleanStr(row?.twilio_account_sid) || cleanStr(process.env.TWILIO_ACCOUNT_SID),
    twilioAuthToken:
      cleanStr(row?.twilio_auth_token) || cleanStr(process.env.TWILIO_AUTH_TOKEN),
    twilioFromNumber:
      cleanStr(row?.twilio_from_number) || cleanStr(process.env.TWILIO_PHONE_NUMBER),
    resendApiKey: cleanStr(row?.resend_api_key) || cleanStr(process.env.RESEND_API_KEY),
    resendFromEmail:
      cleanStr(row?.resend_from_email) || cleanStr(process.env.RESEND_FROM_EMAIL),
  };
}

export function buildMaskedProviderPayload(
  row?: Partial<ProviderSettingsRow> | null
): MaskedProviderSettingsPayload {
  const secrets = resolveProviderSecrets(row);
  const revenueMode =
    row?.revenue_mode === "stripe" || row?.revenue_mode === "ghl" ? row.revenue_mode : "hybrid";
  const contractsProvider =
    row?.contracts_provider === "webhook_esign" ? "webhook_esign" : "artex_esign";
  const commsProvider =
    row?.comms_provider === "resend" ||
    row?.comms_provider === "ghl" ||
    row?.comms_provider === "multi"
      ? row.comms_provider
      : "twilio";

  const hasTwilio = Boolean(
    secrets.twilioAccountSid && secrets.twilioAuthToken && secrets.twilioFromNumber
  );

  return {
    revenueMode,
    hasStripeSecretKey: Boolean(secrets.stripeSecretKey),
    stripeSecretKeyPreview: maskSecret(secrets.stripeSecretKey),
    stripeViaEnv: !cleanStr(row?.stripe_secret_key) && Boolean(cleanStr(process.env.STRIPE_SECRET_KEY)),
    hasStripeWebhookSecret: Boolean(secrets.stripeWebhookSecret),
    stripeWebhookSecretPreview: maskSecret(secrets.stripeWebhookSecret),
    stripeDefaultPriceId: secrets.stripeDefaultPriceId,
    contractsProvider,
    hasEsignWebhookSecret: Boolean(secrets.esignWebhookSecret),
    esignWebhookSecretPreview: maskSecret(secrets.esignWebhookSecret),
    esignSignerTitle: cleanStr(row?.esign_signer_title) || "Authorized Security Officer",
    commsProvider,
    hasTwilioCredentials: hasTwilio,
    twilioAccountSidPreview: maskSecret(secrets.twilioAccountSid),
    twilioFromNumber: secrets.twilioFromNumber,
    twilioViaEnv:
      !cleanStr(row?.twilio_account_sid) && Boolean(cleanStr(process.env.TWILIO_ACCOUNT_SID)),
    hasResendKey: Boolean(secrets.resendApiKey),
    resendKeyPreview: maskSecret(secrets.resendApiKey),
    resendFromEmail: secrets.resendFromEmail,
    resendViaEnv: !cleanStr(row?.resend_api_key) && Boolean(cleanStr(process.env.RESEND_API_KEY)),
    schedulerEnabled: row?.scheduler_enabled !== 0,
    schedulerTimezone: cleanStr(row?.scheduler_timezone) || "UTC",
    updatedAt: row?.updated_at || null,
  };
}

export function computeContractSignatureSeal(params: {
  contractId: string;
  organizationId: string;
  title: string;
  clientName: string;
  termsMarkdown: string;
  signerName: string;
  signerEmail: string;
  signedAt: string;
}): string {
  const canonical = JSON.stringify({
    contractId: params.contractId,
    organizationId: params.organizationId,
    title: params.title,
    clientName: params.clientName,
    termsSha256: crypto.createHash("sha256").update(params.termsMarkdown).digest("hex"),
    signerName: params.signerName,
    signerEmail: params.signerEmail.toLowerCase(),
    signedAt: params.signedAt,
  });
  return crypto.createHash("sha256").update(canonical).digest("hex");
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function isValidE164Phone(value: string): boolean {
  return /^\+[1-9]\d{6,14}$/.test(value.trim());
}

export async function dispatchTwilioSms(params: {
  accountSid: string;
  authToken: string;
  fromNumber: string;
  toNumber: string;
  body: string;
}): Promise<{ sid: string; status: string }> {
  const sid = params.accountSid.trim();
  if (!/^AC[a-fA-F0-9]{32}$/.test(sid)) {
    throw Object.assign(new Error("Invalid Twilio Account SID format (expected AC...)"), {
      statusCode: 400,
    });
  }
  if (!isValidE164Phone(params.fromNumber) || !isValidE164Phone(params.toNumber)) {
    throw Object.assign(new Error("Phone numbers must use E.164 format (e.g. +15551234567)"), {
      statusCode: 400,
    });
  }

  const authHeader = Buffer.from(`${sid}:${params.authToken.trim()}`).toString("base64");
  const form = new URLSearchParams({
    From: params.fromNumber.trim(),
    To: params.toNumber.trim(),
    Body: params.body.slice(0, 1600),
  });

  const res = await fetch(
    `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`,
    {
      method: "POST",
      headers: {
        Authorization: `Basic ${authHeader}`,
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
      },
      body: form.toString(),
      signal: AbortSignal.timeout(15_000),
    }
  );
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const msg =
      (typeof data.message === "string" && data.message) ||
      `Twilio SMS request failed with HTTP ${res.status}`;
    throw Object.assign(new Error(msg.slice(0, 280)), { statusCode: res.status >= 400 ? res.status : 502 });
  }
  return {
    sid: String(data.sid || ""),
    status: String(data.status || "queued"),
  };
}

export async function dispatchTwilioVoiceCall(params: {
  accountSid: string;
  authToken: string;
  fromNumber: string;
  toNumber: string;
  spokenMessage: string;
}): Promise<{ sid: string; status: string }> {
  const sid = params.accountSid.trim();
  if (!/^AC[a-fA-F0-9]{32}$/.test(sid)) {
    throw Object.assign(new Error("Invalid Twilio Account SID format (expected AC...)"), {
      statusCode: 400,
    });
  }
  if (!isValidE164Phone(params.fromNumber) || !isValidE164Phone(params.toNumber)) {
    throw Object.assign(new Error("Phone numbers must use E.164 format (e.g. +15551234567)"), {
      statusCode: 400,
    });
  }

  const twiml = `<Response><Say voice="alice">${escapeXml(params.spokenMessage.slice(0, 1200))}</Say></Response>`;
  const authHeader = Buffer.from(`${sid}:${params.authToken.trim()}`).toString("base64");
  const form = new URLSearchParams({
    From: params.fromNumber.trim(),
    To: params.toNumber.trim(),
    Twiml: twiml,
  });

  const res = await fetch(
    `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Calls.json`,
    {
      method: "POST",
      headers: {
        Authorization: `Basic ${authHeader}`,
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
      },
      body: form.toString(),
      signal: AbortSignal.timeout(15_000),
    }
  );
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const msg =
      (typeof data.message === "string" && data.message) ||
      `Twilio Voice Call failed with HTTP ${res.status}`;
    throw Object.assign(new Error(msg.slice(0, 280)), { statusCode: res.status >= 400 ? res.status : 502 });
  }
  return {
    sid: String(data.sid || ""),
    status: String(data.status || "queued"),
  };
}

export async function dispatchResendEmail(params: {
  apiKey: string;
  fromEmail: string;
  toEmail: string;
  subject: string;
  textBody: string;
}): Promise<{ id: string }> {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${params.apiKey.trim()}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      from: params.fromEmail.trim(),
      to: [params.toEmail.trim()],
      subject: params.subject.trim() || "ARTEX AI Notification",
      text: params.textBody,
    }),
    signal: AbortSignal.timeout(15_000),
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const msg =
      (typeof data.message === "string" && data.message) ||
      (typeof data.error === "string" && data.error) ||
      `Resend Email failed with HTTP ${res.status}`;
    throw Object.assign(new Error(msg.slice(0, 280)), { statusCode: res.status >= 400 ? res.status : 502 });
  }
  return { id: String(data.id || "") };
}

export async function createStripeOneTimeCheckout(params: {
  secretKey: string;
  title: string;
  clientEmail?: string;
  amount: number;
  currency: string;
  successUrl: string;
  cancelUrl: string;
  metadata: Record<string, string>;
}): Promise<{ sessionId: string; url: string }> {
  const client = new Stripe(params.secretKey.trim());
  const session = await client.checkout.sessions.create({
    mode: "payment",
    customer_email: params.clientEmail?.trim() || undefined,
    line_items: [
      {
        price_data: {
          currency: params.currency.toLowerCase(),
          product_data: {
            name: params.title.slice(0, 180),
          },
          unit_amount: Math.max(50, Math.round(params.amount * 100)),
        },
        quantity: 1,
      },
    ],
    success_url: params.successUrl,
    cancel_url: params.cancelUrl,
    metadata: params.metadata,
  });
  return { sessionId: session.id, url: session.url || "" };
}

export async function createStripeRecurringCheckout(params: {
  secretKey: string;
  planName: string;
  clientEmail?: string;
  amount: number;
  currency: string;
  intervalUnit: "monthly" | "quarterly" | "annual";
  successUrl: string;
  cancelUrl: string;
  metadata: Record<string, string>;
}): Promise<{ sessionId: string; url: string }> {
  const client = new Stripe(params.secretKey.trim());
  const recurring: Stripe.Checkout.SessionCreateParams.LineItem.PriceData.Recurring =
    params.intervalUnit === "annual"
      ? { interval: "year", interval_count: 1 }
      : params.intervalUnit === "quarterly"
      ? { interval: "month", interval_count: 3 }
      : { interval: "month", interval_count: 1 };

  const session = await client.checkout.sessions.create({
    mode: "subscription",
    customer_email: params.clientEmail?.trim() || undefined,
    line_items: [
      {
        price_data: {
          currency: params.currency.toLowerCase(),
          product_data: {
            name: params.planName.slice(0, 180),
          },
          unit_amount: Math.max(50, Math.round(params.amount * 100)),
          recurring,
        },
        quantity: 1,
      },
    ],
    success_url: params.successUrl,
    cancel_url: params.cancelUrl,
    metadata: params.metadata,
  });
  return { sessionId: session.id, url: session.url || "" };
}

export function normalizeMonthlyEquivalent(
  amount: number,
  intervalUnit: string
): number {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  if (intervalUnit === "annual") return Number((amount / 12).toFixed(2));
  if (intervalUnit === "quarterly") return Number((amount / 3).toFixed(2));
  return Number(amount.toFixed(2));
}

export function computeNextRunIso(intervalMinutes: number, fromDate = new Date()): string {
  const clamped = Math.max(1, Math.min(10080, Math.round(intervalMinutes)));
  return new Date(fromDate.getTime() + clamped * 60_000).toISOString();
}

export async function pullRecentStripePaidSessions(secretKey: string): Promise<
  Array<{
    sessionId: string;
    paymentStatus: string;
    amountTotal: number;
    currency: string;
    customerEmail: string;
    customerName: string;
    invoiceId: string;
    subscriptionId: string;
    organizationId: string;
  }>
> {
  const client = new Stripe(secretKey.trim());
  const list = await client.checkout.sessions.list({ limit: 25 });
  return list.data
    .filter((s) => s.payment_status === "paid" || s.status === "complete")
    .map((s) => ({
      sessionId: s.id,
      paymentStatus: String(s.payment_status || s.status || "paid"),
      amountTotal: Number((Number(s.amount_total || 0) / 100).toFixed(2)),
      currency: String(s.currency || "usd").toUpperCase(),
      customerEmail: String(s.customer_details?.email || s.customer_email || ""),
      customerName: String(s.customer_details?.name || ""),
      invoiceId: String(s.metadata?.invoiceId || ""),
      subscriptionId: String(s.metadata?.subscriptionId || ""),
      organizationId: String(s.metadata?.organizationId || ""),
    }));
}

