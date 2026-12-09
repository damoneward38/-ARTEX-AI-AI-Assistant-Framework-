import crypto from "node:crypto";
import type Database from "better-sqlite3";

export interface TelephonyProviderCapabilities {
  id: "twilio" | "ghl_voice";
  name: string;
  configured: boolean;
  requiresPaidAccount: boolean;
  fromNumber: string;
  supportsInbound: boolean;
  supportsOutbound: boolean;
  supportsBargeIn: boolean;
  supportsTermination: boolean;
}

export interface TelephonyCallRecord {
  id: string;
  organizationId: string;
  userId: string;
  provider: "twilio" | "ghl_voice";
  direction: "outbound" | "inbound";
  mode: "twilio_live" | "interactive_session";
  externalCallSid: string;
  fromNumber: string;
  toNumber: string;
  contactId: string;
  contactName: string;
  agentId: string;
  aiProvider: "gemini" | "ollama";
  aiModel: string;
  status: "initiating" | "ringing" | "active" | "muted" | "ended" | "failed";
  muted: boolean;
  redirectNote: string;
  pendingAction: TelephonyPendingAction | null;
  createdTaskIds: string[];
  summary: string;
  briefingMarkdown: string;
  startedAt: string;
  endedAt: string | null;
  durationSeconds: number;
  updatedAt: string;
  turns?: TelephonyTurnRecord[];
}

export interface TelephonyTurnRecord {
  id: string;
  callId: string;
  speaker: "caller" | "agent" | "operator" | "system";
  content: string;
  actionTaken: string;
  createdAt: string;
}

export interface TelephonyPendingAction {
  type: "schedule_followup" | "update_deal" | "create_task";
  title: string;
  description: string;
  scheduledFor?: string;
  contactName?: string;
  requiresConfirmation: boolean;
}

export interface TelephonyCrmSnapshot {
  matchedContact: {
    id: string;
    name: string;
    email: string;
    phone: string;
    title: string;
    leadStatus: string;
  } | null;
  deals: Array<{ id: string; name: string; status: string; value: number }>;
  engagements: Array<{ id: string; clientName: string; title: string; status: string; contractValue: number }>;
  openTasks: Array<{ id: string; title: string; status: string }>;
}

export function escapeTwimlXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export function isValidE164Phone(value: string): boolean {
  return /^\+[1-9]\d{6,14}$/.test(value.trim());
}

export function normalizePhoneDigits(phone: string): string {
  return phone.replace(/[^\d]/g, "");
}

export function computeTwilioSignature(
  authToken: string,
  fullUrl: string,
  params: Record<string, unknown>
): string {
  const keys = Object.keys(params || {}).sort();
  let data = fullUrl;
  for (const key of keys) {
    const val = params[key];
    data += key + (val === undefined || val === null ? "" : String(val));
  }
  return crypto.createHmac("sha1", authToken).update(data, "utf8").digest("base64");
}

export function verifyTwilioRequestSignature(params: {
  authToken: string;
  signatureHeader?: string;
  candidateUrls: string[];
  bodyParams: Record<string, unknown>;
}): boolean {
  const sig = (params.signatureHeader || "").trim();
  const token = params.authToken.trim();
  if (!sig || !token) return false;

  const sigBuf = Buffer.from(sig, "utf8");
  for (const url of params.candidateUrls) {
    const expected = computeTwilioSignature(token, url, params.bodyParams);
    const expBuf = Buffer.from(expected, "utf8");
    if (sigBuf.length === expBuf.length && crypto.timingSafeEqual(sigBuf, expBuf)) {
      return true;
    }
  }
  return false;
}

export function buildTwimlGatherResponse(options: {
  sayText: string;
  actionUrl?: string;
  hangup?: boolean;
  voice?: string;
}): string {
  const voice = options.voice || "alice";
  const safeSay = escapeTwimlXml(options.sayText.slice(0, 1400));

  if (options.hangup || !options.actionUrl) {
    return `<?xml version="1.0" encoding="UTF-8"?>\n<Response><Say voice="${escapeTwimlXml(voice)}">${safeSay}</Say><Hangup/></Response>`;
  }

  const safeAction = escapeTwimlXml(options.actionUrl);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<Response><Gather input="speech" speechTimeout="auto" bargeIn="true" action="${safeAction}" method="POST"><Say voice="${escapeTwimlXml(voice)}">${safeSay}</Say></Gather><Say voice="${escapeTwimlXml(voice)}">I did not catch that. Please let me know how else I can assist you, or feel free to call back anytime.</Say><Hangup/></Response>`;
}

export class TwilioTelephonyAdapter {
  readonly id = "twilio" as const;

  constructor(
    private readonly creds: {
      accountSid: string;
      authToken: string;
      fromNumber: string;
    }
  ) {}

  isConfigured(): boolean {
    return Boolean(
      this.creds.accountSid.trim() &&
        this.creds.authToken.trim() &&
        this.creds.fromNumber.trim()
    );
  }

  async initiateOutboundCall(params: {
    toNumber: string;
    voiceWebhookUrl?: string;
    statusCallbackUrl?: string;
    fallbackTwiml?: string;
  }): Promise<{ sid: string; status: string }> {
    const sid = this.creds.accountSid.trim();
    if (!/^AC[a-fA-F0-9]{32}$/.test(sid)) {
      throw Object.assign(new Error("Invalid Twilio Account SID format (expected AC...)."), {
        statusCode: 400,
      });
    }
    if (!isValidE164Phone(this.creds.fromNumber) || !isValidE164Phone(params.toNumber)) {
      throw Object.assign(new Error("Phone numbers must use E.164 format (e.g. +15551234567)."), {
        statusCode: 400,
      });
    }

    const authHeader = Buffer.from(`${sid}:${this.creds.authToken.trim()}`).toString("base64");
    const form = new URLSearchParams({
      From: this.creds.fromNumber.trim(),
      To: params.toNumber.trim(),
    });

    const isPublicWebhook = Boolean(
      params.voiceWebhookUrl &&
        /^https?:\/\//i.test(params.voiceWebhookUrl) &&
        !/127\.0\.0\.1|localhost/i.test(params.voiceWebhookUrl)
    );

    if (isPublicWebhook && params.voiceWebhookUrl) {
      form.set("Url", params.voiceWebhookUrl);
      form.set("Method", "POST");
      if (params.statusCallbackUrl) {
        form.set("StatusCallback", params.statusCallbackUrl);
        form.set("StatusCallbackMethod", "POST");
      }
    } else if (params.fallbackTwiml) {
      form.set("Twiml", params.fallbackTwiml);
    }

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
      throw Object.assign(new Error(msg.slice(0, 280)), {
        statusCode: res.status >= 400 ? res.status : 502,
      });
    }
    return {
      sid: String(data.sid || ""),
      status: String(data.status || "queued"),
    };
  }

  async terminateCall(callSid: string): Promise<{ sid: string; status: string }> {
    const sid = this.creds.accountSid.trim();
    if (!sid || !this.creds.authToken.trim() || !callSid.trim()) {
      return { sid: callSid, status: "ended" };
    }
    const authHeader = Buffer.from(`${sid}:${this.creds.authToken.trim()}`).toString("base64");
    const form = new URLSearchParams({ Status: "completed" });
    const res = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Calls/${encodeURIComponent(callSid.trim())}.json`,
      {
        method: "POST",
        headers: {
          Authorization: `Basic ${authHeader}`,
          "Content-Type": "application/x-www-form-urlencoded",
          Accept: "application/json",
        },
        body: form.toString(),
        signal: AbortSignal.timeout(10_000),
      }
    );
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    return {
      sid: String(data.sid || callSid),
      status: String(data.status || "completed"),
    };
  }
}

export class GhlVoiceAdapter {
  readonly id = "ghl_voice" as const;

  constructor(private readonly connected: boolean) {}

  getCapabilities(): TelephonyProviderCapabilities {
    return {
      id: "ghl_voice",
      name: "GoHighLevel Voice (Modular Adapter)",
      configured: this.connected,
      requiresPaidAccount: false,
      fromNumber: "",
      supportsInbound: false,
      supportsOutbound: false,
      supportsBargeIn: false,
      supportsTermination: false,
    };
  }
}

export function loadCallerCrmContext(
  db: Database.Database,
  orgId: string,
  phoneNumber: string,
  contactIdHint?: string
): TelephonyCrmSnapshot {
  const digits = normalizePhoneDigits(phoneNumber);
  const suffix = digits.length >= 7 ? digits.slice(-7) : digits;

  let matchedContact: TelephonyCrmSnapshot["matchedContact"] = null;
  if (contactIdHint) {
    const row = db
      .prepare(
        "SELECT id, first_name, last_name, email, phone, title, status AS lead_status FROM bh_contacts WHERE id = ? AND tenant_org_id = ?"
      )
      .get(contactIdHint, orgId) as Record<string, unknown> | undefined;
    if (row) {
      matchedContact = {
        id: String(row.id),
        name: `${String(row.first_name || "")} ${String(row.last_name || "")}`.trim() || "Unknown Contact",
        email: String(row.email || ""),
        phone: String(row.phone || ""),
        title: String(row.title || ""),
        leadStatus: String(row.lead_status || ""),
      };
    }
  }

  if (!matchedContact && suffix) {
    const contacts = db
      .prepare(
        "SELECT id, first_name, last_name, email, phone, title, status AS lead_status FROM bh_contacts WHERE tenant_org_id = ? LIMIT 200"
      )
      .all(orgId) as Array<Record<string, unknown>>;
    const hit = contacts.find((c) => normalizePhoneDigits(String(c.phone || "")).endsWith(suffix));
    if (hit) {
      matchedContact = {
        id: String(hit.id),
        name: `${String(hit.first_name || "")} ${String(hit.last_name || "")}`.trim() || "Unknown Contact",
        email: String(hit.email || ""),
        phone: String(hit.phone || ""),
        title: String(hit.title || ""),
        leadStatus: String(hit.lead_status || ""),
      };
    }
  }

  const deals = (
    db
      .prepare(
        "SELECT id, name, status, value FROM bh_deals WHERE tenant_org_id = ? ORDER BY updated_at DESC LIMIT 8"
      )
      .all(orgId) as Array<Record<string, unknown>>
  ).map((d) => ({
    id: String(d.id),
    name: String(d.name || "Untitled Deal"),
    status: String(d.status || "open"),
    value: Number(d.value || 0),
  }));

  const engagements = (
    db
      .prepare(
        "SELECT id, client_name, scope AS title, status, contract_value FROM business_engagements WHERE organization_id = ? ORDER BY updated_at DESC LIMIT 8"
      )
      .all(orgId) as Array<Record<string, unknown>>
  ).map((e) => ({
    id: String(e.id),
    clientName: String(e.client_name || ""),
    title: String(e.title || ""),
    status: String(e.status || "active"),
    contractValue: Number(e.contract_value || 0),
  }));

  const openTasks = (
    db
      .prepare(
        "SELECT id, title, status FROM tasks WHERE organization_id = ? ORDER BY created_at DESC LIMIT 10"
      )
      .all(orgId) as Array<Record<string, unknown>>
  ).map((t) => ({
    id: String(t.id),
    title: String(t.title || ""),
    status: String(t.status || "queued"),
  }));

  return { matchedContact, deals, engagements, openTasks };
}

export function buildTelephonySystemPrompt(params: {
  orgName: string;
  direction: "outbound" | "inbound";
  agentName?: string;
  agentRolePrompt?: string;
  crm: TelephonyCrmSnapshot;
  redirectNote?: string;
  pendingAction?: TelephonyPendingAction | null;
}): string {
  const crmLines: string[] = [];
  if (params.crm.matchedContact) {
    const c = params.crm.matchedContact;
    crmLines.push(
      `Matched Caller Contact: ${c.name} (${c.title || "Client"}, status: ${c.leadStatus || "active"}, email: ${c.email || "n/a"}, phone: ${c.phone})`
    );
  }
  if (params.crm.deals.length > 0) {
    crmLines.push(
      `Active CRM Deals: ${params.crm.deals.slice(0, 5).map((d) => `${d.name} ($${d.value}, ${d.status})`).join("; ")}`
    );
  }
  if (params.crm.engagements.length > 0) {
    crmLines.push(
      `Client Engagements: ${params.crm.engagements.slice(0, 4).map((e) => `${e.clientName} - ${e.title} (${e.status})`).join("; ")}`
    );
  }
  if (params.crm.openTasks.length > 0) {
    crmLines.push(
      `Recent Tasks: ${params.crm.openTasks.slice(0, 4).map((t) => `${t.title} [${t.status}]`).join("; ")}`
    );
  }

  return [
    `You are ${params.agentName || "ARTEX Voice Specialist"}, an executive AI voice communications agent representing ${params.orgName}.`,
    `Call Direction: ${params.direction}.`,
    params.agentRolePrompt ? `Agent Role Directives: ${params.agentRolePrompt}` : "",
    crmLines.length > 0 ? `CRM Context:\n${crmLines.join("\n")}` : "CRM Context: No existing contact record matched yet.",
    params.redirectNote
      ? `LIVE OPERATOR REDIRECT INSTRUCTION (highest priority): ${params.redirectNote}`
      : "",
    params.pendingAction
      ? `AWAITING USER CONFIRMATION: Action "${params.pendingAction.title}" (${params.pendingAction.type}) is pending confirmation. Ask or confirm clearly before executing.`
      : "",
    "Voice Rules:",
    "- Speak naturally, clearly, and concisely (1-3 short spoken sentences, no markdown formatting or bullet symbols).",
    "- Never read internal brackets or tags aloud; put spoken words first.",
    "- If the user asks to create a task, schedule an appointment/follow-up, or take a business action, you may append ONE hidden tag at the very end on a new line:",
    '  <ACTION>{"type":"create_task"|"schedule_followup","title":"short title","description":"concise details","scheduledFor":"optional time","requiresConfirmation":false|true}</ACTION>',
    "- Set requiresConfirmation: true for appointment bookings, contract/billing changes, or pipeline updates so an authorized operator confirms first.",
    "- If the user clearly says goodbye or asks to end the call, append <END_CALL/> at the very end.",
  ]
    .filter(Boolean)
    .join("\n");
}

export function parseAgentSpokenOutput(rawText: string, callerUtterance: string): {
  spokenReply: string;
  action: TelephonyPendingAction | null;
  hangupRequested: boolean;
} {
  const hangupRequested = /<END_CALL\s*\/?>/i.test(rawText) || /\b(goodbye|hang up|end the call|end call)\b/i.test(callerUtterance);
  let action: TelephonyPendingAction | null = null;

  const actionMatch = rawText.match(/<ACTION>([\s\S]*?)<\/ACTION>/i);
  if (actionMatch?.[1]) {
    try {
      const parsed = JSON.parse(actionMatch[1].trim()) as {
        type?: unknown;
        title?: unknown;
        description?: unknown;
        scheduledFor?: unknown;
        requiresConfirmation?: unknown;
      };
      if (typeof parsed.title === "string" && parsed.title.trim()) {
        const type =
          parsed.type === "schedule_followup" || parsed.type === "update_deal"
            ? parsed.type
            : "create_task";
        action = {
          type,
          title: parsed.title.trim().slice(0, 140),
          description:
            typeof parsed.description === "string" && parsed.description.trim()
              ? parsed.description.trim().slice(0, 600)
              : callerUtterance.slice(0, 400),
          scheduledFor: typeof parsed.scheduledFor === "string" ? parsed.scheduledFor.trim() : undefined,
          requiresConfirmation:
            type === "schedule_followup" || type === "update_deal"
              ? parsed.requiresConfirmation !== false
              : Boolean(parsed.requiresConfirmation),
        };
      }
    } catch {
      // Ignore malformed tag; fall back to deterministic intent detection below
    }
  }

  if (!action) {
    const lower = callerUtterance.toLowerCase();
    if (/(schedule|book|appointment|meeting|follow[\s-]?up call|calendar)/i.test(lower)) {
      action = {
        type: "schedule_followup",
        title: `Follow-up Appointment: ${callerUtterance.slice(0, 72)}`,
        description: `Spoken request: "${callerUtterance.slice(0, 400)}"`,
        requiresConfirmation: true,
      };
    } else if (/(create a task|add task|todo|action item|remind|follow up on)/i.test(lower)) {
      action = {
        type: "create_task",
        title: `Voice Task: ${callerUtterance.slice(0, 72)}`,
        description: `Captured from voice call: "${callerUtterance.slice(0, 400)}"`,
        requiresConfirmation: false,
      };
    }
  }

  const cleaned = rawText
    .replace(/<ACTION>[\s\S]*?<\/ACTION>/gi, "")
    .replace(/<END_CALL\s*\/?>/gi, "")
    .replace(/\*\*/g, "")
    .trim();

  return {
    spokenReply: cleaned || "Understood. I have noted that for your team.",
    action,
    hangupRequested,
  };
}

export function formatCallRow(
  row: Record<string, unknown>,
  turns?: Array<Record<string, unknown>>
): TelephonyCallRecord {
  let pendingAction: TelephonyPendingAction | null = null;
  if (typeof row.pending_action_json === "string" && row.pending_action_json.trim()) {
    try {
      pendingAction = JSON.parse(row.pending_action_json) as TelephonyPendingAction;
    } catch {
      pendingAction = null;
    }
  }
  let createdTaskIds: string[] = [];
  if (typeof row.created_task_ids === "string" && row.created_task_ids.trim()) {
    try {
      const parsed = JSON.parse(row.created_task_ids);
      if (Array.isArray(parsed)) createdTaskIds = parsed.map(String);
    } catch {
      createdTaskIds = [];
    }
  }

  return {
    id: String(row.id),
    organizationId: String(row.organization_id),
    userId: String(row.user_id || ""),
    provider: row.provider === "ghl_voice" ? "ghl_voice" : "twilio",
    direction: row.direction === "inbound" ? "inbound" : "outbound",
    mode: row.mode === "twilio_live" ? "twilio_live" : "interactive_session",
    externalCallSid: String(row.external_call_sid || ""),
    fromNumber: String(row.from_number || ""),
    toNumber: String(row.to_number || ""),
    contactId: String(row.contact_id || ""),
    contactName: String(row.contact_name || ""),
    agentId: String(row.agent_id || ""),
    aiProvider: row.ai_provider === "ollama" ? "ollama" : "gemini",
    aiModel: String(row.ai_model || ""),
    status: (String(row.status || "active") as TelephonyCallRecord["status"]),
    muted: Number(row.muted || 0) === 1,
    redirectNote: String(row.redirect_note || ""),
    pendingAction,
    createdTaskIds,
    summary: String(row.summary || ""),
    briefingMarkdown: String(row.briefing_markdown || ""),
    startedAt: String(row.started_at || row.updated_at || ""),
    endedAt: row.ended_at ? String(row.ended_at) : null,
    durationSeconds: Number(row.duration_seconds || 0),
    updatedAt: String(row.updated_at || ""),
    ...(turns
      ? {
          turns: turns.map((t) => ({
            id: String(t.id),
            callId: String(t.call_id),
            speaker: (String(t.speaker || "agent") as TelephonyTurnRecord["speaker"]),
            content: String(t.content || ""),
            actionTaken: String(t.action_taken || ""),
            createdAt: String(t.created_at || ""),
          })),
        }
      : {}),
  };
}
