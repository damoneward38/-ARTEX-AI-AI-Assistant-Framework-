import type Database from "better-sqlite3";
import { ThinkingLevel, Type } from "@google/genai";
import type { Content, FunctionDeclaration, GenerateContentResponse, GoogleGenAI } from "@google/genai";
import {
  isValidPluginId,
  PLUGIN_IDS,
} from "../src/shared/plugins.ts";
import type {
  PluginId,
  WorkspaceAction,
  WorkspaceClientContext,
  WorkspaceTabId,
} from "../src/shared/plugins.ts";
import { GHL_CORE_CHECKLIST } from "../src/shared/businessCatalog.ts";
import {
  createGhlContact,
  createGhlOpportunity,
  fetchGhlLocation,
  listGhlContacts,
  listGhlPipelines,
  searchGhlConversations,
  searchGhlOpportunities,
  sendGhlMessage,
} from "./ghl.ts";
import {
  createLocalGhlContact,
  createLocalGhlOpportunity,
  createLocalGhlPage,
  deleteLocalGhlPage,
  ensureDefaultLocalCalendars,
  ensureDefaultLocalGhlPipeline,
  listLocalGhlContacts,
  listLocalGhlConversations,
  listLocalGhlInvoices,
  listLocalGhlOpportunities,
  listLocalGhlPages,
  sendLocalGhlMessage,
  updateLocalGhlPage,
} from "./localGhlStore.ts";
import type { LocalPageTemplateId } from "./localGhlStore.ts";

const VALID_TABS: ReadonlySet<WorkspaceTabId> = new Set([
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
]);

type BusinessSectionId = NonNullable<Extract<WorkspaceAction, { type: "navigate" }>["businessSection"]>;
type NativeSubTabId = NonNullable<Extract<WorkspaceAction, { type: "navigate" }>["nativeSubTab"]>;
type GhlPanelId = NonNullable<Extract<WorkspaceAction, { type: "navigate" }>["ghlPanel"]>;

const VALID_BUSINESS_SECTIONS: ReadonlySet<BusinessSectionId> = new Set([
  "native",
  "ghl",
  "revenue",
  "model",
  "contracts",
  "comms",
  "telephony",
  "engagements",
  "ollama",
  "checklist",
]);

const VALID_NATIVE_SUBTABS: ReadonlySet<NativeSubTabId> = new Set([
  "crm",
  "commerce",
  "vault",
  "contracts",
  "comms",
  "checklist",
]);

const VALID_GHL_PANELS: ReadonlySet<GhlPanelId> = new Set([
  "contacts",
  "opportunities",
  "invoices",
  "calendars",
  "conversations",
  "webhooks",
  "sites",
]);

const VALID_CHECKLIST_KEYS = new Set(GHL_CORE_CHECKLIST.map((item) => item.key));

const VALID_PROVIDERS = new Set(["gemini", "openai", "anthropic", "ollama"]);
const VALID_PLANS = new Set([
  "free",
  "core-essential",
  "core-integrations",
  "core-enterprise",
  "api-only",
  "white-label",
]);

const DEFAULT_MODELS: Record<string, string> = {
  gemini: "gemini-4-hydrogen",
  openai: "gpt-4o-mini",
  anthropic: "claude-3-5-haiku-latest",
  ollama: "qwen2.5:0.5b",
};

function parsePluginList(raw: unknown): PluginId[] {
  if (!Array.isArray(raw)) return [];
  return Array.from(
    new Set(
      raw.filter(
        (item): item is PluginId => typeof item === "string" && isValidPluginId(item)
      )
    )
  ).slice(0, 10);
}

function parsePluginIdsJson(raw?: string | null): PluginId[] {
  if (!raw) return [];
  try {
    return parsePluginList(JSON.parse(raw));
  } catch {
    return [];
  }
}

export function buildWorkspaceSnapshotText(
  db: Database.Database,
  organizationId: string,
  userId: string,
  clientContext?: WorkspaceClientContext
): string {
  const org = db
    .prepare("SELECT id, name, plan, brand_voice FROM organizations WHERE id = ?")
    .get(organizationId) as
    | { id: string; name: string; plan: string; brand_voice?: string }
    | undefined;

  const user = db
    .prepare("SELECT id, email, role FROM users WHERE id = ?")
    .get(userId) as { id: string; email: string; role: string } | undefined;

  const agents = db
    .prepare(
      "SELECT id, name, role, provider, model, enabled, plugin_ids, created_at FROM agents WHERE organization_id = ? ORDER BY created_at DESC LIMIT 30"
    )
    .all(organizationId) as Array<{
    id: string;
    name: string;
    role: string;
    provider: string;
    model: string;
    enabled: number;
    plugin_ids: string | null;
    created_at: string;
  }>;

  const tasks = db
    .prepare(
      "SELECT id, title, status, agent_id, substr(description, 1, 140) AS description_preview, substr(COALESCE(result, ''), 1, 160) AS result_preview, created_at FROM tasks WHERE organization_id = ? ORDER BY created_at DESC LIMIT 15"
    )
    .all(organizationId) as Array<{
    id: string;
    title: string;
    status: string;
    agent_id: string | null;
    description_preview: string;
    result_preview: string;
    created_at: string;
  }>;

  const conversations = db
    .prepare(
      `SELECT c.id, c.title, c.created_at,
              (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id) AS msg_count,
              (SELECT substr(content, 1, 120) FROM messages m WHERE m.conversation_id = c.id ORDER BY created_at DESC LIMIT 1) AS last_msg
       FROM conversations c
       WHERE c.organization_id = ? AND c.user_id = ?
       ORDER BY c.created_at DESC LIMIT 25`
    )
    .all(organizationId, userId) as Array<{
    id: string;
    title: string;
    created_at: string;
    msg_count: number;
    last_msg: string | null;
  }>;

  const memories = db
    .prepare(
      `SELECT id, scope, substr(content, 1, 200) AS content_preview, created_at
       FROM memories
       WHERE organization_id = ? AND (scope = 'shared' OR user_id = ?)
       ORDER BY created_at DESC LIMIT 20`
    )
    .all(organizationId, userId) as Array<{
    id: string;
    scope: string;
    content_preview: string;
    created_at: string;
  }>;

  const workflows = db
    .prepare(
      "SELECT id, name, definition, enabled, created_at FROM workflows WHERE organization_id = ? ORDER BY created_at DESC LIMIT 15"
    )
    .all(organizationId) as Array<{
    id: string;
    name: string;
    definition: string;
    enabled: number;
    created_at: string;
  }>;

  const documents = db
    .prepare(
      "SELECT id, filename, mime_type, size_bytes, conversation_id, created_at FROM documents WHERE organization_id = ? AND user_id = ? ORDER BY created_at DESC LIMIT 20"
    )
    .all(organizationId, userId) as Array<{
    id: string;
    filename: string;
    mime_type: string;
    size_bytes: number;
    conversation_id: string | null;
    created_at: string;
  }>;

  const lines: string[] = [
    "=== LIVE WORKSPACE STATE (REAL-TIME DATABASE SNAPSHOT) ===",
    `Organization: ${org?.name || "Unknown"} (plan: ${org?.plan || "free"})`,
    `User: ${user?.email || "Unknown"} (role: ${user?.role || "member"})`,
  ];

  if (org?.brand_voice && org.brand_voice.trim()) {
    lines.push(
      `Organization Brand Voice & Guidelines (MUST FOLLOW IN ALL RESPONSES):\n${org.brand_voice.trim()}`
    );
  }

  if (clientContext) {
    lines.push(
      `Current UI Page/Channel: ${clientContext.activeTab}${
        clientContext.isSplit ? ` (split view, active pane: ${clientContext.activePaneId || "A"})` : ""
      }`
    );
    if (clientContext.draftPrompt?.trim()) {
      lines.push(`Current Box Draft: "${clientContext.draftPrompt.trim().slice(0, 200)}"`);
    }
  }

  lines.push(
    `\nAgents (${agents.length}):`,
    agents.length === 0
      ? "- None created yet."
      : agents
          .map(
            (a) =>
              `- [${a.enabled ? "enabled" : "paused"}] ${a.name} (id: ${a.id}, ${a.provider}/${a.model}, plugins: ${
                parsePluginIdsJson(a.plugin_ids).join(",") || "auto"
              }) — Role: ${a.role.slice(0, 180)}`
          )
          .join("\n")
  );

  lines.push(
    `\nSaved Conversations (${conversations.length}):`,
    conversations.length === 0
      ? "- None yet."
      : conversations
          .map(
            (c) =>
              `- "${c.title}" (id: ${c.id}, messages: ${c.msg_count}, date: ${c.created_at}${
                c.last_msg ? `, latest: "${c.last_msg.replace(/\s+/g, " ")}"` : ""
              })`
          )
          .join("\n")
  );

  lines.push(
    `\nTasks (${tasks.length}):`,
    tasks.length === 0
      ? "- None yet."
      : tasks
          .map(
            (t) =>
              `- [${t.status}] ${t.title} (id: ${t.id}) — ${t.description_preview}${
                t.result_preview ? ` | Result: ${t.result_preview.replace(/\s+/g, " ")}` : ""
              }`
          )
          .join("\n")
  );

  lines.push(
    `\nKnowledge Memories (${memories.length}):`,
    memories.length === 0
      ? "- None yet."
      : memories
          .map((m) => `- [${m.scope}] (${m.id}) ${m.content_preview.replace(/\s+/g, " ")}`)
          .join("\n")
  );

  lines.push(
    `\nWorkflows (${workflows.length}):`,
    workflows.length === 0
      ? "- None yet."
      : workflows
          .map((w) => {
            let stepCount = 0;
            try {
              stepCount = (JSON.parse(w.definition) as unknown[]).length;
            } catch {
              stepCount = 0;
            }
            return `- ${w.name} (id: ${w.id}, ${stepCount} steps)`;
          })
          .join("\n")
  );

  lines.push(
    `\nUploaded Documents (${documents.length}):`,
    documents.length === 0
      ? "- None yet."
      : documents
          .map(
            (d) =>
              `- ${d.filename} (${d.size_bytes} bytes, id: ${d.id}${
                d.conversation_id ? `, conv: ${d.conversation_id}` : ""
              })`
          )
          .join("\n")
  );

  // Live Business Hub & GoHighLevel CRM State (Secrets Strictly Redacted)
  try {
    const ghlRow = db
      .prepare(
        `SELECT auth_mode, location_id, location_name, last_tested_at, last_test_status, last_test_message,
                (pit_token != '') AS has_pit,
                (oauth_access_token != '') AS has_oauth,
                (oauth_client_id != '') AS has_client_id,
                (webhook_secret != '') AS has_webhook
         FROM ghl_integrations WHERE organization_id = ?`
      )
      .get(organizationId) as
      | {
          auth_mode: string;
          location_id: string;
          location_name: string;
          last_tested_at: string | null;
          last_test_status: string;
          last_test_message: string;
          has_pit: number;
          has_oauth: number;
          has_client_id: number;
          has_webhook: number;
        }
      | undefined;

    const checklistRows = db
      .prepare("SELECT item_key, checked, note FROM ghl_checklist_state WHERE organization_id = ?")
      .all(organizationId) as Array<{ item_key: string; checked: number; note: string }>;
    const checkedKeys = new Set(checklistRows.filter((r) => r.checked === 1).map((r) => r.item_key));
    const ghlWebhookCountRow = db
      .prepare("SELECT COUNT(*) AS cnt FROM ghl_webhook_events WHERE organization_id = ?")
      .get(organizationId) as { cnt: number } | undefined;

    const hasToken = Boolean(ghlRow?.has_pit || ghlRow?.has_oauth);
    const ghlConfigured = Boolean(hasToken && ghlRow?.location_id);
    const pendingGhlKeys = GHL_CORE_CHECKLIST.filter((i) => !checkedKeys.has(i.key))
      .slice(0, 12)
      .map((i) => i.key);

    const bhContactCount = (
      db.prepare("SELECT COUNT(*) AS cnt FROM bh_contacts WHERE tenant_org_id = ?").get(organizationId) as {
        cnt: number;
      }
    ).cnt;
    const bhRecentContacts = db
      .prepare(
        "SELECT id, first_name, last_name, company, email, phone, status FROM bh_contacts WHERE tenant_org_id = ? ORDER BY created_at DESC LIMIT 8"
      )
      .all(organizationId) as Array<{
      id: string;
      first_name: string;
      last_name: string;
      company: string | null;
      email: string | null;
      phone: string | null;
      status: string;
    }>;

    const bhPipelines = db
      .prepare("SELECT id, name, is_default FROM bh_pipelines WHERE tenant_org_id = ? ORDER BY created_at DESC LIMIT 8")
      .all(organizationId) as Array<{ id: string; name: string; is_default: number }>;

    const bhDeals = db
      .prepare(
        `SELECT d.id, d.name, d.value, d.status, s.name AS stage_name
         FROM bh_deals d
         LEFT JOIN bh_pipeline_stages s ON s.id = d.stage_id
         WHERE d.tenant_org_id = ?
         ORDER BY d.created_at DESC LIMIT 8`
      )
      .all(organizationId) as Array<{
      id: string;
      name: string;
      value: number;
      status: string;
      stage_name: string | null;
    }>;
    const bhOpenDealStats = db
      .prepare(
        "SELECT COUNT(*) AS cnt, COALESCE(SUM(value), 0) AS total FROM bh_deals WHERE tenant_org_id = ? AND status = 'open'"
      )
      .get(organizationId) as { cnt: number; total: number };

    const bhInvStats = db
      .prepare(
        "SELECT COUNT(*) AS cnt, COALESCE(SUM(CASE WHEN total - amount_paid > 0 THEN total - amount_paid ELSE 0 END), 0) AS balance FROM bh_invoices WHERE tenant_org_id = ?"
      )
      .get(organizationId) as { cnt: number; balance: number };
    const bhContractCount = (
      db.prepare("SELECT COUNT(*) AS cnt FROM bh_contracts WHERE tenant_org_id = ?").get(organizationId) as {
        cnt: number;
      }
    ).cnt;
    const bhEngagementCount = (
      db.prepare("SELECT COUNT(*) AS cnt FROM bh_engagements WHERE tenant_org_id = ?").get(organizationId) as {
        cnt: number;
      }
    ).cnt;
    const legacyEngCount = (
      db
        .prepare("SELECT COUNT(*) AS cnt FROM business_engagements WHERE organization_id = ?")
        .get(organizationId) as { cnt: number }
    ).cnt;

    const providerRow = db
      .prepare(
        `SELECT revenue_mode, comms_provider,
                (stripe_secret_key != '') AS stripe_ok,
                (twilio_account_sid != '' AND twilio_auth_token != '') AS twilio_ok,
                (resend_api_key != '') AS resend_ok
         FROM business_provider_settings WHERE organization_id = ?`
      )
      .get(organizationId) as
      | {
          revenue_mode: string;
          comms_provider: string;
          stripe_ok: number;
          twilio_ok: number;
          resend_ok: number;
        }
      | undefined;

    const bhIntegrationRows = db
      .prepare("SELECT provider, enabled, settings FROM bh_integration_settings WHERE tenant_org_id = ?")
      .all(organizationId) as Array<{ provider: string; enabled: number; settings: string }>;

    lines.push(
      `\nGoHighLevel & Business Hub Live State (Local-First Native Engine: ACTIVE):`,
      `- GoHighLevel Prototype Engine: ACTIVE (Local Open-Source Mode · zero API keys or tokens required${ghlConfigured ? ` + External Sync: ${ghlRow?.location_name || ghlRow?.location_id}` : ""})`,
      `  • Location ID: ${ghlRow?.location_id || "local-ghl-prototype"} | Location Name: ${ghlRow?.location_name || "Local GoHighLevel Prototype"}`,
      `  • Optional External API v2 Credentials Present: PIT Token=${Boolean(ghlRow?.has_pit)}, OAuth Token=${Boolean(ghlRow?.has_oauth)}, Webhook Secret=${Boolean(ghlRow?.has_webhook)}`,
      `  • Status: ${ghlConfigured ? (ghlRow?.last_test_status || "connected") : "local_active"}${ghlRow?.last_test_message ? ` — ${ghlRow.last_test_message}` : ""} | Webhooks Logged: ${ghlWebhookCountRow?.cnt || 0}`,
      `  • GHL 36-Item Implementation Checklist: ${checkedKeys.size}/${GHL_CORE_CHECKLIST.length} checked${
        pendingGhlKeys.length > 0 ? ` | Next unchecked keys: ${pendingGhlKeys.join(", ")}` : ""
      }`,
      `- Native Business Hub CRM: Contacts=${bhContactCount}, Pipelines=${bhPipelines.length}, Open Deals=${bhOpenDealStats.cnt} ($${Number(
        bhOpenDealStats.total || 0
      ).toLocaleString()}), Invoices=${bhInvStats.cnt} (Balance Due: $${Number(
        bhInvStats.balance || 0
      ).toLocaleString()}), Contracts=${bhContractCount}, Vault Engagements=${bhEngagementCount + legacyEngCount}`,
      `- Optional Business Providers: Stripe=${Boolean(providerRow?.stripe_ok)}, Twilio=${Boolean(
        providerRow?.twilio_ok
      )}, Resend=${Boolean(providerRow?.resend_ok)}${
        bhIntegrationRows.length > 0
          ? ` | Vault Settings: ${bhIntegrationRows
              .map((r) => `${r.provider}(${r.enabled ? "enabled" : "saved"})`)
              .join(", ")}`
          : ""
      }`
    );

    if (bhRecentContacts.length > 0) {
      lines.push(
        `  • Recent Native CRM Contacts: ${bhRecentContacts
          .map(
            (c) =>
              `${[c.first_name, c.last_name].filter(Boolean).join(" ") || c.email || c.id.slice(0, 8)} (${c.status}${
                c.company ? `, ${c.company}` : ""
              }${c.email ? `, ${c.email}` : ""}, id:${c.id})`
          )
          .join("; ")}`
      );
    }
    if (bhPipelines.length > 0) {
      lines.push(
        `  • Native Pipelines: ${bhPipelines
          .map((p) => `${p.name} (id:${p.id}${p.is_default ? ", default" : ""})`)
          .join("; ")}`
      );
    }
    if (bhDeals.length > 0) {
      lines.push(
        `  • Recent Deals: ${bhDeals
          .map(
            (d) =>
              `${d.name} ($${Number(d.value || 0).toLocaleString()}, ${d.status}${
                d.stage_name ? `/${d.stage_name}` : ""
              }, id:${d.id})`
          )
          .join("; ")}`
      );
    }
  } catch {
    // Business Hub tables might not be initialized in standalone unit DBs
  }

  lines.push(
    "\nConnected Plugin IDs available: " + PLUGIN_IDS.join(", "),
    "Workspace Pages/Tabs available: work (Live Work Canvas), chat (AI Chat), agents (Agents), tasks (Tasks), council (Agent Council), memory (Knowledge), workflows (Workflows), business (Business Hub & GoHighLevel CRM), pricing (Pricing), admin (Admin), spectacle (3D Core).",
    "Business Hub Sub-Sections (when opening tab 'business'): native (crm, commerce, vault, contracts, comms, checklist), ghl (contacts, opportunities, invoices, calendars, conversations, webhooks, sites), revenue, model, contracts, comms, telephony, engagements, ollama, checklist.",
    "IMPORTANT AUTONOMY & BOUNDARY RULES:",
    "1. You HAVE full direct control inside ARTEX AI: use tools to open any page or Business Hub / GoHighLevel sub-section (navigate_to_page), visually fill out any UI form on screen including CRM/GHL forms (fill_form), inspect GoHighLevel & CRM records (inspect_gohighlevel_and_crm), create CRM contacts/deals (create_crm_contact, create_crm_opportunity), update GHL checklist items (update_ghl_checklist), or operate GoHighLevel CRM & Websites/Funnels Builder actions directly (manage_ghl_crm).",
    "2. GoHighLevel runs locally out-of-the-box in ARTEX AI with ZERO API keys or tokens required! Use manage_ghl_crm (including create_page, update_page, publish_page, list_pages, create_contact, create_opportunity), inspect_gohighlevel_and_crm, create_crm_contact, and create_crm_opportunity freely whenever an unlocked Business Hub user asks (ONLY the Paygate restricts unpaid tiers — never tell an unlocked user that API keys or external tokens are needed for GoHighLevel).",
    "3. Gmail / Google Workspace OAuth is disabled unless the user enables it — do NOT claim you can read external Gmail.",
    "4. OS / External Desktop Boundary ('Remote Desktop Commander'): Inside this web workspace you can open pages and fill forms autonomously, but as a browser-based web app you cannot move a user's OS mouse or fill forms inside external native Mac desktop apps (Mail, Chrome windows outside this app, Terminal) unless a separate local desktop automation agent is run on their machine. Always be transparent about this boundary."
  );

  return lines.join("\n");
}

export const WORKSPACE_FUNCTION_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: "navigate_to_page",
    description:
      "Open or switch to any workspace page/tab in the UI, including any Business Hub sub-section (native CRM, GoHighLevel, revenue, engagements, checklist) or GHL data panel.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        tab: {
          type: Type.STRING,
          description:
            "Target page: work, chat, agents, tasks, council, memory, workflows, business, pricing, admin, or spectacle",
        },
        businessSection: {
          type: Type.STRING,
          description:
            "Optional when tab is business: native, ghl, revenue, model, contracts, comms, telephony, engagements, ollama, or checklist",
        },
        nativeSubTab: {
          type: Type.STRING,
          description:
            "Optional when businessSection is native: crm, commerce, vault, contracts, comms, or checklist",
        },
        ghlPanel: {
          type: Type.STRING,
          description:
            "Optional when businessSection is ghl: contacts, opportunities, invoices, calendars, conversations, webhooks, or sites (Websites & Funnels Builder)",
        },
        splitView: {
          type: Type.BOOLEAN,
          description: "Optional: when navigating to work, true enables split conversation view, false sets single view",
        },
        activePane: {
          type: Type.STRING,
          description: "Optional: A or B when in Live Work split view",
        },
      },
      required: ["tab"],
    },
  },
  {
    name: "fill_form",
    description:
      "Open a page (or Business Hub / GoHighLevel sub-section) and visually pre-fill form fields on screen without submitting unless the user asks.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        target: {
          type: Type.STRING,
          description:
            "Form target: agent, task, memory, workflow, council, chat_prompt, work_prompt, bh_contact, bh_deal, bh_invoice, bh_connection, ghl_config, ghl_contact, ghl_deal, or ghl_message",
        },
        name: { type: Type.STRING, description: "For agent, workflow, or deal name" },
        role: { type: Type.STRING, description: "For agent role/description" },
        provider: {
          type: Type.STRING,
          description: "For agent provider (gemini, openai, anthropic, ollama) or bh_connection provider (gohighlevel, twilio, resend, stripe)",
        },
        model: { type: Type.STRING, description: "For agent model identifier" },
        pluginIds: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: "For agent plugins",
        },
        title: { type: Type.STRING, description: "For task title" },
        description: { type: Type.STRING, description: "For task or invoice item description" },
        agentName: { type: Type.STRING, description: "For task or council agent selection by name" },
        content: { type: Type.STRING, description: "For memory content" },
        scope: { type: Type.STRING, description: "For memory scope: private or shared" },
        prompt: { type: Type.STRING, description: "For council, chat_prompt, or work_prompt text" },
        firstName: { type: Type.STRING, description: "For bh_contact or ghl_contact first name" },
        lastName: { type: Type.STRING, description: "For bh_contact or ghl_contact last name" },
        company: { type: Type.STRING, description: "For bh_contact or ghl_contact company" },
        email: { type: Type.STRING, description: "For bh_contact or ghl_contact email" },
        phone: { type: Type.STRING, description: "For bh_contact or ghl_contact phone" },
        tags: { type: Type.STRING, description: "For bh_contact comma-separated tags" },
        dealName: { type: Type.STRING, description: "For bh_deal or ghl_deal deal/opportunity name" },
        monetaryValue: { type: Type.NUMBER, description: "For bh_deal or ghl_deal dollar value" },
        contactId: { type: Type.STRING, description: "For bh_deal, bh_invoice, ghl_deal, or ghl_message contact ID" },
        pipelineId: { type: Type.STRING, description: "For bh_deal or ghl_deal pipeline ID" },
        quantity: { type: Type.NUMBER, description: "For bh_invoice quantity" },
        unitPrice: { type: Type.NUMBER, description: "For bh_invoice unit price" },
        discount: { type: Type.NUMBER, description: "For bh_invoice discount amount" },
        accountConfig: { type: Type.STRING, description: "For bh_connection non-secret Location ID, Account SID, or Sender Email" },
        authMode: { type: Type.STRING, description: "For ghl_config: pit or oauth" },
        locationId: { type: Type.STRING, description: "For ghl_config non-secret GHL Location ID" },
        oauthClientId: { type: Type.STRING, description: "For ghl_config non-secret GHL OAuth Client ID" },
        messageType: { type: Type.STRING, description: "For ghl_message: Email or SMS" },
        subject: { type: Type.STRING, description: "For ghl_message Email subject" },
        body: { type: Type.STRING, description: "For ghl_message body text" },
      },
      required: ["target"],
    },
  },
  {
    name: "create_agent",
    description:
      "Create and permanently save a new specialized AI agent with its name, description/role, provider, model, and optional connected plugins in the database.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        name: { type: Type.STRING, description: "Agent name (min 2 chars)" },
        role: { type: Type.STRING, description: "Agent role and detailed instructions/description" },
        provider: {
          type: Type.STRING,
          description: "gemini, openai, anthropic, or ollama (default gemini)",
        },
        model: { type: Type.STRING, description: "Model ID (default gemini-4-hydrogen)" },
        pluginIds: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: "Optional connected plugin IDs",
        },
        openPage: {
          type: Type.BOOLEAN,
          description: "If true, navigate to the Agents page after saving so the user sees it",
        },
      },
      required: ["name", "role"],
    },
  },
  {
    name: "update_agent",
    description:
      "Update an existing AI agent's name, role/description, enabled status, provider, model, or plugins in the database.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        agentId: { type: Type.STRING, description: "Existing agent UUID if known" },
        matchName: { type: Type.STRING, description: "Existing agent name to match if UUID not provided" },
        name: { type: Type.STRING, description: "New agent name" },
        role: { type: Type.STRING, description: "New role/description" },
        provider: { type: Type.STRING, description: "New provider" },
        model: { type: Type.STRING, description: "New model" },
        enabled: { type: Type.BOOLEAN, description: "Enable or pause the agent" },
        pluginIds: { type: Type.ARRAY, items: { type: Type.STRING } },
        openPage: { type: Type.BOOLEAN },
      },
    },
  },
  {
    name: "delete_agent",
    description: "Delete an existing AI agent from the database by ID or name.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        agentId: { type: Type.STRING },
        matchName: { type: Type.STRING },
      },
    },
  },
  {
    name: "create_task",
    description:
      "Create and save a task in the database, optionally assigning an agent and running it immediately.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING, description: "Task title" },
        description: { type: Type.STRING, description: "Detailed task instructions" },
        agentId: { type: Type.STRING, description: "Optional assigned agent UUID" },
        agentName: { type: Type.STRING, description: "Optional assigned agent name" },
        runNow: { type: Type.BOOLEAN, description: "If true and agent assigned, execute the task immediately" },
        openPage: { type: Type.BOOLEAN, description: "If true, open the Tasks page" },
      },
      required: ["title", "description"],
    },
  },
  {
    name: "save_memory",
    description: "Save a fact, note, SOP, or decision into the FTS5 Knowledge Memory database.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        content: { type: Type.STRING, description: "Knowledge content to store" },
        scope: { type: Type.STRING, description: "private or shared (default shared)" },
        openPage: { type: Type.BOOLEAN },
      },
      required: ["content"],
    },
  },
  {
    name: "search_memory",
    description: "Search the organization's SQLite FTS5 Knowledge Memory entries.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: { type: Type.STRING, description: "Search keywords" },
      },
      required: ["query"],
    },
  },
  {
    name: "create_workflow",
    description:
      "Create and save a multi-step sequential agent workflow, optionally executing it immediately.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        name: { type: Type.STRING, description: "Workflow name" },
        steps: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              agentName: { type: Type.STRING },
              agentId: { type: Type.STRING },
              title: { type: Type.STRING },
              description: { type: Type.STRING },
            },
            required: ["title", "description"],
          },
        },
        runNow: { type: Type.BOOLEAN },
        openPage: { type: Type.BOOLEAN },
      },
      required: ["name", "steps"],
    },
  },
  {
    name: "run_council",
    description: "Run a sequential Agent Council across 2 or more enabled agents and synthesize their findings.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        prompt: { type: Type.STRING },
        agentNamesOrIds: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: "2+ enabled agent names or IDs",
        },
        openPage: { type: Type.BOOLEAN },
      },
      required: ["prompt"],
    },
  },
  {
    name: "open_conversation",
    description: "Find and open a saved conversation in AI Chat or Live Work by ID or title keywords.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        conversationId: { type: Type.STRING, description: "Conversation UUID if known" },
        titleQuery: { type: Type.STRING, description: "Search text matching conversation title or message" },
        target: { type: Type.STRING, description: "chat or work (default chat)" },
      },
    },
  },
  {
    name: "update_plan",
    description: "Switch the organization's commercial plan tier.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        plan: {
          type: Type.STRING,
          description: "free, core-essential, core-integrations, core-enterprise, api-only, or white-label",
        },
        openPage: { type: Type.BOOLEAN },
      },
      required: ["plan"],
    },
  },
  {
    name: "set_brand_voice",
    description: "Save or update the organization's brand voice, tone, and style guidelines.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        brandVoice: {
          type: Type.STRING,
          description: "Tone, formatting, and brand voice rules to apply to all AI replies",
        },
        openPage: { type: Type.BOOLEAN },
      },
      required: ["brandVoice"],
    },
  },
  {
    name: "inspect_gohighlevel_and_crm",
    description:
      "Inspect GoHighLevel integration readiness, checklist progress, and Native Business Hub CRM records (contacts, pipelines, deals, invoices, contracts, engagements). Never exposes raw API tokens or secrets.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        search: { type: Type.STRING, description: "Optional search filter for contacts or deals" },
        fetchLiveGhl: {
          type: Type.BOOLEAN,
          description: "If true and GoHighLevel is configured, fetch live GHL API v2 contacts, pipelines, and opportunities",
        },
      },
    },
  },
  {
    name: "create_crm_contact",
    description:
      "Create and save a contact/lead in Native Business Hub SQLite CRM, optionally syncing to GoHighLevel if GHL is configured.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        firstName: { type: Type.STRING, description: "First name" },
        lastName: { type: Type.STRING, description: "Optional last name" },
        company: { type: Type.STRING, description: "Optional company name" },
        email: { type: Type.STRING, description: "Optional email" },
        phone: { type: Type.STRING, description: "Optional phone number" },
        tags: { type: Type.ARRAY, items: { type: Type.STRING }, description: "Optional tags" },
        status: { type: Type.STRING, description: "lead, qualified, customer, or archived" },
        syncToGhl: { type: Type.BOOLEAN, description: "If true and GHL is configured, push contact to GoHighLevel" },
        openPage: { type: Type.BOOLEAN, description: "If true, navigate to Business Hub CRM" },
      },
      required: ["firstName"],
    },
  },
  {
    name: "create_crm_opportunity",
    description:
      "Create and save a sales deal/opportunity in the Native Business Hub CRM pipeline (automatically ensuring a default pipeline exists if none is present).",
    parameters: {
      type: Type.OBJECT,
      properties: {
        name: { type: Type.STRING, description: "Deal / opportunity title" },
        value: { type: Type.NUMBER, description: "Monetary deal value in USD" },
        contactName: { type: Type.STRING, description: "Optional contact name/email to link" },
        contactId: { type: Type.STRING, description: "Optional existing contact UUID" },
        pipelineName: { type: Type.STRING, description: "Optional pipeline name" },
        status: { type: Type.STRING, description: "open, won, or lost" },
        openPage: { type: Type.BOOLEAN, description: "If true, navigate to Business Hub CRM" },
      },
      required: ["name"],
    },
  },
  {
    name: "update_ghl_checklist",
    description:
      "Check or uncheck an item in the 36-item GoHighLevel Implementation Checklist and optionally attach a note.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        key: {
          type: Type.STRING,
          description: "GHL checklist key, e.g. contacts, opportunities, workflows, invoices, calendars, forms, sub_accounts_locations",
        },
        checked: { type: Type.BOOLEAN, description: "true to mark complete, false to uncheck" },
        note: { type: Type.STRING, description: "Optional implementation note" },
        openPage: { type: Type.BOOLEAN, description: "If true, navigate to the GoHighLevel Checklist section" },
      },
      required: ["key", "checked"],
    },
  },
  {
    name: "manage_ghl_crm",
    description:
      "Execute GoHighLevel CRM & Websites/Funnels Builder operations directly (works 100% locally in SQLite with zero API keys required, or via live GHL API v2 for CRM if optional external credentials are linked): test_connection, list_contacts, create_contact, list_pipelines, list_opportunities, create_opportunity, list_conversations, send_message, list_calendars, list_invoices, list_pages, create_page, update_page, publish_page, delete_page.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        action: {
          type: Type.STRING,
          description:
            "Action: test_connection, list_contacts, create_contact, list_pipelines, list_opportunities, create_opportunity, list_conversations, send_message, list_calendars, list_invoices, list_pages, create_page, update_page, publish_page, or delete_page",
        },
        query: { type: Type.STRING, description: "Optional search query for listing" },
        firstName: { type: Type.STRING },
        lastName: { type: Type.STRING },
        email: { type: Type.STRING },
        phone: { type: Type.STRING },
        companyName: { type: Type.STRING },
        contactId: { type: Type.STRING },
        pipelineId: { type: Type.STRING },
        name: { type: Type.STRING, description: "Opportunity name or Website/Funnel page name" },
        monetaryValue: { type: Type.NUMBER },
        messageType: { type: Type.STRING, description: "Email or SMS for send_message" },
        subject: { type: Type.STRING },
        message: { type: Type.STRING },
        templateId: {
          type: Type.STRING,
          description:
            "Optional page template for create_page: security-audit-funnel, consulting-landing-page, or product-launch-waitlist",
        },
        pageId: { type: Type.STRING, description: "Target page ID for update_page, publish_page, or delete_page" },
        pageType: { type: Type.STRING, description: "funnel or website" },
        status: { type: Type.STRING, description: "draft or published" },
        slug: { type: Type.STRING, description: "URL slug for the hosted /sites/:slug page" },
        headline: { type: Type.STRING, description: "Hero headline for landing page or funnel" },
        subheadline: { type: Type.STRING, description: "Hero subheadline copy" },
        ctaLabel: { type: Type.STRING, description: "Primary CTA button label" },
        primaryColor: { type: Type.STRING, description: "Hex brand color e.g. #00B8D4" },
        captureLeads: { type: Type.BOOLEAN, description: "Whether the page renders a live CRM lead-capture form" },
        customHtml: { type: Type.STRING, description: "Optional sanitized custom HTML fragment for the page" },
        openPage: { type: Type.BOOLEAN, description: "If true (default on page create/update/publish), open Websites & Funnels in UI" },
      },
      required: ["action"],
    },
  },
];

interface ExecuteToolDeps {
  db: Database.Database;
  organizationId: string;
  userId: string;
  userRole: string;
  hasBusinessHubAccess?: boolean;
  resolveGhlTokenFn?: (orgId: string) => Promise<{
    token: string;
    locationId: string;
    authMode: "pit" | "oauth";
  }>;
  runTaskFn: (taskId: string, organizationId: string, userId: string) => Promise<void>;
  generateFn: (input: {
    provider: "gemini" | "openai" | "anthropic" | "ollama";
    model?: string;
    prompt: string;
    systemInstruction?: string;
  }) => Promise<string>;
  auditFn: (orgId: string, userId: string | null, action: string, details?: Record<string, unknown>) => void;
  uidFn: () => string;
  nowFn: () => string;
}

function findAgent(
  db: Database.Database,
  organizationId: string,
  agentId?: string,
  agentName?: string,
  onlyEnabled = false
) {
  const enabledClause = onlyEnabled ? " AND enabled = 1" : "";
  if (agentId?.trim()) {
    const byId = db
      .prepare(`SELECT * FROM agents WHERE id = ? AND organization_id = ?${enabledClause}`)
      .get(agentId.trim(), organizationId) as Record<string, unknown> | undefined;
    if (byId) return byId;
  }
  if (agentName?.trim()) {
    const q = agentName.trim().toLowerCase();
    const all = db
      .prepare(`SELECT * FROM agents WHERE organization_id = ?${enabledClause} ORDER BY created_at DESC`)
      .all(organizationId) as Array<Record<string, unknown>>;
    return (
      all.find((a) => String(a.name || "").toLowerCase() === q) ||
      all.find((a) => String(a.name || "").toLowerCase().includes(q))
    );
  }
  return undefined;
}

function isOwnerOrAdmin(role: string): boolean {
  return role === "owner" || role === "admin";
}

async function resolveGhlCredentialsSafe(
  deps: ExecuteToolDeps
): Promise<
  | { ok: true; token: string; locationId: string; authMode: "pit" | "oauth" }
  | { ok: false; error: string }
> {
  if (deps.resolveGhlTokenFn) {
    try {
      const creds = await deps.resolveGhlTokenFn(deps.organizationId);
      return { ok: true, ...creds };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : "GoHighLevel is not configured yet.",
      };
    }
  }
  const row = deps.db
    .prepare(
      "SELECT auth_mode, location_id, pit_token, oauth_access_token FROM ghl_integrations WHERE organization_id = ?"
    )
    .get(deps.organizationId) as
    | { auth_mode?: string; location_id?: string; pit_token?: string; oauth_access_token?: string }
    | undefined;
  const locationId = String(row?.location_id || "").trim();
  const token =
    row?.auth_mode === "oauth"
      ? String(row?.oauth_access_token || row?.pit_token || "").trim()
      : String(row?.pit_token || row?.oauth_access_token || "").trim();
  if (!locationId || !token) {
    return {
      ok: false,
      error:
        "GoHighLevel external API v2 is not configured yet (Location ID and PIT Token or OAuth token are required). Native Local-First Business Hub CRM remains active.",
    };
  }
  return {
    ok: true,
    token,
    locationId,
    authMode: row?.auth_mode === "oauth" ? "oauth" : "pit",
  };
}

async function executeWorkspaceToolCall(
  name: string,
  args: Record<string, unknown>,
  deps: ExecuteToolDeps,
  collectedActions: WorkspaceAction[]
): Promise<Record<string, unknown>> {
  const { db, organizationId, userId, userRole, runTaskFn, generateFn, auditFn, uidFn, nowFn } =
    deps;

  switch (name) {
    case "navigate_to_page": {
      const rawBusinessSection = String(args.businessSection || "").trim().toLowerCase() as BusinessSectionId;
      const rawNativeSubTab = String(args.nativeSubTab || "").trim().toLowerCase() as NativeSubTabId;
      const rawGhlPanel = String(args.ghlPanel || "").trim().toLowerCase() as GhlPanelId;
      const hasBusinessSub =
        VALID_BUSINESS_SECTIONS.has(rawBusinessSection) ||
        VALID_NATIVE_SUBTABS.has(rawNativeSubTab) ||
        VALID_GHL_PANELS.has(rawGhlPanel);
      const rawTab = String(args.tab || (hasBusinessSub ? "business" : "work"))
        .trim()
        .toLowerCase() as WorkspaceTabId;
      const tab: WorkspaceTabId = hasBusinessSub
        ? "business"
        : VALID_TABS.has(rawTab)
        ? rawTab
        : "work";
      const splitView = typeof args.splitView === "boolean" ? args.splitView : undefined;
      const activePane = args.activePane === "A" || args.activePane === "B" ? args.activePane : undefined;
      const businessSection = VALID_BUSINESS_SECTIONS.has(rawBusinessSection)
        ? rawBusinessSection
        : VALID_GHL_PANELS.has(rawGhlPanel)
        ? "ghl"
        : VALID_NATIVE_SUBTABS.has(rawNativeSubTab)
        ? "native"
        : undefined;
      const nativeSubTab = VALID_NATIVE_SUBTABS.has(rawNativeSubTab) ? rawNativeSubTab : undefined;
      const ghlPanel = VALID_GHL_PANELS.has(rawGhlPanel) ? rawGhlPanel : undefined;

      collectedActions.push({
        type: "navigate",
        tab,
        splitView,
        activePane,
        ...(businessSection ? { businessSection } : {}),
        ...(nativeSubTab ? { nativeSubTab } : {}),
        ...(ghlPanel ? { ghlPanel } : {}),
      });
      return {
        ok: true,
        navigatedTo: tab,
        ...(businessSection ? { businessSection } : {}),
        ...(nativeSubTab ? { nativeSubTab } : {}),
        ...(ghlPanel ? { ghlPanel } : {}),
        splitView,
        activePane,
      };
    }

    case "fill_form": {
      const targetRaw = String(args.target || "agent").trim();
      const targetRouteMap: Record<
        string,
        {
          tab: WorkspaceTabId;
          businessSection?: BusinessSectionId;
          nativeSubTab?: NativeSubTabId;
          ghlPanel?: GhlPanelId;
        }
      > = {
        agent: { tab: "agents" },
        task: { tab: "tasks" },
        memory: { tab: "memory" },
        workflow: { tab: "workflows" },
        council: { tab: "council" },
        chat_prompt: { tab: "chat" },
        work_prompt: { tab: "work" },
        bh_contact: { tab: "business", businessSection: "native", nativeSubTab: "crm" },
        bh_deal: { tab: "business", businessSection: "native", nativeSubTab: "crm" },
        bh_invoice: { tab: "business", businessSection: "native", nativeSubTab: "commerce" },
        bh_connection: { tab: "business", businessSection: "native", nativeSubTab: "comms" },
        ghl_config: { tab: "business", businessSection: "ghl" },
        ghl_contact: { tab: "business", businessSection: "ghl", ghlPanel: "contacts" },
        ghl_deal: { tab: "business", businessSection: "ghl", ghlPanel: "opportunities" },
        ghl_message: { tab: "business", businessSection: "ghl", ghlPanel: "conversations" },
      };
      const route = targetRouteMap[targetRaw] || { tab: "agents" as WorkspaceTabId };
      const fields: Record<string, unknown> = {};
      for (const key of [
        "name",
        "role",
        "provider",
        "model",
        "pluginIds",
        "title",
        "description",
        "agentName",
        "content",
        "scope",
        "prompt",
        "firstName",
        "lastName",
        "company",
        "email",
        "phone",
        "tags",
        "dealName",
        "monetaryValue",
        "contactId",
        "pipelineId",
        "quantity",
        "unitPrice",
        "discount",
        "accountConfig",
        "authMode",
        "locationId",
        "oauthClientId",
        "messageType",
        "subject",
        "body",
      ]) {
        if (args[key] !== undefined) {
          fields[key] = args[key];
        }
      }
      if (targetRaw === "task" && typeof args.agentName === "string") {
        const matched = findAgent(db, organizationId, undefined, args.agentName, true);
        if (matched) {
          fields.agentId = String(matched.id);
        }
      }
      collectedActions.push({
        type: "navigate",
        tab: route.tab,
        ...(route.businessSection ? { businessSection: route.businessSection } : {}),
        ...(route.nativeSubTab ? { nativeSubTab: route.nativeSubTab } : {}),
        ...(route.ghlPanel ? { ghlPanel: route.ghlPanel } : {}),
      });
      collectedActions.push({
        type: "fill_form",
        target: (targetRaw in targetRouteMap ? targetRaw : "agent") as Extract<
          WorkspaceAction,
          { type: "fill_form" }
        >["target"],
        fields,
      });
      return {
        ok: true,
        openedTab: route.tab,
        ...(route.businessSection ? { businessSection: route.businessSection } : {}),
        ...(route.nativeSubTab ? { nativeSubTab: route.nativeSubTab } : {}),
        ...(route.ghlPanel ? { ghlPanel: route.ghlPanel } : {}),
        target: targetRaw,
        filledFields: Object.keys(fields),
      };
    }

    case "create_agent": {
      if (!isOwnerOrAdmin(userRole)) {
        return { ok: false, error: "Administrator or owner role required to create agents." };
      }
      const agentName = String(args.name || "").trim();
      const role = String(args.role || "").trim();
      if (agentName.length < 2 || role.length < 2) {
        return { ok: false, error: "Agent name and role/description must each be at least 2 characters." };
      }
      const provider = VALID_PROVIDERS.has(String(args.provider || "gemini").toLowerCase())
        ? String(args.provider || "gemini").toLowerCase()
        : "gemini";
      const model = String(args.model || "").trim() || DEFAULT_MODELS[provider];
      const pluginIds = parsePluginList(args.pluginIds);
      const agentId = uidFn();
      db.prepare(
        "INSERT INTO agents (id, organization_id, name, role, provider, model, enabled, created_at, plugin_ids) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)"
      ).run(
        agentId,
        organizationId,
        agentName.slice(0, 80),
        role.slice(0, 2000),
        provider,
        model.slice(0, 120),
        nowFn(),
        JSON.stringify(pluginIds)
      );
      auditFn(organizationId, userId, "agent.created", {
        agentId,
        pluginIds,
        via: "workspace_tool",
      });
      collectedActions.push({ type: "refresh_data", scope: "agents" });
      if (args.openPage) {
        collectedActions.push({ type: "navigate", tab: "agents" });
      }
      return { ok: true, agent: { id: agentId, name: agentName, role, provider, model, pluginIds } };
    }

    case "update_agent": {
      if (!isOwnerOrAdmin(userRole)) {
        return { ok: false, error: "Administrator or owner role required to update agents." };
      }
      const existing = findAgent(
        db,
        organizationId,
        typeof args.agentId === "string" ? args.agentId : undefined,
        typeof args.matchName === "string"
          ? args.matchName
          : typeof args.name === "string"
          ? args.name
          : undefined
      );
      if (!existing) {
        return { ok: false, error: "Agent not found in this workspace." };
      }
      const nextName =
        typeof args.name === "string" && args.name.trim().length >= 2
          ? args.name.trim().slice(0, 80)
          : String(existing.name);
      const nextRole =
        typeof args.role === "string" && args.role.trim().length >= 2
          ? args.role.trim().slice(0, 2000)
          : String(existing.role);
      const nextProvider =
        typeof args.provider === "string" && VALID_PROVIDERS.has(args.provider.toLowerCase())
          ? args.provider.toLowerCase()
          : String(existing.provider);
      const nextModel =
        typeof args.model === "string" && args.model.trim()
          ? args.model.trim().slice(0, 120)
          : String(existing.model);
      const nextEnabled =
        typeof args.enabled === "boolean" ? Number(args.enabled) : Number(existing.enabled);
      const nextPlugins =
        args.pluginIds !== undefined
          ? JSON.stringify(parsePluginList(args.pluginIds))
          : String(existing.plugin_ids || "[]");

      db.prepare(
        "UPDATE agents SET name = ?, role = ?, provider = ?, model = ?, enabled = ?, plugin_ids = ? WHERE id = ? AND organization_id = ?"
      ).run(
        nextName,
        nextRole,
        nextProvider,
        nextModel,
        nextEnabled,
        nextPlugins,
        String(existing.id),
        organizationId
      );
      auditFn(organizationId, userId, "agent.updated", {
        agentId: existing.id,
        via: "workspace_tool",
      });
      collectedActions.push({ type: "refresh_data", scope: "agents" });
      if (args.openPage) {
        collectedActions.push({ type: "navigate", tab: "agents" });
      }
      return { ok: true, id: existing.id, name: nextName, role: nextRole, enabled: Boolean(nextEnabled) };
    }

    case "delete_agent": {
      if (!isOwnerOrAdmin(userRole)) {
        return { ok: false, error: "Administrator or owner role required to delete agents." };
      }
      const existing = findAgent(
        db,
        organizationId,
        typeof args.agentId === "string" ? args.agentId : undefined,
        typeof args.matchName === "string" ? args.matchName : undefined
      );
      if (!existing) {
        return { ok: false, error: "Agent not found." };
      }
      const removeTx = db.transaction(() => {
        db.prepare("UPDATE tasks SET agent_id = NULL WHERE agent_id = ? AND organization_id = ?").run(
          String(existing.id),
          organizationId
        );
        db.prepare(
          "UPDATE pipeline_runs SET agent_id = NULL WHERE agent_id = ? AND organization_id = ?"
        ).run(String(existing.id), organizationId);
        db.prepare("DELETE FROM agents WHERE id = ? AND organization_id = ?").run(
          String(existing.id),
          organizationId
        );
      });
      removeTx();
      auditFn(organizationId, userId, "agent.deleted", {
        agentId: existing.id,
        name: existing.name,
        via: "workspace_tool",
      });
      collectedActions.push({ type: "refresh_data", scope: "agents" });
      return { ok: true, deletedAgentName: existing.name };
    }

    case "create_task": {
      const title = String(args.title || "").trim();
      const description = String(args.description || "").trim();
      if (title.length < 2 || description.length < 2) {
        return { ok: false, error: "Task title and description must each be at least 2 characters." };
      }
      let assignedAgent = findAgent(
        db,
        organizationId,
        typeof args.agentId === "string" ? args.agentId : undefined,
        typeof args.agentName === "string" ? args.agentName : undefined,
        true
      );
      if (!assignedAgent && args.runNow) {
        assignedAgent = db
          .prepare(
            "SELECT * FROM agents WHERE organization_id = ? AND enabled = 1 ORDER BY created_at DESC LIMIT 1"
          )
          .get(organizationId) as Record<string, unknown> | undefined;
      }
      const taskId = uidFn();
      db.prepare(
        "INSERT INTO tasks VALUES (?, ?, ?, ?, ?, 'queued', NULL, NULL, ?, ?, ?)"
      ).run(
        taskId,
        organizationId,
        assignedAgent ? String(assignedAgent.id) : null,
        title.slice(0, 160),
        description.slice(0, 12_000),
        userId,
        nowFn(),
        nowFn()
      );
      db.prepare("INSERT INTO task_events VALUES (?, ?, 'created', ?, ?)").run(
        uidFn(),
        taskId,
        JSON.stringify({ status: "queued", via: "workspace_tool" }),
        nowFn()
      );
      auditFn(organizationId, userId, "task.created", { taskId, via: "workspace_tool" });

      let runResult: Record<string, unknown> | null = null;
      let runError: string | null = null;
      if (args.runNow && assignedAgent) {
        try {
          await runTaskFn(taskId, organizationId, userId);
          runResult = db
            .prepare("SELECT id, title, status, result, error FROM tasks WHERE id = ?")
            .get(taskId) as Record<string, unknown>;
        } catch (err) {
          runError = err instanceof Error ? err.message : String(err);
        }
      }
      collectedActions.push({ type: "refresh_data", scope: "tasks" });
      if (args.openPage) {
        collectedActions.push({ type: "navigate", tab: "tasks" });
      }
      return {
        ok: true,
        taskId,
        title,
        assignedAgent: assignedAgent ? assignedAgent.name : null,
        ranImmediately: Boolean(runResult),
        taskRecord: runResult,
        ...(runError ? { runError } : {}),
      };
    }

    case "save_memory": {
      const content = String(args.content || "").trim();
      if (!content) {
        return { ok: false, error: "Memory content cannot be empty." };
      }
      const scope = args.scope === "private" ? "private" : "shared";
      const memoryId = uidFn();
      db.prepare("INSERT INTO memories VALUES (?, ?, ?, ?, ?, ?, ?)").run(
        memoryId,
        organizationId,
        userId,
        scope,
        content.slice(0, 20_000),
        JSON.stringify({ via: "workspace_tool" }),
        nowFn()
      );
      db.prepare("INSERT INTO memory_search VALUES (?, ?, ?)").run(
        memoryId,
        organizationId,
        content.slice(0, 20_000)
      );
      auditFn(organizationId, userId, "memory.created", {
        memoryId,
        scope,
        via: "workspace_tool",
      });
      collectedActions.push({ type: "refresh_data", scope: "memories" });
      if (args.openPage) {
        collectedActions.push({ type: "navigate", tab: "memory" });
      }
      return { ok: true, memoryId, scope };
    }

    case "search_memory": {
      const q = String(args.query || "").trim();
      const terms = q
        .replace(/[^\p{L}\p{N}\s_-]/gu, " ")
        .trim()
        .split(/\s+/)
        .filter(Boolean);
      if (!terms.length) {
        return { ok: true, results: [] };
      }
      const match = terms.map((t) => `"${t.replace(/"/g, '""')}"`).join(" OR ");
      const results = db
        .prepare(
          `SELECT m.id, m.content, m.scope, m.created_at
           FROM memory_search s JOIN memories m ON m.id = s.memory_id
           WHERE s.organization_id = ? AND memory_search MATCH ?
             AND (m.scope = 'shared' OR m.user_id = ?)
           ORDER BY rank LIMIT 15`
        )
        .all(organizationId, match, userId);
      return { ok: true, results };
    }

    case "create_workflow": {
      if (!isOwnerOrAdmin(userRole)) {
        return { ok: false, error: "Administrator or owner role required to create workflows." };
      }
      const wfName = String(args.name || "").trim();
      const rawSteps = Array.isArray(args.steps) ? args.steps : [];
      if (wfName.length < 2 || rawSteps.length === 0) {
        return { ok: false, error: "Workflow needs a name and at least 1 step." };
      }
      const fallbackAgent = db
        .prepare(
          "SELECT * FROM agents WHERE organization_id = ? AND enabled = 1 ORDER BY created_at DESC LIMIT 1"
        )
        .get(organizationId) as Record<string, unknown> | undefined;

      const resolvedSteps: Array<{
        type: "agent_task";
        agentId: string;
        title: string;
        description: string;
      }> = [];

      for (const rawStep of rawSteps.slice(0, 30)) {
        const s = rawStep as Record<string, unknown>;
        const matched =
          findAgent(
            db,
            organizationId,
            typeof s.agentId === "string" ? s.agentId : undefined,
            typeof s.agentName === "string" ? s.agentName : undefined,
            true
          ) || fallbackAgent;
        if (!matched) {
          return {
            ok: false,
            error: "Workflow requires at least one enabled agent first. Create an agent first.",
          };
        }
        resolvedSteps.push({
          type: "agent_task",
          agentId: String(matched.id),
          title: String(s.title || "Step").trim().slice(0, 160),
          description: String(s.description || s.title || "Execute step").trim().slice(0, 12_000),
        });
      }

      const workflowId = uidFn();
      db.prepare("INSERT INTO workflows VALUES (?, ?, ?, ?, 1, ?)").run(
        workflowId,
        organizationId,
        wfName.slice(0, 100),
        JSON.stringify(resolvedSteps),
        nowFn()
      );
      auditFn(organizationId, userId, "workflow.created", {
        workflowId,
        via: "workspace_tool",
      });
      collectedActions.push({ type: "refresh_data", scope: "workflows" });
      if (args.openPage) {
        collectedActions.push({ type: "navigate", tab: "workflows" });
      }
      return { ok: true, workflowId, name: wfName, steps: resolvedSteps.length };
    }

    case "run_council": {
      const councilPrompt = String(args.prompt || "").trim();
      if (!councilPrompt) {
        return { ok: false, error: "Council prompt is required." };
      }
      const requested = Array.isArray(args.agentNamesOrIds)
        ? args.agentNamesOrIds.map(String)
        : [];
      let chosenAgents: Array<Record<string, unknown>> = [];
      for (const token of requested) {
        const found = findAgent(db, organizationId, token, token, true);
        if (found && !chosenAgents.some((a) => a.id === found.id)) {
          chosenAgents.push(found);
        }
      }
      if (chosenAgents.length < 2) {
        chosenAgents = db
          .prepare(
            "SELECT * FROM agents WHERE organization_id = ? AND enabled = 1 ORDER BY created_at DESC LIMIT 4"
          )
          .all(organizationId) as Array<Record<string, unknown>>;
      }
      if (chosenAgents.length < 2) {
        return {
          ok: false,
          error: "At least 2 enabled agents are needed to run an Agent Council.",
        };
      }
      const results: Array<{ agentId: string; agent: string; answer: string }> = [];
      for (const agent of chosenAgents) {
        try {
          const answer = await generateFn({
            provider: String(agent.provider) as "gemini" | "openai" | "anthropic" | "ollama",
            model: String(agent.model),
            systemInstruction: `You are ${String(agent.name)}. Role: ${String(agent.role)}`,
            prompt: `Analyze this request independently:\n\n${councilPrompt}`,
          });
          results.push({ agentId: String(agent.id), agent: String(agent.name), answer });
        } catch (err) {
          results.push({
            agentId: String(agent.id),
            agent: String(agent.name),
            answer: `[Agent unavailable: ${err instanceof Error ? err.message : String(err)}]`,
          });
        }
      }
      let synthesis = "";
      try {
        synthesis = await generateFn({
          provider: String(chosenAgents[0].provider) as "gemini" | "openai" | "anthropic" | "ollama",
          model: String(chosenAgents[0].model),
          prompt: `Synthesize these independent agent analyses cleanly:\n\n${JSON.stringify(results)}`,
        });
      } catch {
        synthesis = results.map((r) => `${r.agent}: ${r.answer}`).join("\n\n");
      }
      auditFn(organizationId, userId, "council.completed", {
        agents: chosenAgents.length,
        via: "workspace_tool",
      });
      if (args.openPage) {
        collectedActions.push({ type: "navigate", tab: "council" });
      }
      return { ok: true, agentCount: chosenAgents.length, synthesis, results };
    }

    case "open_conversation": {
      const convId = typeof args.conversationId === "string" ? args.conversationId.trim() : "";
      const query = typeof args.titleQuery === "string" ? args.titleQuery.trim().toLowerCase() : "";
      const target = args.target === "work" ? "work" : "chat";

      let found: { id: string; title: string } | undefined;
      if (convId) {
        found = db
          .prepare(
            "SELECT id, title FROM conversations WHERE id = ? AND organization_id = ? AND user_id = ?"
          )
          .get(convId, organizationId, userId) as { id: string; title: string } | undefined;
      }
      if (!found) {
        const list = db
          .prepare(
            "SELECT id, title FROM conversations WHERE organization_id = ? AND user_id = ? ORDER BY created_at DESC LIMIT 50"
          )
          .all(organizationId, userId) as Array<{ id: string; title: string }>;
        if (query) {
          found = list.find((c) => c.title.toLowerCase().includes(query));
        } else {
          found = list[0];
        }
      }
      if (!found) {
        return { ok: false, error: "No matching saved conversation was found." };
      }
      collectedActions.push({ type: "navigate", tab: target });
      collectedActions.push({
        type: "open_conversation",
        target,
        conversationId: found.id,
        title: found.title,
      });
      return { ok: true, openedConversationId: found.id, title: found.title, target };
    }

    case "update_plan": {
      if (!isOwnerOrAdmin(userRole)) {
        return { ok: false, error: "Administrator or owner role required to update plan." };
      }
      const plan = String(args.plan || "").trim();
      if (!VALID_PLANS.has(plan)) {
        return { ok: false, error: `Invalid plan "${plan}".` };
      }
      db.prepare("UPDATE organizations SET plan = ? WHERE id = ?").run(plan, organizationId);
      auditFn(organizationId, userId, "billing.plan_updated", {
        plan,
        via: "workspace_tool",
      });
      collectedActions.push({ type: "refresh_data", scope: "plan" });
      if (args.openPage) {
        collectedActions.push({ type: "navigate", tab: "pricing" });
      }
      return { ok: true, plan };
    }

    case "set_brand_voice": {
      if (!isOwnerOrAdmin(userRole)) {
        return { ok: false, error: "Administrator or owner role required to update brand voice." };
      }
      const brandVoice = String(args.brandVoice || "").trim().slice(0, 4000);
      db.prepare("UPDATE organizations SET brand_voice = ? WHERE id = ?").run(
        brandVoice,
        organizationId
      );
      auditFn(organizationId, userId, "brand_voice.updated", {
        length: brandVoice.length,
        via: "workspace_tool",
      });
      collectedActions.push({ type: "refresh_data", scope: "admin" });
      if (args.openPage) {
        collectedActions.push({ type: "navigate", tab: "admin" });
      }
      return { ok: true, brandVoice };
    }

    case "inspect_gohighlevel_and_crm": {
      const search = typeof args.search === "string" ? args.search.trim().toLowerCase() : "";
      const ghlRow = db
        .prepare(
          `SELECT auth_mode, location_id, location_name, last_tested_at, last_test_status, last_test_message,
                  (pit_token != '') AS has_pit,
                  (oauth_access_token != '') AS has_oauth,
                  (oauth_client_id != '') AS has_client_id,
                  (webhook_secret != '') AS has_webhook
           FROM ghl_integrations WHERE organization_id = ?`
        )
        .get(organizationId) as
        | {
            auth_mode: string;
            location_id: string;
            location_name: string;
            last_tested_at: string | null;
            last_test_status: string;
            last_test_message: string;
            has_pit: number;
            has_oauth: number;
            has_client_id: number;
            has_webhook: number;
          }
        | undefined;

      const checklistRows = db
        .prepare("SELECT item_key, checked, note, updated_at FROM ghl_checklist_state WHERE organization_id = ?")
        .all(organizationId) as Array<{ item_key: string; checked: number; note: string; updated_at: string }>;
      const checkedMap = new Map(checklistRows.map((r) => [r.item_key, r]));
      const completedItems = GHL_CORE_CHECKLIST.filter((i) => checkedMap.get(i.key)?.checked === 1).map(
        (i) => ({ key: i.key, label: i.label, group: i.group })
      );
      const pendingItems = GHL_CORE_CHECKLIST.filter((i) => checkedMap.get(i.key)?.checked !== 1)
        .slice(0, 18)
        .map((i) => ({ key: i.key, label: i.label, group: i.group }));

      let contactsSql =
        "SELECT id, first_name, last_name, company, email, phone, status, tags, created_at FROM bh_contacts WHERE tenant_org_id = ?";
      const contactsParams: string[] = [organizationId];
      if (search) {
        contactsSql +=
          " AND LOWER(COALESCE(first_name,'') || ' ' || COALESCE(last_name,'') || ' ' || COALESCE(company,'') || ' ' || COALESCE(email,'')) LIKE ?";
        contactsParams.push(`%${search}%`);
      }
      contactsSql += " ORDER BY created_at DESC LIMIT 20";
      const contacts = db.prepare(contactsSql).all(...contactsParams) as Array<Record<string, unknown>>;

      const pipelines = db
        .prepare("SELECT id, name, is_default FROM bh_pipelines WHERE tenant_org_id = ? ORDER BY created_at DESC LIMIT 10")
        .all(organizationId) as Array<{ id: string; name: string; is_default: number }>;

      const deals = db
        .prepare(
          `SELECT d.id, d.name, d.value, d.status, s.name AS stage_name, p.name AS pipeline_name
           FROM bh_deals d
           LEFT JOIN bh_pipeline_stages s ON s.id = d.stage_id
           LEFT JOIN bh_pipelines p ON p.id = d.pipeline_id
           WHERE d.tenant_org_id = ?
           ORDER BY d.created_at DESC LIMIT 20`
        )
        .all(organizationId) as Array<Record<string, unknown>>;

      const ghlConfigured = Boolean((ghlRow?.has_pit || ghlRow?.has_oauth) && ghlRow?.location_id);
      let liveGhl: Record<string, unknown> | null = null;
      if (args.fetchLiveGhl && ghlConfigured) {
        const creds = await resolveGhlCredentialsSafe(deps);
        if (creds.ok) {
          try {
            const [cRes, pRes, oRes] = await Promise.all([
              listGhlContacts(creds.token, creds.locationId, search || undefined, 10),
              listGhlPipelines(creds.token, creds.locationId),
              searchGhlOpportunities(creds.token, creds.locationId, { query: search || undefined, limit: 10 }),
            ]);
            liveGhl = {
              contactsCount: cRes.contacts?.length || 0,
              contacts: (cRes.contacts || []).slice(0, 10),
              pipelines: (pRes.pipelines || []).slice(0, 10),
              opportunities: (oRes.opportunities || []).slice(0, 10),
            };
          } catch (err) {
            liveGhl = { error: err instanceof Error ? err.message : "Failed querying live GoHighLevel API" };
          }
        }
      }

      return {
        ok: true,
        businessHubAccess: deps.hasBusinessHubAccess !== false,
        gohighlevel: {
          configured: true,
          externalConfigured: ghlConfigured,
          mode: ghlConfigured ? "external" : "local",
          authMode: ghlRow?.auth_mode || "pit",
          locationId: ghlRow?.location_id || "local-ghl-prototype",
          locationName: ghlRow?.location_name || "Local GoHighLevel Prototype",
          hasPitToken: Boolean(ghlRow?.has_pit),
          hasOAuthToken: Boolean(ghlRow?.has_oauth),
          hasOAuthClientId: Boolean(ghlRow?.has_client_id),
          hasWebhookSecret: Boolean(ghlRow?.has_webhook),
          lastTestStatus: ghlConfigured ? ghlRow?.last_test_status || "unconfigured" : "local_active",
          lastTestMessage:
            ghlRow?.last_test_message ||
            "Open-source local GoHighLevel prototype engine active (zero API keys required).",
          lastTestedAt: ghlRow?.last_tested_at || null,
          checklistCompleted: completedItems.length,
          checklistTotal: GHL_CORE_CHECKLIST.length,
          completedItems,
          pendingItemsSample: pendingItems,
          ...(liveGhl ? { liveGhl } : {}),
        },
        nativeCrm: {
          contactsCount: contacts.length,
          contacts,
          pipelines,
          dealsCount: deals.length,
          deals,
        },
      };
    }

    case "create_crm_contact": {
      if (deps.hasBusinessHubAccess === false) {
        return {
          ok: false,
          error: "Business & CRM Hub requires an unlocked Business Hub entitlement or Growth/Enterprise plan.",
        };
      }
      const firstName = String(args.firstName || "").trim().slice(0, 100);
      const lastName = String(args.lastName || "").trim().slice(0, 100);
      if (!firstName && !lastName) {
        return { ok: false, error: "A first or last name is required for CRM contacts." };
      }
      const company = String(args.company || "").trim().slice(0, 200);
      const email = String(args.email || "").trim().toLowerCase().slice(0, 320);
      const phone = String(args.phone || "").trim().slice(0, 80);
      const status = ["lead", "qualified", "customer", "archived"].includes(String(args.status || ""))
        ? String(args.status)
        : "lead";
      const tags = Array.isArray(args.tags)
        ? args.tags.map((t) => String(t).trim().slice(0, 60)).filter(Boolean).slice(0, 15)
        : [];
      const contactId = uidFn();
      const ts = nowFn();

      db.prepare(
        `INSERT INTO bh_contacts
         (id, tenant_org_id, organization_id, first_name, last_name, company, email, phone, title, source, status, tags, custom_fields, notes, created_at, updated_at)
         VALUES (?, ?, NULL, ?, ?, ?, ?, ?, '', 'native', ?, ?, '{}', '', ?, ?)`
      ).run(contactId, organizationId, firstName, lastName, company, email, phone, status, JSON.stringify(tags), ts, ts);

      db.prepare(
        `INSERT INTO bh_audit_log
         (id, tenant_org_id, organization_id, actor_id, action, resource_type, resource_id, details, created_at)
         VALUES (?, ?, NULL, ?, 'create', 'contact', ?, ?, ?)`
      ).run(uidFn(), organizationId, userId, contactId, JSON.stringify({ via: "workspace_tool" }), ts);

      auditFn(organizationId, userId, "bh.contact_created", { contactId, via: "workspace_tool" });

      let ghlSync: Record<string, unknown> = { attempted: false };
      if (args.syncToGhl && isOwnerOrAdmin(userRole)) {
        const creds = await resolveGhlCredentialsSafe(deps);
        if (creds.ok) {
          try {
            const ghlCreated = await createGhlContact(creds.token, creds.locationId, {
              firstName,
              lastName: lastName || undefined,
              email: email || undefined,
              phone: phone || undefined,
              companyName: company || undefined,
              tags,
            });
            ghlSync = { attempted: true, ok: true, ghlContact: ghlCreated.contact || ghlCreated };
          } catch (err) {
            ghlSync = {
              attempted: true,
              ok: false,
              error: err instanceof Error ? err.message : "GoHighLevel sync failed",
            };
          }
        } else {
          ghlSync = { attempted: true, ok: false, error: creds.error };
        }
      }

      collectedActions.push({ type: "refresh_data", scope: "business" });
      if (args.openPage) {
        collectedActions.push({
          type: "navigate",
          tab: "business",
          businessSection: "native",
          nativeSubTab: "crm",
        });
      }
      return {
        ok: true,
        contact: { id: contactId, firstName, lastName, company, email, phone, status, tags },
        ghlSync,
      };
    }

    case "create_crm_opportunity": {
      if (deps.hasBusinessHubAccess === false) {
        return {
          ok: false,
          error: "Business & CRM Hub requires an unlocked Business Hub entitlement or Growth/Enterprise plan.",
        };
      }
      const dealName = String(args.name || "").trim().slice(0, 200);
      if (!dealName) {
        return { ok: false, error: "Deal/opportunity name is required." };
      }
      const value = Math.max(0, Number(args.value || 0) || 0);
      const status = ["open", "won", "lost"].includes(String(args.status || "")) ? String(args.status) : "open";
      const ts = nowFn();

      let contactId: string | null = null;
      if (typeof args.contactId === "string" && args.contactId.trim()) {
        const row = db
          .prepare("SELECT id FROM bh_contacts WHERE id = ? AND tenant_org_id = ?")
          .get(args.contactId.trim(), organizationId) as { id: string } | undefined;
        if (row) contactId = row.id;
      } else if (typeof args.contactName === "string" && args.contactName.trim()) {
        const q = args.contactName.trim().toLowerCase();
        const contacts = db
          .prepare("SELECT id, first_name, last_name, email FROM bh_contacts WHERE tenant_org_id = ? ORDER BY created_at DESC LIMIT 50")
          .all(organizationId) as Array<{ id: string; first_name: string; last_name: string; email: string | null }>;
        const match = contacts.find((c) =>
          `${c.first_name} ${c.last_name} ${c.email || ""}`.toLowerCase().includes(q)
        );
        if (match) contactId = match.id;
      }

      let pipelineRow: { id: string; name: string } | undefined;
      if (typeof args.pipelineName === "string" && args.pipelineName.trim()) {
        const pQ = args.pipelineName.trim().toLowerCase();
        const allPipes = db
          .prepare("SELECT id, name FROM bh_pipelines WHERE tenant_org_id = ? ORDER BY created_at DESC")
          .all(organizationId) as Array<{ id: string; name: string }>;
        pipelineRow = allPipes.find((p) => p.name.toLowerCase().includes(pQ));
      }
      if (!pipelineRow) {
        pipelineRow = db
          .prepare("SELECT id, name FROM bh_pipelines WHERE tenant_org_id = ? ORDER BY is_default DESC, created_at DESC LIMIT 1")
          .get(organizationId) as { id: string; name: string } | undefined;
      }

      let stageRow: { id: string; name: string } | undefined;
      if (!pipelineRow) {
        const newPipeId = uidFn();
        const defaultPipeName =
          typeof args.pipelineName === "string" && args.pipelineName.trim()
            ? args.pipelineName.trim().slice(0, 160)
            : "Sales Pipeline";
        const stageNames = ["New Lead", "Qualified", "Proposal", "Negotiation", "Won", "Lost"];
        db.transaction(() => {
          db.prepare(
            "INSERT INTO bh_pipelines (id, tenant_org_id, organization_id, name, description, is_default, created_at) VALUES (?, ?, NULL, ?, '', 1, ?)"
          ).run(newPipeId, organizationId, defaultPipeName, ts);
          stageNames.forEach((stName, idx) => {
            const stId = uidFn();
            db.prepare(
              "INSERT INTO bh_pipeline_stages (id, pipeline_id, name, position, probability, created_at) VALUES (?, ?, ?, ?, ?, ?)"
            ).run(stId, newPipeId, stName, idx, idx === stageNames.length - 1 ? 0 : idx * 25, ts);
            if (idx === 0) stageRow = { id: stId, name: stName };
          });
        })();
        pipelineRow = { id: newPipeId, name: defaultPipeName };
      } else {
        stageRow = db
          .prepare("SELECT id, name FROM bh_pipeline_stages WHERE pipeline_id = ? ORDER BY position ASC LIMIT 1")
          .get(pipelineRow.id) as { id: string; name: string } | undefined;
      }

      const dealId = uidFn();
      db.prepare(
        `INSERT INTO bh_deals
         (id, tenant_org_id, organization_id, contact_id, pipeline_id, stage_id, name, description, value, currency, status, expected_close_date, custom_fields, created_at, updated_at)
         VALUES (?, ?, NULL, ?, ?, ?, ?, '', ?, 'USD', ?, NULL, '{}', ?, ?)`
      ).run(dealId, organizationId, contactId, pipelineRow.id, stageRow?.id || null, dealName, value, status, ts, ts);

      db.prepare(
        `INSERT INTO bh_audit_log
         (id, tenant_org_id, organization_id, actor_id, action, resource_type, resource_id, details, created_at)
         VALUES (?, ?, NULL, ?, 'create', 'deal', ?, ?, ?)`
      ).run(uidFn(), organizationId, userId, dealId, JSON.stringify({ via: "workspace_tool" }), ts);

      auditFn(organizationId, userId, "bh.deal_created", { dealId, via: "workspace_tool" });
      collectedActions.push({ type: "refresh_data", scope: "business" });
      if (args.openPage) {
        collectedActions.push({
          type: "navigate",
          tab: "business",
          businessSection: "native",
          nativeSubTab: "crm",
        });
      }

      return {
        ok: true,
        deal: {
          id: dealId,
          name: dealName,
          value,
          status,
          pipelineName: pipelineRow.name,
          stageName: stageRow?.name || null,
          contactId,
        },
      };
    }

    case "update_ghl_checklist": {
      if (deps.hasBusinessHubAccess === false) {
        return {
          ok: false,
          error: "Business & CRM Hub requires an unlocked Business Hub entitlement.",
        };
      }
      const key = String(args.key || "").trim();
      if (!VALID_CHECKLIST_KEYS.has(key)) {
        return {
          ok: false,
          error: `Unknown GHL checklist key "${key}". Valid keys include: ${GHL_CORE_CHECKLIST.slice(0, 12)
            .map((i) => i.key)
            .join(", ")}.`,
        };
      }
      const checked = Boolean(args.checked);
      const note = String(args.note || "").trim().slice(0, 500);
      const ts = nowFn();

      db.prepare(
        `INSERT INTO ghl_checklist_state (organization_id, item_key, checked, note, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(organization_id, item_key) DO UPDATE SET
           checked = excluded.checked,
           note = excluded.note,
           updated_at = excluded.updated_at`
      ).run(organizationId, key, checked ? 1 : 0, note, ts);

      auditFn(organizationId, userId, "ghl.checklist_updated", { key, checked, via: "workspace_tool" });
      collectedActions.push({ type: "refresh_data", scope: "business" });
      if (args.openPage) {
        collectedActions.push({
          type: "navigate",
          tab: "business",
          businessSection: "checklist",
        });
      }
      return { ok: true, key, checked, note };
    }

    case "manage_ghl_crm": {
      if (deps.hasBusinessHubAccess === false) {
        return {
          ok: false,
          error: "Business & CRM Hub requires an unlocked Business Hub entitlement.",
        };
      }
      const action = String(args.action || "").trim();

      const summarizePage = (p: ReturnType<typeof createLocalGhlPage>) => ({
        id: p.id,
        name: p.name,
        slug: p.slug,
        pageType: p.pageType,
        status: p.status,
        headline: p.headline,
        ctaLabel: p.ctaLabel,
        captureLeads: p.captureLeads,
        livePath: p.livePath,
        visits: p.visits,
        submissions: p.submissions,
        updatedAt: p.updatedAt,
      });

      if (action === "list_pages") {
        const pages = listLocalGhlPages(db, organizationId, {
          q: typeof args.query === "string" ? args.query : undefined,
          pageType: typeof args.pageType === "string" ? args.pageType : undefined,
        });
        if (args.openPage === true) {
          collectedActions.push({
            type: "navigate",
            tab: "business",
            businessSection: "ghl",
            ghlPanel: "sites",
          });
        }
        return {
          ok: true,
          mode: "local",
          pages: pages.map(summarizePage),
        };
      }

      if (action === "create_page") {
        const templateRaw = typeof args.templateId === "string" ? args.templateId : "";
        const validTemplates: ReadonlySet<string> = new Set([
          "security-audit-funnel",
          "consulting-landing-page",
          "product-launch-waitlist",
        ]);
        const templateId = validTemplates.has(templateRaw)
          ? (templateRaw as LocalPageTemplateId)
          : undefined;
        const created = createLocalGhlPage(
          db,
          organizationId,
          {
            templateId,
            name: typeof args.name === "string" ? args.name : undefined,
            slug: typeof args.slug === "string" ? args.slug : undefined,
            pageType: args.pageType === "website" ? "website" : args.pageType === "funnel" ? "funnel" : undefined,
            status: args.status === "draft" ? "draft" : "published",
            headline: typeof args.headline === "string" ? args.headline : undefined,
            subheadline: typeof args.subheadline === "string" ? args.subheadline : undefined,
            ctaLabel: typeof args.ctaLabel === "string" ? args.ctaLabel : undefined,
            primaryColor: typeof args.primaryColor === "string" ? args.primaryColor : undefined,
            captureLeads: typeof args.captureLeads === "boolean" ? args.captureLeads : undefined,
            customHtml: typeof args.customHtml === "string" ? args.customHtml : undefined,
          },
          uidFn,
          nowFn
        );
        auditFn(organizationId, userId, "ghl.page_created", {
          pageId: created.id,
          slug: created.slug,
          status: created.status,
          via: "workspace_tool",
        });
        collectedActions.push({ type: "refresh_data", scope: "business" });
        if (args.openPage !== false) {
          collectedActions.push({
            type: "navigate",
            tab: "business",
            businessSection: "ghl",
            ghlPanel: "sites",
          });
        }
        return { ok: true, mode: "local", page: summarizePage(created) };
      }

      if (action === "update_page" || action === "publish_page") {
        const pageId = String(args.pageId || "").trim();
        if (!pageId) {
          return { ok: false, error: "pageId is required for update_page / publish_page." };
        }
        const updated = updateLocalGhlPage(
          db,
          organizationId,
          pageId,
          {
            name: typeof args.name === "string" ? args.name : undefined,
            slug: typeof args.slug === "string" ? args.slug : undefined,
            pageType: args.pageType === "website" ? "website" : args.pageType === "funnel" ? "funnel" : undefined,
            status:
              action === "publish_page"
                ? "published"
                : args.status === "draft" || args.status === "published"
                  ? args.status
                  : undefined,
            headline: typeof args.headline === "string" ? args.headline : undefined,
            subheadline: typeof args.subheadline === "string" ? args.subheadline : undefined,
            ctaLabel: typeof args.ctaLabel === "string" ? args.ctaLabel : undefined,
            primaryColor: typeof args.primaryColor === "string" ? args.primaryColor : undefined,
            captureLeads: typeof args.captureLeads === "boolean" ? args.captureLeads : undefined,
            customHtml: typeof args.customHtml === "string" ? args.customHtml : undefined,
          },
          nowFn
        );
        if (!updated) {
          return { ok: false, error: "Page not found." };
        }
        auditFn(organizationId, userId, action === "publish_page" ? "ghl.page_published" : "ghl.page_updated", {
          pageId: updated.id,
          slug: updated.slug,
          status: updated.status,
          via: "workspace_tool",
        });
        collectedActions.push({ type: "refresh_data", scope: "business" });
        if (args.openPage !== false) {
          collectedActions.push({
            type: "navigate",
            tab: "business",
            businessSection: "ghl",
            ghlPanel: "sites",
          });
        }
        return { ok: true, mode: "local", page: summarizePage(updated) };
      }

      if (action === "delete_page") {
        const pageId = String(args.pageId || "").trim();
        if (!pageId) {
          return { ok: false, error: "pageId is required for delete_page." };
        }
        const deleted = deleteLocalGhlPage(db, organizationId, pageId);
        if (!deleted) {
          return { ok: false, error: "Page not found." };
        }
        auditFn(organizationId, userId, "ghl.page_deleted", { pageId, via: "workspace_tool" });
        collectedActions.push({ type: "refresh_data", scope: "business" });
        return { ok: true, mode: "local", deletedPageId: pageId };
      }

      const creds = await resolveGhlCredentialsSafe(deps);

      if (!creds.ok) {
        // Keyless Local Open-Source GoHighLevel Prototype Execution
        switch (action) {
          case "test_connection": {
            const pipelines = ensureDefaultLocalGhlPipeline(db, organizationId, uidFn, nowFn);
            const calendars = ensureDefaultLocalCalendars(db, organizationId, uidFn, nowFn);
            collectedActions.push({ type: "refresh_data", scope: "business" });
            return {
              ok: true,
              connected: true,
              mode: "local",
              locationId: "local-ghl-prototype",
              locationName: "Local GoHighLevel Prototype",
              pipelinesCount: pipelines.length,
              calendarsCount: calendars.length,
            };
          }
          case "list_contacts": {
            const contacts = listLocalGhlContacts(
              db,
              organizationId,
              typeof args.query === "string" ? args.query : undefined,
              30
            );
            return { ok: true, mode: "local", contacts };
          }
          case "create_contact": {
            const contact = createLocalGhlContact(
              db,
              organizationId,
              userId,
              {
                firstName: typeof args.firstName === "string" ? args.firstName : undefined,
                lastName: typeof args.lastName === "string" ? args.lastName : undefined,
                email: typeof args.email === "string" ? args.email : undefined,
                phone: typeof args.phone === "string" ? args.phone : undefined,
                companyName: typeof args.companyName === "string" ? args.companyName : undefined,
              },
              uidFn,
              nowFn
            );
            collectedActions.push({ type: "refresh_data", scope: "business" });
            return { ok: true, mode: "local", contact };
          }
          case "list_pipelines": {
            const pipelines = ensureDefaultLocalGhlPipeline(db, organizationId, uidFn, nowFn);
            return { ok: true, mode: "local", pipelines };
          }
          case "list_opportunities": {
            ensureDefaultLocalGhlPipeline(db, organizationId, uidFn, nowFn);
            const opportunities = listLocalGhlOpportunities(db, organizationId, {
              query: typeof args.query === "string" ? args.query : undefined,
              pipelineId: typeof args.pipelineId === "string" ? args.pipelineId : undefined,
              limit: 30,
            });
            return { ok: true, mode: "local", opportunities };
          }
          case "create_opportunity": {
            const oppName = String(args.name || "").trim();
            if (!oppName) {
              return { ok: false, error: "Opportunity name is required." };
            }
            const opportunity = createLocalGhlOpportunity(
              db,
              organizationId,
              userId,
              {
                pipelineId: typeof args.pipelineId === "string" ? args.pipelineId : undefined,
                contactId: typeof args.contactId === "string" ? args.contactId : undefined,
                name: oppName,
                monetaryValue: typeof args.monetaryValue === "number" ? args.monetaryValue : undefined,
              },
              uidFn,
              nowFn
            );
            collectedActions.push({ type: "refresh_data", scope: "business" });
            return { ok: true, mode: "local", opportunity };
          }
          case "list_conversations": {
            const conversations = listLocalGhlConversations(
              db,
              organizationId,
              typeof args.query === "string" ? args.query : undefined,
              30
            );
            return { ok: true, mode: "local", conversations };
          }
          case "send_message": {
            const contactId = String(args.contactId || "").trim();
            const message = String(args.message || "").trim();
            const messageType = args.messageType === "SMS" ? "SMS" : "Email";
            if (!contactId || !message) {
              return { ok: false, error: "contactId and message are required to send a GHL message." };
            }
            const sent = sendLocalGhlMessage(
              db,
              organizationId,
              userId,
              {
                type: messageType,
                contactId,
                subject: messageType === "Email" ? String(args.subject || "ARTEX Update") : undefined,
                message,
              },
              uidFn,
              nowFn
            );
            collectedActions.push({ type: "refresh_data", scope: "business" });
            return { ok: true, mode: "local", sent };
          }
          case "list_calendars": {
            const calendars = ensureDefaultLocalCalendars(db, organizationId, uidFn, nowFn);
            return { ok: true, mode: "local", calendars };
          }
          case "list_invoices": {
            const invoices = listLocalGhlInvoices(db, organizationId, 30);
            return { ok: true, mode: "local", invoices };
          }
          default:
            return { ok: false, error: `Unsupported GoHighLevel action "${action}".` };
        }
      }

      try {
        switch (action) {
          case "test_connection": {
            const loc = await fetchGhlLocation(creds.token, creds.locationId);
            const locObj = (loc.location || loc) as Record<string, unknown>;
            const locName =
              (typeof locObj.name === "string" && locObj.name) ||
              (typeof locObj.companyName === "string" && locObj.companyName) ||
              creds.locationId;
            db.prepare(
              "UPDATE ghl_integrations SET location_name = ?, last_tested_at = ?, last_test_status = 'connected', last_test_message = ?, updated_at = ? WHERE organization_id = ?"
            ).run(locName, nowFn(), `Connected to ${locName} via AI workspace tool`, nowFn(), organizationId);
            collectedActions.push({ type: "refresh_data", scope: "business" });
            return { ok: true, connected: true, mode: "external", locationId: creds.locationId, locationName: locName };
          }
          case "list_contacts": {
            const res = await listGhlContacts(
              creds.token,
              creds.locationId,
              typeof args.query === "string" ? args.query : undefined,
              20
            );
            return { ok: true, mode: "external", contacts: res.contacts || [] };
          }
          case "create_contact": {
            const res = await createGhlContact(creds.token, creds.locationId, {
              firstName: typeof args.firstName === "string" ? args.firstName : undefined,
              lastName: typeof args.lastName === "string" ? args.lastName : undefined,
              email: typeof args.email === "string" ? args.email : undefined,
              phone: typeof args.phone === "string" ? args.phone : undefined,
              companyName: typeof args.companyName === "string" ? args.companyName : undefined,
            });
            collectedActions.push({ type: "refresh_data", scope: "business" });
            return { ok: true, mode: "external", contact: res.contact || res };
          }
          case "list_pipelines": {
            const res = await listGhlPipelines(creds.token, creds.locationId);
            return { ok: true, mode: "external", pipelines: res.pipelines || [] };
          }
          case "list_opportunities": {
            const res = await searchGhlOpportunities(creds.token, creds.locationId, {
              query: typeof args.query === "string" ? args.query : undefined,
              pipelineId: typeof args.pipelineId === "string" ? args.pipelineId : undefined,
              limit: 20,
            });
            return { ok: true, mode: "external", opportunities: res.opportunities || [] };
          }
          case "create_opportunity": {
            const pipelineId = String(args.pipelineId || "").trim();
            const contactId = String(args.contactId || "").trim();
            const oppName = String(args.name || "").trim();
            if (!pipelineId || !contactId || !oppName) {
              return {
                ok: false,
                error: "pipelineId, contactId, and name are required to create a GoHighLevel opportunity.",
              };
            }
            const res = await createGhlOpportunity(creds.token, creds.locationId, {
              pipelineId,
              contactId,
              name: oppName,
              monetaryValue: typeof args.monetaryValue === "number" ? args.monetaryValue : undefined,
            });
            collectedActions.push({ type: "refresh_data", scope: "business" });
            return { ok: true, mode: "external", opportunity: res.opportunity || res };
          }
          case "list_conversations": {
            const res = await searchGhlConversations(
              creds.token,
              creds.locationId,
              typeof args.query === "string" ? args.query : undefined,
              20
            );
            return { ok: true, mode: "external", conversations: res.conversations || [] };
          }
          case "send_message": {
            const contactId = String(args.contactId || "").trim();
            const message = String(args.message || "").trim();
            const type = args.messageType === "SMS" ? "SMS" : "Email";
            if (!contactId || !message) {
              return { ok: false, error: "contactId and message are required to send a GHL message." };
            }
            const res = await sendGhlMessage(creds.token, {
              type,
              contactId,
              subject: type === "Email" ? String(args.subject || "ARTEX Update") : undefined,
              message,
            });
            collectedActions.push({ type: "refresh_data", scope: "business" });
            return { ok: true, mode: "external", sent: res };
          }
          case "list_calendars": {
            const calendars = ensureDefaultLocalCalendars(db, organizationId, uidFn, nowFn);
            return { ok: true, mode: "local", calendars };
          }
          case "list_invoices": {
            const invoices = listLocalGhlInvoices(db, organizationId, 30);
            return { ok: true, mode: "local", invoices };
          }
          default:
            return { ok: false, error: `Unsupported GoHighLevel action "${action}".` };
        }
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : "GoHighLevel API call failed",
        };
      }
    }

    default:
      return { ok: false, error: `Unknown tool: ${name}` };
  }
}

function extractGeminiTurnText(response: GenerateContentResponse): string {
  const direct = (response.text || "").trim();
  if (direct) return direct;

  const parts = response.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return "";
  return parts
    .filter((p) => {
      const partObj = p as { text?: unknown; thought?: unknown };
      return partObj.thought !== true && typeof partObj.text === "string";
    })
    .map((p) => String((p as { text: string }).text))
    .join("")
    .trim();
}

function buildThinkingConfigForCandidate(candidateModel: string, voiceMode: boolean) {
  if (!voiceMode) return {};
  if (candidateModel === "gemini-4-hydrogen" || candidateModel === "gemini-4-neon") {
    return { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } };
  }
  if (
    candidateModel === "gemini-3.1-flash-lite-preview" ||
    candidateModel === "gemini-3.1-flash-lite" ||
    candidateModel === "gemini-3.6-flash"
  ) {
    return { thinkingConfig: { thinkingBudget: 0 } };
  }
  return {};
}

export async function runGeminiWorkspaceAgentTurn({
  ai,
  withGeminiRetry,
  db,
  organizationId,
  userId,
  userRole,
  hasBusinessHubAccess = true,
  resolveGhlTokenFn,
  model,
  voiceMode = false,
  prompt,
  history,
  systemInstruction,
  inlineParts = [],
  clientContext,
  runTaskFn,
  generateFn,
  auditFn,
  uidFn,
  nowFn,
}: {
  ai: GoogleGenAI;
  withGeminiRetry: <T>(
    candidates: string[],
    fn: (modelName: string, signal?: AbortSignal) => Promise<T>
  ) => Promise<T>;
  db: Database.Database;
  organizationId: string;
  userId: string;
  userRole: string;
  hasBusinessHubAccess?: boolean;
  resolveGhlTokenFn?: ExecuteToolDeps["resolveGhlTokenFn"];
  model?: string;
  voiceMode?: boolean;
  prompt: string;
  history: Array<{ role: string; content: string }>;
  systemInstruction?: string;
  inlineParts?: Array<{ inlineData: { mimeType: string; data: string } }>;
  clientContext?: WorkspaceClientContext;
  runTaskFn: ExecuteToolDeps["runTaskFn"];
  generateFn: ExecuteToolDeps["generateFn"];
  auditFn: ExecuteToolDeps["auditFn"];
  uidFn: () => string;
  nowFn: () => string;
}): Promise<{
  answer: string;
  actions: WorkspaceAction[];
  usedModel: string;
}> {
  const workspaceSnapshot = buildWorkspaceSnapshotText(
    db,
    organizationId,
    userId,
    clientContext
  );
  const voiceModeInstruction = voiceMode
    ? "LIVE VOICE MODE: Answer directly in clear, natural spoken sentences (1 to 3 concise sentences for everyday conversation) unless the user explicitly asks for deep detail or code. Avoid long markdown tables or filler."
    : "";
  const fullSystemInstruction = [systemInstruction, workspaceSnapshot, voiceModeInstruction]
    .filter(Boolean)
    .join("\n\n");

  const resolvedModel = model?.trim() || "gemini-4-hydrogen";
  const defaultOrder = voiceMode
    ? [
        "gemini-4-hydrogen",
        "gemini-3.5-flash-lite",
        "gemini-3.1-flash-lite-preview",
        "gemini-flash-lite-latest",
        "gemini-3.1-flash-lite",
        "gemini-3-flash-preview",
      ]
    : [
        "gemini-4-hydrogen",
        "gemini-3.5-flash-lite",
        "gemini-3.1-flash-lite-preview",
        "gemini-flash-lite-latest",
        "gemini-3.1-flash-lite",
        "gemini-3-flash-preview",
      ];
  const candidates = Array.from(new Set([resolvedModel, ...defaultOrder].filter(Boolean)));

  const sanitizedHistory: Content[] = history
    .filter((m) => typeof m.content === "string" && m.content.trim().length > 0)
    .map((m) => ({
      role: m.role === "assistant" ? "model" : "user",
      parts: [{ text: m.content.trim() }],
    }));

  const contents: Content[] = [
    ...sanitizedHistory,
    {
      role: "user",
      parts: [...inlineParts, { text: prompt }],
    },
  ];

  const collectedActions: WorkspaceAction[] = [];
  let usedModel = resolvedModel;
  let finalText = "";

  for (let round = 0; round < 6; round++) {
    const response = await withGeminiRetry<GenerateContentResponse>(
      candidates,
      async (candidateModel, abortSignal) => {
        usedModel = candidateModel;
        const resp = await ai.models.generateContent({
          model: candidateModel,
          contents,
          config: {
            ...(abortSignal ? { abortSignal } : {}),
            systemInstruction: fullSystemInstruction,
            tools: [{ functionDeclarations: WORKSPACE_FUNCTION_DECLARATIONS }],
            ...buildThinkingConfigForCandidate(candidateModel, voiceMode),
          },
        });
        const hasCalls = Array.isArray(resp.functionCalls) && resp.functionCalls.length > 0;
        if (!hasCalls && !extractGeminiTurnText(resp)) {
          const finishReason = resp.candidates?.[0]?.finishReason || "EMPTY";
          throw new Error(`EMPTY_GEMINI_RESPONSE (${finishReason})`);
        }
        return resp;
      }
    ).catch(async () => {
      // Fallback: retry cleanly without function-calling tools in case tools triggered an empty/malformed turn
      const fallbackResp = await withGeminiRetry<GenerateContentResponse>(
        candidates,
        async (candidateModel, abortSignal) => {
          usedModel = candidateModel;
          const resp = await ai.models.generateContent({
            model: candidateModel,
            contents,
            config: {
              ...(abortSignal ? { abortSignal } : {}),
              systemInstruction: fullSystemInstruction,
              ...buildThinkingConfigForCandidate(candidateModel, voiceMode),
            },
          });
          if (!extractGeminiTurnText(resp)) {
            throw new Error("EMPTY_GEMINI_RESPONSE");
          }
          return resp;
        }
      );
      return fallbackResp;
    });

    const calls = response.functionCalls as
      | Array<{ id?: string; name?: string; args?: Record<string, unknown> }>
      | undefined;

    if (!calls || calls.length === 0) {
      finalText = extractGeminiTurnText(response);
      break;
    }

    const modelContent = response.candidates?.[0]?.content;
    if (modelContent) {
      contents.push(modelContent);
    } else {
      contents.push({
        role: "model",
        parts: calls.map((fc) => ({
          functionCall: { name: fc.name || "", args: fc.args || {} },
        })),
      });
    }

    const toolResponseParts = [];
    for (const call of calls) {
      const fnName = call.name || "";
      const fnArgs = (call.args || {}) as Record<string, unknown>;
      const result = await executeWorkspaceToolCall(
        fnName,
        fnArgs,
        {
          db,
          organizationId,
          userId,
          userRole,
          hasBusinessHubAccess,
          resolveGhlTokenFn,
          runTaskFn,
          generateFn,
          auditFn,
          uidFn,
          nowFn,
        },
        collectedActions
      );
      toolResponseParts.push({
        functionResponse: {
          name: fnName,
          ...(call.id ? { id: call.id } : {}),
          response: result,
        },
      });
    }

    contents.push({
      role: "user",
      parts: toolResponseParts,
    });
  }

  if (!finalText) {
    finalText =
      collectedActions.length > 0
        ? "Done — I updated your workspace and saved the changes."
        : "I'm ready. Let me know what you'd like to do next.";
  }

  return {
    answer: finalText,
    actions: collectedActions,
    usedModel,
  };
}
