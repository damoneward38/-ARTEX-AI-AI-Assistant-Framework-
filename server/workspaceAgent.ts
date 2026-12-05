import type Database from "better-sqlite3";
import { Type } from "@google/genai";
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

  lines.push(
    "\nConnected Plugin IDs available: " + PLUGIN_IDS.join(", "),
    "Workspace Pages/Tabs available: work (Live Work Canvas), chat (AI Chat), agents (Agents), tasks (Tasks), council (Agent Council), memory (Knowledge), workflows (Workflows), business (Business & CRM Hub), pricing (Pricing), admin (Admin), spectacle (3D Core).",
    "IMPORTANT: You ARE directly connected to the live ARTEX AI workspace tools. When the user asks you to open a page/tab, fill out a form, create/edit/delete an agent, create/run a task, save/search knowledge, create/run a workflow, run an agent council, open a saved chat, or inspect workspace data, CALL THE CORRESPONDING TOOL(S) immediately and confirm clearly what you saved or opened."
  );

  return lines.join("\n");
}

export const WORKSPACE_FUNCTION_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: "navigate_to_page",
    description:
      "Open or switch to any workspace page/tab in the UI (Live Work, AI Chat, Agents, Tasks, Council, Knowledge Memory, Workflows, Business & CRM Hub, Pricing, Admin, or 3D Core), optionally enabling split conversation mode.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        tab: {
          type: Type.STRING,
          description:
            "Target page: work, chat, agents, tasks, council, memory, workflows, business, pricing, admin, or spectacle",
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
      "Open a page and visually pre-fill form fields on screen (agent form, task form, memory entry, workflow builder, council prompt, or chat/work message box) without necessarily submitting it unless asked.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        target: {
          type: Type.STRING,
          description:
            "Which form to fill: agent, task, memory, workflow, council, chat_prompt, or work_prompt",
        },
        name: { type: Type.STRING, description: "For agent or workflow name" },
        role: { type: Type.STRING, description: "For agent role/description" },
        provider: { type: Type.STRING, description: "For agent provider: gemini, openai, anthropic, ollama" },
        model: { type: Type.STRING, description: "For agent model identifier" },
        pluginIds: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: "For agent plugins",
        },
        title: { type: Type.STRING, description: "For task title" },
        description: { type: Type.STRING, description: "For task description" },
        agentName: { type: Type.STRING, description: "For task or council agent selection by name" },
        content: { type: Type.STRING, description: "For memory content" },
        scope: { type: Type.STRING, description: "For memory scope: private or shared" },
        prompt: { type: Type.STRING, description: "For council, chat_prompt, or work_prompt text" },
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
];

interface ExecuteToolDeps {
  db: Database.Database;
  organizationId: string;
  userId: string;
  userRole: string;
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
      const rawTab = String(args.tab || "work").trim().toLowerCase() as WorkspaceTabId;
      const tab: WorkspaceTabId = VALID_TABS.has(rawTab) ? rawTab : "work";
      const splitView = typeof args.splitView === "boolean" ? args.splitView : undefined;
      const activePane = args.activePane === "A" || args.activePane === "B" ? args.activePane : undefined;
      collectedActions.push({ type: "navigate", tab, splitView, activePane });
      return { ok: true, navigatedTo: tab, splitView, activePane };
    }

    case "fill_form": {
      const targetRaw = String(args.target || "agent").trim();
      const targetToTab: Record<string, WorkspaceTabId> = {
        agent: "agents",
        task: "tasks",
        memory: "memory",
        workflow: "workflows",
        council: "council",
        chat_prompt: "chat",
        work_prompt: "work",
      };
      const targetTab = targetToTab[targetRaw] || "agents";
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
      collectedActions.push({ type: "navigate", tab: targetTab });
      collectedActions.push({
        type: "fill_form",
        target: (targetRaw in targetToTab ? targetRaw : "agent") as Extract<
          WorkspaceAction,
          { type: "fill_form" }
        >["target"],
        fields,
      });
      return { ok: true, openedTab: targetTab, target: targetRaw, filledFields: Object.keys(fields) };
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
      if (args.runNow && assignedAgent) {
        await runTaskFn(taskId, organizationId, userId);
        runResult = db
          .prepare("SELECT id, title, status, result, error FROM tasks WHERE id = ?")
          .get(taskId) as Record<string, unknown>;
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
        const answer = await generateFn({
          provider: String(agent.provider) as "gemini" | "openai" | "anthropic" | "ollama",
          model: String(agent.model),
          systemInstruction: `You are ${String(agent.name)}. Role: ${String(agent.role)}`,
          prompt: `Analyze this request independently:\n\n${councilPrompt}`,
        });
        results.push({ agentId: String(agent.id), agent: String(agent.name), answer });
      }
      const synthesis = await generateFn({
        provider: String(chosenAgents[0].provider) as "gemini" | "openai" | "anthropic" | "ollama",
        model: String(chosenAgents[0].model),
        prompt: `Synthesize these independent agent analyses cleanly:\n\n${JSON.stringify(results)}`,
      });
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

    default:
      return { ok: false, error: `Unknown tool: ${name}` };
  }
}

export async function runGeminiWorkspaceAgentTurn({
  ai,
  withGeminiRetry,
  db,
  organizationId,
  userId,
  userRole,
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
  const candidates =
    resolvedModel === "gemini-4-hydrogen"
      ? voiceMode
        ? [
            "gemini-3.1-flash-lite-preview",
            "gemini-flash-lite-latest",
            "gemini-3.1-flash-lite",
            "gemini-3-flash-preview",
            "gemini-4-hydrogen",
          ]
        : [
            "gemini-4-hydrogen",
            "gemini-3.1-flash-lite-preview",
            "gemini-flash-lite-latest",
            "gemini-3.1-flash-lite",
            "gemini-3-flash-preview",
          ]
      : [resolvedModel];

  const contents: Content[] = [
    ...history.map((m) => ({
      role: m.role === "assistant" ? "model" : "user",
      parts: [{ text: m.content }],
    })),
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
      (candidateModel, abortSignal) => {
        usedModel = candidateModel;
        const supportsZeroThinking =
          candidateModel === "gemini-3.1-flash-lite-preview" ||
          candidateModel === "gemini-3.1-flash-lite" ||
          candidateModel === "gemini-3.6-flash";
        return ai.models.generateContent({
          model: candidateModel,
          contents,
          config: {
            ...(abortSignal ? { abortSignal } : {}),
            systemInstruction: fullSystemInstruction,
            tools: [{ functionDeclarations: WORKSPACE_FUNCTION_DECLARATIONS }],
            ...(voiceMode && supportsZeroThinking
              ? { thinkingConfig: { thinkingBudget: 0 } }
              : {}),
          },
        });
      }
    );

    const calls = response.functionCalls as
      | Array<{ id?: string; name?: string; args?: Record<string, unknown> }>
      | undefined;

    if (!calls || calls.length === 0) {
      finalText = (response.text || "").trim();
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
