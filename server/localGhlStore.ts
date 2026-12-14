import type Database from "better-sqlite3";

export interface LocalGhlContact {
  id: string;
  contactName: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  companyName: string;
  tags: string[];
  status: string;
  source: string;
  createdAt: string;
}

export interface LocalGhlPipeline {
  id: string;
  name: string;
  stages: Array<{ id: string; name: string; position: number }>;
}

export interface LocalGhlOpportunity {
  id: string;
  name: string;
  status: string;
  monetaryValue: number;
  pipelineId: string;
  pipelineStageId: string;
  stageName?: string;
  contactId: string;
  contact?: { id: string; name: string; email: string };
}

export interface LocalGhlCalendar {
  id: string;
  name: string;
  slotDuration: number;
  description: string;
  active: boolean;
  source: "local";
}

function parseJsonArray(raw: unknown): string[] {
  if (typeof raw !== "string" || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map((x) => String(x)) : [];
  } catch {
    return [];
  }
}

export function ensureDefaultLocalGhlPipeline(
  db: Database.Database,
  orgId: string,
  uidFn: () => string,
  nowFn: () => string
): LocalGhlPipeline[] {
  let pipelines = db
    .prepare(
      "SELECT id, name FROM bh_pipelines WHERE tenant_org_id = ? ORDER BY is_default DESC, created_at ASC"
    )
    .all(orgId) as Array<{ id: string; name: string }>;

  if (pipelines.length === 0) {
    const ts = nowFn();
    const pipeId = uidFn();
    const stageNames = ["New Lead", "Qualified", "Proposal", "Negotiation", "Won", "Lost"];
    db.transaction(() => {
      db.prepare(
        "INSERT INTO bh_pipelines (id, tenant_org_id, organization_id, name, description, is_default, created_at) VALUES (?, ?, NULL, ?, ?, 1, ?)"
      ).run(pipeId, orgId, "GoHighLevel Local Pipeline", "Local-first CRM sales & delivery pipeline", ts);

      stageNames.forEach((stageName, idx) => {
        db.prepare(
          "INSERT INTO bh_pipeline_stages (id, pipeline_id, name, position, probability, created_at) VALUES (?, ?, ?, ?, ?, ?)"
        ).run(uidFn(), pipeId, stageName, idx, idx === stageNames.length - 1 ? 0 : idx * 25, ts);
      });
    })();

    pipelines = [{ id: pipeId, name: "GoHighLevel Local Pipeline" }];
  }

  return pipelines.map((pipe) => {
    const stages = db
      .prepare("SELECT id, name, position FROM bh_pipeline_stages WHERE pipeline_id = ? ORDER BY position ASC")
      .all(pipe.id) as Array<{ id: string; name: string; position: number }>;
    return {
      id: pipe.id,
      name: pipe.name,
      stages,
    };
  });
}

export function ensureDefaultLocalCalendars(
  db: Database.Database,
  orgId: string,
  uidFn: () => string,
  nowFn: () => string
): LocalGhlCalendar[] {
  db.exec(`
    CREATE TABLE IF NOT EXISTS ghl_local_calendars (
      id TEXT PRIMARY KEY,
      organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      slot_duration INTEGER NOT NULL DEFAULT 30,
      description TEXT NOT NULL DEFAULT '',
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );
  `);

  let rows = db
    .prepare(
      "SELECT id, name, slot_duration, description, active FROM ghl_local_calendars WHERE organization_id = ? ORDER BY created_at ASC"
    )
    .all(orgId) as Array<{
    id: string;
    name: string;
    slot_duration: number;
    description: string;
    active: number;
  }>;

  if (rows.length === 0) {
    const ts = nowFn();
    const defaults = [
      {
        name: "Discovery & Intake Call",
        slotDuration: 30,
        description: "Initial qualification and client intake booking slot",
      },
      {
        name: "Technical Architecture & Scope Review",
        slotDuration: 45,
        description: "Security scoping, deliverable alignment, and pipeline review",
      },
      {
        name: "Executive Strategy Briefing",
        slotDuration: 60,
        description: "Quarterly executive review & retainer renewal briefing",
      },
    ];
    const insertStmt = db.prepare(
      "INSERT INTO ghl_local_calendars (id, organization_id, name, slot_duration, description, active, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)"
    );
    db.transaction(() => {
      for (const item of defaults) {
        insertStmt.run(uidFn(), orgId, item.name, item.slotDuration, item.description, ts);
      }
    })();

    rows = db
      .prepare(
        "SELECT id, name, slot_duration, description, active FROM ghl_local_calendars WHERE organization_id = ? ORDER BY created_at ASC"
      )
      .all(orgId) as typeof rows;
  }

  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    slotDuration: Number(r.slot_duration || 30),
    description: r.description || "",
    active: r.active === 1,
    source: "local" as const,
  }));
}

export function createLocalCalendar(
  db: Database.Database,
  orgId: string,
  payload: { name: string; slotDuration?: number; description?: string },
  uidFn: () => string,
  nowFn: () => string
): LocalGhlCalendar {
  ensureDefaultLocalCalendars(db, orgId, uidFn, nowFn);
  const id = uidFn();
  const slotDuration = Math.max(5, Math.min(240, Number(payload.slotDuration || 30)));
  const name = payload.name.trim().slice(0, 140);
  const description = (payload.description || "").trim().slice(0, 400);
  db.prepare(
    "INSERT INTO ghl_local_calendars (id, organization_id, name, slot_duration, description, active, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)"
  ).run(id, orgId, name, slotDuration, description, nowFn());

  return {
    id,
    name,
    slotDuration,
    description,
    active: true,
    source: "local",
  };
}

export function listLocalGhlContacts(
  db: Database.Database,
  orgId: string,
  query?: string,
  limit = 50
): LocalGhlContact[] {
  const safeLimit = Math.max(1, Math.min(200, limit));
  const cleanQ = (query || "").trim();
  let rows: Array<Record<string, unknown>>;
  if (cleanQ) {
    const like = `%${cleanQ}%`;
    rows = db
      .prepare(
        `SELECT id, first_name, last_name, company, email, phone, tags, status, source, created_at
         FROM bh_contacts
         WHERE tenant_org_id = ?
           AND (
             first_name LIKE ? COLLATE NOCASE
             OR last_name LIKE ? COLLATE NOCASE
             OR COALESCE(company, '') LIKE ? COLLATE NOCASE
             OR COALESCE(email, '') LIKE ? COLLATE NOCASE
             OR COALESCE(phone, '') LIKE ? COLLATE NOCASE
           )
         ORDER BY created_at DESC LIMIT ?`
      )
      .all(orgId, like, like, like, like, like, safeLimit) as Array<Record<string, unknown>>;
  } else {
    rows = db
      .prepare(
        `SELECT id, first_name, last_name, company, email, phone, tags, status, source, created_at
         FROM bh_contacts
         WHERE tenant_org_id = ?
         ORDER BY created_at DESC LIMIT ?`
      )
      .all(orgId, safeLimit) as Array<Record<string, unknown>>;
  }

  return rows.map((r) => {
    const firstName = String(r.first_name || "");
    const lastName = String(r.last_name || "");
    const email = String(r.email || "");
    const contactName = [firstName, lastName].filter(Boolean).join(" ") || email || String(r.id);
    return {
      id: String(r.id),
      contactName,
      firstName,
      lastName,
      email,
      phone: String(r.phone || ""),
      companyName: String(r.company || ""),
      tags: parseJsonArray(r.tags),
      status: String(r.status || "lead"),
      source: String(r.source || "local_ghl"),
      createdAt: String(r.created_at || ""),
    };
  });
}

export function createLocalGhlContact(
  db: Database.Database,
  orgId: string,
  userId: string | null,
  payload: {
    firstName?: string;
    lastName?: string;
    email?: string;
    phone?: string;
    companyName?: string;
    tags?: string[];
  },
  uidFn: () => string,
  nowFn: () => string
): LocalGhlContact {
  const ts = nowFn();
  const id = uidFn();
  const firstName = (payload.firstName || "").trim().slice(0, 100);
  const lastName = (payload.lastName || "").trim().slice(0, 100);
  const email = (payload.email || "").trim().toLowerCase().slice(0, 254);
  const phone = (payload.phone || "").trim().slice(0, 40);
  const companyName = (payload.companyName || "").trim().slice(0, 160);
  const tags = Array.isArray(payload.tags)
    ? payload.tags.map((t) => String(t).trim().slice(0, 60)).filter(Boolean).slice(0, 15)
    : ["ghl-local"];

  db.prepare(
    `INSERT INTO bh_contacts
     (id, tenant_org_id, organization_id, first_name, last_name, company, email, phone, title, source, status, tags, custom_fields, notes, created_at, updated_at)
     VALUES (?, ?, NULL, ?, ?, ?, ?, ?, '', 'local_ghl', 'lead', ?, '{}', '', ?, ?)`
  ).run(id, orgId, firstName, lastName, companyName, email, phone, JSON.stringify(tags), ts, ts);

  db.prepare(
    `INSERT INTO bh_audit_log
     (id, tenant_org_id, organization_id, actor_id, action, resource_type, resource_id, details, created_at)
     VALUES (?, ?, NULL, ?, 'create', 'contact', ?, ?, ?)`
  ).run(uidFn(), orgId, userId, id, JSON.stringify({ source: "ghl_local_prototype" }), ts);

  const contactName = [firstName, lastName].filter(Boolean).join(" ") || email || id;
  return {
    id,
    contactName,
    firstName,
    lastName,
    email,
    phone,
    companyName,
    tags,
    status: "lead",
    source: "local_ghl",
    createdAt: ts,
  };
}

export function listLocalGhlOpportunities(
  db: Database.Database,
  orgId: string,
  opts: { query?: string; pipelineId?: string; limit?: number } = {}
): LocalGhlOpportunity[] {
  const safeLimit = Math.max(1, Math.min(200, opts.limit || 50));
  const whereClauses = ["d.tenant_org_id = ?"];
  const params: unknown[] = [orgId];

  if (opts.pipelineId?.trim()) {
    whereClauses.push("d.pipeline_id = ?");
    params.push(opts.pipelineId.trim());
  }
  if (opts.query?.trim()) {
    const like = `%${opts.query.trim()}%`;
    whereClauses.push(
      "(d.name LIKE ? COLLATE NOCASE OR COALESCE(c.first_name, '') LIKE ? COLLATE NOCASE OR COALESCE(c.last_name, '') LIKE ? COLLATE NOCASE OR COALESCE(c.email, '') LIKE ? COLLATE NOCASE)"
    );
    params.push(like, like, like, like);
  }
  params.push(safeLimit);

  const rows = db
    .prepare(
      `SELECT d.id, d.name, d.value, d.status, d.pipeline_id, d.stage_id, d.contact_id,
              s.name AS stage_name,
              c.first_name AS contact_first, c.last_name AS contact_last, c.email AS contact_email
       FROM bh_deals d
       LEFT JOIN bh_pipeline_stages s ON s.id = d.stage_id
       LEFT JOIN bh_contacts c ON c.id = d.contact_id
       WHERE ${whereClauses.join(" AND ")}
       ORDER BY d.created_at DESC LIMIT ?`
    )
    .all(...params) as Array<Record<string, unknown>>;

  return rows.map((r) => {
    const contactId = String(r.contact_id || "");
    const cName =
      [String(r.contact_first || ""), String(r.contact_last || "")].filter(Boolean).join(" ") ||
      String(r.contact_email || "");
    return {
      id: String(r.id),
      name: String(r.name || ""),
      status: String(r.status || "open"),
      monetaryValue: Number(r.value || 0),
      pipelineId: String(r.pipeline_id || ""),
      pipelineStageId: String(r.stage_id || ""),
      stageName: r.stage_name ? String(r.stage_name) : undefined,
      contactId,
      ...(contactId || cName
        ? {
            contact: {
              id: contactId,
              name: cName || contactId,
              email: String(r.contact_email || ""),
            },
          }
        : {}),
    };
  });
}

export function createLocalGhlOpportunity(
  db: Database.Database,
  orgId: string,
  userId: string | null,
  payload: {
    pipelineId?: string;
    pipelineStageId?: string;
    contactId?: string;
    name: string;
    monetaryValue?: number;
    status?: "open" | "won" | "lost" | "abandoned";
  },
  uidFn: () => string,
  nowFn: () => string
): LocalGhlOpportunity {
  const ts = nowFn();
  const pipelines = ensureDefaultLocalGhlPipeline(db, orgId, uidFn, nowFn);
  const targetPipe =
    pipelines.find((p) => p.id === (payload.pipelineId || "").trim()) || pipelines[0];
  const targetStage =
    targetPipe.stages.find((s) => s.id === (payload.pipelineStageId || "").trim()) ||
    targetPipe.stages[0];

  let resolvedContactId: string | null = null;
  let contactObj: { id: string; name: string; email: string } | undefined;
  const rawContact = (payload.contactId || "").trim();
  if (rawContact) {
    const byId = db
      .prepare(
        "SELECT id, first_name, last_name, email FROM bh_contacts WHERE id = ? AND tenant_org_id = ?"
      )
      .get(rawContact, orgId) as
      | { id: string; first_name: string; last_name: string; email: string | null }
      | undefined;
    if (byId) {
      resolvedContactId = byId.id;
      contactObj = {
        id: byId.id,
        name: [byId.first_name, byId.last_name].filter(Boolean).join(" ") || byId.email || byId.id,
        email: byId.email || "",
      };
    } else {
      const q = rawContact.toLowerCase();
      const allContacts = db
        .prepare(
          "SELECT id, first_name, last_name, email FROM bh_contacts WHERE tenant_org_id = ? ORDER BY created_at DESC LIMIT 100"
        )
        .all(orgId) as Array<{ id: string; first_name: string; last_name: string; email: string | null }>;
      const matched = allContacts.find((c) =>
        `${c.first_name} ${c.last_name} ${c.email || ""}`.toLowerCase().includes(q)
      );
      if (matched) {
        resolvedContactId = matched.id;
        contactObj = {
          id: matched.id,
          name: [matched.first_name, matched.last_name].filter(Boolean).join(" ") || matched.email || matched.id,
          email: matched.email || "",
        };
      }
    }
  }

  const dealId = uidFn();
  const safeValue = Math.max(0, Number(payload.monetaryValue || 0) || 0);
  const safeStatus = payload.status === "won" || payload.status === "lost" ? payload.status : "open";
  const dealName = payload.name.trim().slice(0, 180);

  db.prepare(
    `INSERT INTO bh_deals
     (id, tenant_org_id, organization_id, contact_id, pipeline_id, stage_id, name, description, value, currency, status, expected_close_date, custom_fields, created_at, updated_at)
     VALUES (?, ?, NULL, ?, ?, ?, ?, '', ?, 'USD', ?, NULL, '{}', ?, ?)`
  ).run(
    dealId,
    orgId,
    resolvedContactId,
    targetPipe.id,
    targetStage?.id || null,
    dealName,
    safeValue,
    safeStatus,
    ts,
    ts
  );

  db.prepare(
    `INSERT INTO bh_audit_log
     (id, tenant_org_id, organization_id, actor_id, action, resource_type, resource_id, details, created_at)
     VALUES (?, ?, NULL, ?, 'create', 'deal', ?, ?, ?)`
  ).run(uidFn(), orgId, userId, dealId, JSON.stringify({ source: "ghl_local_prototype" }), ts);

  return {
    id: dealId,
    name: dealName,
    status: safeStatus,
    monetaryValue: safeValue,
    pipelineId: targetPipe.id,
    pipelineStageId: targetStage?.id || "",
    stageName: targetStage?.name,
    contactId: resolvedContactId || "",
    ...(contactObj ? { contact: contactObj } : {}),
  };
}

export function listLocalGhlInvoices(db: Database.Database, orgId: string, limit = 50) {
  const safeLimit = Math.max(1, Math.min(200, limit));
  const bhRows = db
    .prepare(
      `SELECT i.id, i.invoice_number, i.status, i.total, i.amount_paid, i.due_date, i.created_at,
              c.first_name, c.last_name, c.company, c.email
       FROM bh_invoices i
       LEFT JOIN bh_contacts c ON c.id = i.contact_id
       WHERE i.tenant_org_id = ?
       ORDER BY i.created_at DESC LIMIT ?`
    )
    .all(orgId, safeLimit) as Array<Record<string, unknown>>;

  const bizRows = db
    .prepare(
      `SELECT id, client_name, title, amount, status, due_date, created_at
       FROM business_invoices
       WHERE organization_id = ?
       ORDER BY created_at DESC LIMIT ?`
    )
    .all(orgId, safeLimit) as Array<Record<string, unknown>>;

  const mappedBh = bhRows.map((r) => {
    const client =
      String(r.company || "") ||
      [String(r.first_name || ""), String(r.last_name || "")].filter(Boolean).join(" ") ||
      String(r.email || "");
    const total = Number(r.total || 0);
    const paid = Number(r.amount_paid || 0);
    return {
      _id: String(r.id),
      id: String(r.id),
      name: client ? `${String(r.invoice_number || "INV")} · ${client}` : String(r.invoice_number || r.id),
      invoiceNumber: String(r.invoice_number || ""),
      status: String(r.status || "draft"),
      total,
      amountDue: Math.max(0, Number((total - paid).toFixed(2))),
      dueDate: String(r.due_date || ""),
      createdAt: String(r.created_at || ""),
      source: "native_crm",
    };
  });

  const mappedBiz = bizRows.map((r) => {
    const amount = Number(r.amount || 0);
    const status = String(r.status || "draft");
    return {
      _id: String(r.id),
      id: String(r.id),
      name: `${String(r.client_name || "Client")} — ${String(r.title || "Invoice")}`,
      invoiceNumber: `INV-${String(r.id).slice(0, 6).toUpperCase()}`,
      status,
      total: amount,
      amountDue: status === "paid" ? 0 : amount,
      dueDate: String(r.due_date || ""),
      createdAt: String(r.created_at || ""),
      source: "business_ledger",
    };
  });

  return [...mappedBh, ...mappedBiz]
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
    .slice(0, safeLimit);
}

export function listLocalGhlConversations(
  db: Database.Database,
  orgId: string,
  query?: string,
  limit = 50
) {
  const safeLimit = Math.max(1, Math.min(200, limit));
  const cleanQ = (query || "").trim().toLowerCase();

  const bhRows = db
    .prepare(
      `SELECT m.id, m.contact_id, m.channel, m.subject, m.body, m.status, m.created_at,
              c.first_name, c.last_name, c.email, c.phone
       FROM bh_communications m
       LEFT JOIN bh_contacts c ON c.id = m.contact_id
       WHERE m.tenant_org_id = ?
       ORDER BY m.created_at DESC LIMIT ?`
    )
    .all(orgId, safeLimit) as Array<Record<string, unknown>>;

  const commRows = db
    .prepare(
      `SELECT id, channel, provider, recipient, subject, body_preview, status, created_at
       FROM business_comm_logs
       WHERE organization_id = ?
       ORDER BY created_at DESC LIMIT ?`
    )
    .all(orgId, safeLimit) as Array<Record<string, unknown>>;

  const mappedBh = bhRows.map((r) => {
    const contactName =
      [String(r.first_name || ""), String(r.last_name || "")].filter(Boolean).join(" ") ||
      String(r.email || r.phone || r.contact_id || "CRM Contact");
    return {
      id: String(r.id),
      contactId: String(r.contact_id || ""),
      contactName,
      fullName: contactName,
      type: String(r.channel || "Email").toUpperCase(),
      subject: String(r.subject || ""),
      lastMessageBody: String(r.body || "").slice(0, 300),
      status: String(r.status || "logged"),
      createdAt: String(r.created_at || ""),
    };
  });

  const mappedLogs = commRows.map((r) => ({
    id: `log_${String(r.id)}`,
    contactId: String(r.recipient || ""),
    contactName: String(r.recipient || "Recipient"),
    fullName: String(r.recipient || "Recipient"),
    type: `${String(r.provider || "local").toUpperCase()} / ${String(r.channel || "msg").toUpperCase()}`,
    subject: String(r.subject || ""),
    lastMessageBody: String(r.body_preview || "").slice(0, 300),
    status: String(r.status || "sent"),
    createdAt: String(r.created_at || ""),
  }));

  const combined = [...mappedBh, ...mappedLogs].sort((a, b) =>
    String(b.createdAt).localeCompare(String(a.createdAt))
  );

  const filtered = cleanQ
    ? combined.filter(
        (item) =>
          item.contactName.toLowerCase().includes(cleanQ) ||
          item.lastMessageBody.toLowerCase().includes(cleanQ) ||
          item.subject.toLowerCase().includes(cleanQ)
      )
    : combined;

  return filtered.slice(0, safeLimit);
}

export function sendLocalGhlMessage(
  db: Database.Database,
  orgId: string,
  userId: string | null,
  payload: {
    type: "Email" | "SMS";
    contactId: string;
    subject?: string;
    message: string;
  },
  uidFn: () => string,
  nowFn: () => string
) {
  const ts = nowFn();
  const id = uidFn();
  const channel = payload.type === "SMS" ? "sms" : "email";
  const rawRecipient = payload.contactId.trim();

  const matchedContact = db
    .prepare(
      `SELECT id, first_name, last_name, email, phone
       FROM bh_contacts
       WHERE tenant_org_id = ? AND (id = ? OR LOWER(COALESCE(email, '')) = LOWER(?) OR phone = ?)
       LIMIT 1`
    )
    .get(orgId, rawRecipient, rawRecipient, rawRecipient) as
    | { id: string; first_name: string; last_name: string; email: string | null; phone: string | null }
    | undefined;

  const commId = id;
  db.prepare(
    `INSERT INTO bh_communications
     (id, tenant_org_id, organization_id, contact_id, channel, direction, subject, body, status, provider, metadata, created_at)
     VALUES (?, ?, NULL, ?, ?, 'outbound', ?, ?, 'sent_local', 'ghl_local', ?, ?)`
  ).run(
    commId,
    orgId,
    matchedContact?.id || null,
    channel,
    (payload.subject || "").trim().slice(0, 240),
    payload.message.trim().slice(0, 10_000),
    JSON.stringify({ targetInput: rawRecipient, actorId: userId }),
    ts
  );

  db.prepare(
    `INSERT INTO business_comm_logs
     (id, organization_id, channel, provider, recipient, subject, body_preview, status, external_id, error_message, created_at)
     VALUES (?, ?, ?, 'ghl', ?, ?, ?, 'sent', ?, '', ?)`
  ).run(
    uidFn(),
    orgId,
    channel,
    matchedContact?.email || matchedContact?.phone || rawRecipient,
    (payload.subject || "").trim().slice(0, 240),
    payload.message.trim().slice(0, 300),
    `local_ghl_${commId.slice(0, 8)}`,
    ts
  );

  return {
    id: commId,
    messageId: commId,
    conversationId: commId,
    mode: "local",
    status: "sent",
    type: payload.type,
    contactId: matchedContact?.id || rawRecipient,
  };
}

// ============================================================
// LOCAL WEBSITES & FUNNELS BUILDER (KEYLESS, CRM-CONNECTED)
// ============================================================

export interface LocalGhlPageSection {
  title: string;
  body: string;
  metric?: string;
}

export interface LocalGhlPage {
  id: string;
  organizationId: string;
  name: string;
  slug: string;
  pageType: "funnel" | "website";
  status: "draft" | "published";
  headline: string;
  subheadline: string;
  ctaLabel: string;
  ctaUrl: string;
  primaryColor: string;
  accentColor: string;
  captureLeads: boolean;
  customHtml: string;
  sections: LocalGhlPageSection[];
  visits: number;
  submissions: number;
  livePath: string;
  renderedHtml: string;
  createdAt: string;
  updatedAt: string;
}

export type LocalPageTemplateId =
  | "security-audit-funnel"
  | "consulting-landing-page"
  | "product-launch-waitlist";

const TEMPLATE_PRESETS: Record<
  LocalPageTemplateId,
  {
    name: string;
    slugBase: string;
    pageType: "funnel" | "website";
    headline: string;
    subheadline: string;
    ctaLabel: string;
    primaryColor: string;
    accentColor: string;
    sections: LocalGhlPageSection[];
  }
> = {
  "security-audit-funnel": {
    name: "Security Assessment Funnel",
    slugBase: "security-audit-funnel",
    pageType: "funnel",
    headline: "Eliminate high-risk API and cloud exposures before launch",
    subheadline:
      "Get a scoped penetration test, remediated code patches, and an executive compliance report within 7 business days.",
    ctaLabel: "Schedule Scope Review",
    primaryColor: "#00B8D4",
    accentColor: "#0F172A",
    sections: [
      {
        title: "01. Full-Stack Threat & API Review",
        body: "Manual verification and automated attack-surface mapping across auth boundaries, webhooks, and multi-tenant data paths.",
        metric: "100% Scope Verified",
      },
      {
        title: "02. Actionable Code Remediation",
        body: "Concrete patch diffs delivered directly to engineering with zero false-positive filler.",
        metric: "7-Day Turnaround",
      },
      {
        title: "03. Signed Client Attestation",
        body: "Shareable executive sign-off packet ready for enterprise procurement and SOC 2 auditors.",
        metric: "$0 Hidden Retainers",
      },
    ],
  },
  "consulting-landing-page": {
    name: "Executive Advisory Page",
    slugBase: "executive-advisory",
    pageType: "website",
    headline: "We build automated revenue and lead engines for modern service teams",
    subheadline:
      "Replace fragmented spreadsheets and manual follow-ups with unified pipeline tracking, billing, and fast booking.",
    ctaLabel: "Book Discovery Call",
    primaryColor: "#0284C7",
    accentColor: "#1E293B",
    sections: [
      {
        title: "01. Pipeline Architecture",
        body: "Every inbound inquiry routes directly into staged deal pipelines with instant contact enrichment.",
        metric: "+140% Lead Response",
      },
      {
        title: "02. Direct Invoicing & E-Sign",
        body: "Convert approved proposals into signed agreements and paid retainers without extra tools.",
        metric: "Same-Day Close",
      },
      {
        title: "03. Dedicated Team Cadence",
        body: "Weekly milestone tracking and transparent delivery metrics tailored to your clients.",
        metric: "24h Support SLA",
      },
    ],
  },
  "product-launch-waitlist": {
    name: "Product Launch Waitlist",
    slugBase: "product-waitlist",
    pageType: "funnel",
    headline: "Early access for teams ready to ship faster with full control",
    subheadline:
      "Reserve your onboarding slot today and get direct founder onboarding plus locked launch pricing.",
    ctaLabel: "Reserve Early Access",
    primaryColor: "#F59E0B",
    accentColor: "#0A0A0A",
    sections: [
      {
        title: "01. Zero External Lock-In",
        body: "Run workspaces, customer records, and landing funnels locally on your own terms.",
        metric: "Instant Setup",
      },
      {
        title: "02. Direct CRM Lead Sync",
        body: "Every registration feeds automatically into your sales pipeline for immediate follow-up.",
        metric: "Real-Time Sync",
      },
      {
        title: "03. Priority Founder Onboarding",
        body: "White-glove migration assistance for the first 50 registered organizations.",
        metric: "50 Launch Seats",
      },
    ],
  },
};

export function escapeHtml(value: unknown): string {
  const s = typeof value === "string" ? value : String(value ?? "");
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function normalizeHexColor(value: unknown, fallback: string): string {
  const s = typeof value === "string" ? value.trim() : "";
  return /^#[0-9a-fA-F]{6}$/.test(s) ? s : fallback;
}

function normalizeSafeUrl(value: unknown, fallback = "#lead-form"): string {
  const s = typeof value === "string" ? value.trim() : "";
  if (!s) return fallback;
  if (s.startsWith("#") || s.startsWith("/")) return s;
  try {
    const parsed = new URL(s);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
  } catch {
    // Ignore invalid URL
  }
  return fallback;
}

function normalizeSlug(raw: string, fallback = "page"): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
  return cleaned || fallback;
}

export function sanitizeCustomHtml(rawHtml: string): string {
  return String(rawHtml || "")
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, "")
    .replace(/<iframe\b[^<]*(?:(?!<\/iframe>)<[^<]*)*<\/iframe>/gi, "")
    .replace(/<object\b[^<]*(?:(?!<\/object>)<[^<]*)*<\/object>/gi, "")
    .replace(/<embed\b[^>]*>/gi, "")
    .replace(/<meta\b[^>]*http-equiv[^>]*>/gi, "")
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/\b(?:javascript|vbscript):/gi, "#blocked:");
}

function parseSections(raw: unknown): LocalGhlPageSection[] {
  if (Array.isArray(raw)) {
    return raw
      .slice(0, 8)
      .map((item) => {
        const rec = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
        return {
          title: String(rec.title || "").trim().slice(0, 140),
          body: String(rec.body || "").trim().slice(0, 600),
          metric: String(rec.metric || "").trim().slice(0, 60),
        };
      })
      .filter((s) => s.title || s.body);
  }
  if (typeof raw === "string" && raw.trim()) {
    try {
      return parseSections(JSON.parse(raw));
    } catch {
      return [];
    }
  }
  return [];
}

export function renderLocalSiteHtml(page: Omit<LocalGhlPage, "renderedHtml">): string {
  const safeName = escapeHtml(page.name || "Landing Page");
  const safeHeadline = escapeHtml(page.headline || page.name || "Welcome");
  const safeSubheadline = escapeHtml(page.subheadline || "");
  const safeCtaLabel = escapeHtml(page.ctaLabel || "Get Started");
  const safeCtaUrl = escapeHtml(normalizeSafeUrl(page.ctaUrl, page.captureLeads ? "#lead-form" : "#overview"));
  const primary = normalizeHexColor(page.primaryColor, "#00B8D4");
  const accent = normalizeHexColor(page.accentColor, "#0F172A");

  if (page.customHtml.trim()) {
    const cleanBody = sanitizeCustomHtml(page.customHtml);
    const hasHtmlWrapper = /<!doctype|<html\b/i.test(cleanBody);
    if (hasHtmlWrapper) return cleanBody;
    return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${safeName}</title>
  <style>
    *, *::before, *::after { box-sizing: border-box; }
    body { margin: 0; font-family: "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background: #0b0f17; color: #f8fafc; line-height: 1.6; }
    img { max-width: 100%; height: auto; }
  </style>
</head>
<body>
${cleanBody}
</body>
</html>`;
  }

  const sectionsHtml = (page.sections || [])
    .map(
      (sec, idx) => `
      <article class="card ${idx === 0 ? "card-wide" : ""}">
        ${sec.metric ? `<div class="metric">${escapeHtml(sec.metric)}</div>` : ""}
        <h3>${escapeHtml(sec.title)}</h3>
        <p>${escapeHtml(sec.body)}</p>
      </article>`
    )
    .join("\n");

  const leadFormHtml = page.captureLeads
    ? `
    <section id="lead-form" class="lead-section">
      <div class="lead-card">
        <div class="lead-copy">
          <h2>${safeCtaLabel}</h2>
          <p>Share your contact details below and our team will follow up directly in GoHighLevel CRM.</p>
        </div>
        <form method="POST" action="/api/v1/public/sites/${encodeURIComponent(page.id)}/lead" class="lead-form">
          <div class="form-grid">
            <label>First Name *<input type="text" name="firstName" required maxlength="100" placeholder="Alex" /></label>
            <label>Last Name<input type="text" name="lastName" maxlength="100" placeholder="Rivera" /></label>
          </div>
          <div class="form-grid">
            <label>Work Email *<input type="email" name="email" required maxlength="200" placeholder="alex@company.com" /></label>
            <label>Phone Number<input type="tel" name="phone" maxlength="40" placeholder="+1 555 010 2000" /></label>
          </div>
          <label>Company / Organization<input type="text" name="company" maxlength="160" placeholder="Acme Corp" /></label>
          <label>Project Notes<textarea name="notes" rows="3" maxlength="1000" placeholder="Tell us what you want to accomplish..."></textarea></label>
          <button type="submit" class="btn-primary">${safeCtaLabel}</button>
        </form>
      </div>
    </section>`
    : "";

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${safeName}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;600;700&display=swap" rel="stylesheet" />
  <style>
    :root { --primary: ${primary}; --accent: ${accent}; }
    *, *::before, *::after { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      background: #ffffff;
      color: #0f172a;
      line-height: 1.6;
      -webkit-font-smoothing: antialiased;
    }
    .wrap { max-width: 1120px; margin: 0 auto; padding: 0 24px; }
    header {
      border-bottom: 1px solid #e2e8f0;
      background: #ffffff;
    }
    .topbar {
      display: flex; align-items: center; justify-content: space-between; gap: 32px;
      min-height: 68px;
    }
    .wordmark {
      font-weight: 700; font-size: 18px; color: #0f172a; text-decoration: none;
      white-space: nowrap; flex-shrink: 0;
    }
    nav { display: flex; align-items: center; gap: 24px; font-size: 14px; font-weight: 600; color: #475569; }
    nav a { color: inherit; text-decoration: none; white-space: nowrap; }
    nav a:hover { color: #0f172a; }
    .btn-nav {
      padding: 10px 18px; border-radius: 8px; background: var(--accent); color: #ffffff;
      font-size: 13px; font-weight: 600; text-decoration: none; white-space: nowrap; flex-shrink: 0;
    }
    .hero {
      padding: 72px 0 56px;
      background: linear-gradient(180deg, #f8fafc 0%, #ffffff 100%);
      border-bottom: 1px solid #e2e8f0;
    }
    .hero-inner { max-width: 780px; }
    .kicker { font-size: 13px; font-weight: 600; color: #475569; margin-bottom: 12px; }
    h1 {
      margin: 0 0 20px;
      font-size: clamp(2.25rem, 4vw, 3.5rem);
      line-height: 1.1;
      letter-spacing: -0.025em;
      color: #0f172a;
      text-wrap: balance;
    }
    .subhead { font-size: 18px; color: #334155; max-width: 65ch; margin: 0 0 28px; }
    .btn-primary {
      display: inline-block; padding: 14px 28px; border-radius: 8px; border: 0;
      background: var(--primary); color: #0f172a; font-size: 15px; font-weight: 700;
      text-decoration: none; cursor: pointer;
    }
    .section { padding: 64px 0; }
    .bento {
      display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 20px;
    }
    .card {
      border: 1px solid #e2e8f0; border-radius: 12px; padding: 28px; background: #ffffff;
    }
    .card-wide { grid-column: span 2; background: #f8fafc; }
    .metric {
      font-size: 13px; font-weight: 700; color: #0f172a; margin-bottom: 8px;
      font-variant-numeric: tabular-nums;
    }
    .card h3 { margin: 0 0 10px; font-size: 20px; color: #0f172a; }
    .card p { margin: 0; color: #475569; font-size: 15px; }
    .lead-section { padding: 48px 0 72px; border-top: 1px solid #e2e8f0; background: #f8fafc; }
    .lead-card {
      max-width: 1120px; margin: 0 auto; padding: 0 24px;
      display: grid; grid-template-columns: 1fr 1.2fr; gap: 40px; align-items: start;
    }
    .lead-copy h2 { margin: 0 0 12px; font-size: 28px; letter-spacing: -0.02em; }
    .lead-copy p { margin: 0; color: #475569; font-size: 15px; }
    .lead-form {
      background: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 28px;
      display: grid; gap: 14px;
    }
    .form-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
    label { display: grid; gap: 6px; font-size: 13px; font-weight: 600; color: #1e293b; }
    input, textarea {
      width: 100%; padding: 10px 12px; border: 1px solid #cbd5e1; border-radius: 8px;
      font: inherit; font-size: 14px; color: #0f172a; background: #ffffff;
    }
    footer {
      border-top: 1px solid #e2e8f0; padding: 28px 0; font-size: 13px; color: #64748b;
      display: flex; flex-wrap: wrap; justify-content: space-between; gap: 16px;
    }
    @media (max-width: 768px) {
      nav { display: none; }
      .bento, .lead-card, .form-grid { grid-template-columns: 1fr; }
      .card-wide { grid-column: span 1; }
    }
  </style>
</head>
<body>
  <header>
    <div class="wrap topbar">
      <a href="#top" class="wordmark">${safeName}</a>
      <nav>
        <a href="#overview">Overview</a>
        <a href="#capabilities">Capabilities</a>
        ${page.captureLeads ? `<a href="#lead-form">Contact</a>` : ""}
      </nav>
      <a href="${safeCtaUrl}" class="btn-nav">${safeCtaLabel}</a>
    </div>
  </header>

  <main id="top">
    <section id="overview" class="hero">
      <div class="wrap hero-inner">
        <div class="kicker">${page.pageType === "funnel" ? "Conversion Funnel" : "Website"} · Direct GoHighLevel CRM</div>
        <h1>${safeHeadline}</h1>
        ${safeSubheadline ? `<p class="subhead">${safeSubheadline}</p>` : ""}
        <a href="${safeCtaUrl}" class="btn-primary">${safeCtaLabel}</a>
      </div>
    </section>

    ${
      sectionsHtml
        ? `<section id="capabilities" class="section"><div class="wrap"><div class="bento">${sectionsHtml}</div></div></section>`
        : ""
    }

    ${leadFormHtml}
  </main>

  <div class="wrap">
    <footer>
      <span>${safeName}</span>
      <span>Powered by Local GoHighLevel CRM</span>
    </footer>
  </div>
</body>
</html>`;
}

function hydratePageRow(row: Record<string, unknown>): LocalGhlPage {
  const base: Omit<LocalGhlPage, "renderedHtml"> = {
    id: String(row.id),
    organizationId: String(row.organization_id),
    name: String(row.name || "Untitled Page"),
    slug: String(row.slug || row.id),
    pageType: row.page_type === "website" ? "website" : "funnel",
    status: row.status === "published" ? "published" : "draft",
    headline: String(row.headline || ""),
    subheadline: String(row.subheadline || ""),
    ctaLabel: String(row.cta_label || "Get Started"),
    ctaUrl: String(row.cta_url || "#lead-form"),
    primaryColor: normalizeHexColor(row.primary_color, "#00B8D4"),
    accentColor: normalizeHexColor(row.accent_color, "#0F172A"),
    captureLeads: Boolean(row.capture_leads),
    customHtml: String(row.custom_html || ""),
    sections: parseSections(row.sections_json),
    visits: Number(row.visits || 0),
    submissions: Number(row.submissions || 0),
    livePath: `/sites/${encodeURIComponent(String(row.id))}`,
    createdAt: String(row.created_at || ""),
    updatedAt: String(row.updated_at || ""),
  };
  return {
    ...base,
    renderedHtml: renderLocalSiteHtml(base),
  };
}

export function listLocalGhlPages(
  db: Database.Database,
  orgId: string,
  options?: { q?: string; pageType?: string }
): LocalGhlPage[] {
  const rows = db
    .prepare("SELECT * FROM ghl_local_pages WHERE organization_id = ? ORDER BY updated_at DESC LIMIT 100")
    .all(orgId) as Array<Record<string, unknown>>;

  const q = (options?.q || "").trim().toLowerCase();
  const pageType = (options?.pageType || "").trim().toLowerCase();

  return rows
    .map(hydratePageRow)
    .filter((p) => {
      if (pageType && pageType !== "all" && p.pageType !== pageType) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.slug.toLowerCase().includes(q) ||
        p.headline.toLowerCase().includes(q)
      );
    });
}

export function getLocalGhlPage(
  db: Database.Database,
  orgId: string,
  pageId: string
): LocalGhlPage | null {
  const row = db
    .prepare("SELECT * FROM ghl_local_pages WHERE id = ? AND organization_id = ?")
    .get(pageId, orgId) as Record<string, unknown> | undefined;
  return row ? hydratePageRow(row) : null;
}

export function getPublishedLocalSiteBySlugOrId(
  db: Database.Database,
  slugOrId: string
): LocalGhlPage | null {
  const clean = slugOrId.trim();
  if (!clean) return null;
  const row = db
    .prepare(
      `SELECT * FROM ghl_local_pages
       WHERE status = 'published' AND (id = ? OR slug = ?)
       ORDER BY CASE WHEN id = ? THEN 0 ELSE 1 END, updated_at DESC
       LIMIT 1`
    )
    .get(clean, clean, clean) as Record<string, unknown> | undefined;
  return row ? hydratePageRow(row) : null;
}

export function createLocalGhlPage(
  db: Database.Database,
  orgId: string,
  payload: {
    templateId?: LocalPageTemplateId;
    name?: string;
    slug?: string;
    pageType?: "funnel" | "website";
    status?: "draft" | "published";
    headline?: string;
    subheadline?: string;
    ctaLabel?: string;
    ctaUrl?: string;
    primaryColor?: string;
    accentColor?: string;
    captureLeads?: boolean;
    customHtml?: string;
    sections?: LocalGhlPageSection[];
  },
  uidFn: () => string,
  nowFn: () => string
): LocalGhlPage {
  const preset = payload.templateId ? TEMPLATE_PRESETS[payload.templateId] : undefined;
  const id = uidFn();
  const ts = nowFn();
  const name = (payload.name || preset?.name || "New Landing Page").trim().slice(0, 140);
  const rawSlug = normalizeSlug(payload.slug || preset?.slugBase || name, "page");

  const existingSlug = db
    .prepare("SELECT id FROM ghl_local_pages WHERE organization_id = ? AND slug = ?")
    .get(orgId, rawSlug) as { id: string } | undefined;
  const slug = existingSlug ? `${rawSlug.slice(0, 54)}-${id.slice(0, 6)}` : rawSlug;

  const pageType = payload.pageType || preset?.pageType || "funnel";
  const status = payload.status || "published";
  const headline = (payload.headline ?? preset?.headline ?? name).trim().slice(0, 260);
  const subheadline = (payload.subheadline ?? preset?.subheadline ?? "").trim().slice(0, 800);
  const ctaLabel = (payload.ctaLabel ?? preset?.ctaLabel ?? "Get Started").trim().slice(0, 80);
  const ctaUrl = normalizeSafeUrl(payload.ctaUrl, "#lead-form").slice(0, 400);
  const primaryColor = normalizeHexColor(payload.primaryColor || preset?.primaryColor, "#00B8D4");
  const accentColor = normalizeHexColor(payload.accentColor || preset?.accentColor, "#0F172A");
  const captureLeads = payload.captureLeads !== undefined ? (payload.captureLeads ? 1 : 0) : 1;
  const customHtml = sanitizeCustomHtml((payload.customHtml || "").slice(0, 60_000));
  const sections = parseSections(payload.sections ?? preset?.sections ?? []);

  db.prepare(
    `INSERT INTO ghl_local_pages
     (id, organization_id, name, slug, page_type, status, headline, subheadline, cta_label, cta_url, primary_color, accent_color, capture_leads, custom_html, sections_json, visits, submissions, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?)`
  ).run(
    id,
    orgId,
    name,
    slug,
    pageType,
    status,
    headline,
    subheadline,
    ctaLabel,
    ctaUrl,
    primaryColor,
    accentColor,
    captureLeads,
    customHtml,
    JSON.stringify(sections),
    ts,
    ts
  );

  return getLocalGhlPage(db, orgId, id)!;
}

export function updateLocalGhlPage(
  db: Database.Database,
  orgId: string,
  pageId: string,
  updates: {
    name?: string;
    slug?: string;
    pageType?: "funnel" | "website";
    status?: "draft" | "published";
    headline?: string;
    subheadline?: string;
    ctaLabel?: string;
    ctaUrl?: string;
    primaryColor?: string;
    accentColor?: string;
    captureLeads?: boolean;
    customHtml?: string;
    sections?: LocalGhlPageSection[];
  },
  nowFn: () => string
): LocalGhlPage | null {
  const existing = getLocalGhlPage(db, orgId, pageId);
  if (!existing) return null;

  const ts = nowFn();
  const nextName = updates.name !== undefined ? updates.name.trim().slice(0, 140) || existing.name : existing.name;
  let nextSlug =
    updates.slug !== undefined ? normalizeSlug(updates.slug, existing.slug) : existing.slug;
  if (nextSlug !== existing.slug) {
    const clash = db
      .prepare("SELECT id FROM ghl_local_pages WHERE organization_id = ? AND slug = ? AND id != ?")
      .get(orgId, nextSlug, pageId) as { id: string } | undefined;
    if (clash) {
      nextSlug = `${nextSlug.slice(0, 54)}-${pageId.slice(0, 6)}`;
    }
  }

  const nextType = updates.pageType || existing.pageType;
  const nextStatus = updates.status || existing.status;
  const nextHeadline = updates.headline !== undefined ? updates.headline.trim().slice(0, 260) : existing.headline;
  const nextSub = updates.subheadline !== undefined ? updates.subheadline.trim().slice(0, 800) : existing.subheadline;
  const nextCtaLabel = updates.ctaLabel !== undefined ? updates.ctaLabel.trim().slice(0, 80) : existing.ctaLabel;
  const nextCtaUrl =
    updates.ctaUrl !== undefined ? normalizeSafeUrl(updates.ctaUrl, existing.ctaUrl).slice(0, 400) : existing.ctaUrl;
  const nextPrimary =
    updates.primaryColor !== undefined ? normalizeHexColor(updates.primaryColor, existing.primaryColor) : existing.primaryColor;
  const nextAccent =
    updates.accentColor !== undefined ? normalizeHexColor(updates.accentColor, existing.accentColor) : existing.accentColor;
  const nextCapture = updates.captureLeads !== undefined ? (updates.captureLeads ? 1 : 0) : existing.captureLeads ? 1 : 0;
  const nextCustomHtml =
    updates.customHtml !== undefined ? sanitizeCustomHtml(updates.customHtml.slice(0, 60_000)) : existing.customHtml;
  const nextSections =
    updates.sections !== undefined ? parseSections(updates.sections) : existing.sections;

  db.prepare(
    `UPDATE ghl_local_pages
     SET name = ?, slug = ?, page_type = ?, status = ?, headline = ?, subheadline = ?,
         cta_label = ?, cta_url = ?, primary_color = ?, accent_color = ?,
         capture_leads = ?, custom_html = ?, sections_json = ?, updated_at = ?
     WHERE id = ? AND organization_id = ?`
  ).run(
    nextName,
    nextSlug,
    nextType,
    nextStatus,
    nextHeadline,
    nextSub,
    nextCtaLabel,
    nextCtaUrl,
    nextPrimary,
    nextAccent,
    nextCapture,
    nextCustomHtml,
    JSON.stringify(nextSections),
    ts,
    pageId,
    orgId
  );

  return getLocalGhlPage(db, orgId, pageId);
}

export function deleteLocalGhlPage(
  db: Database.Database,
  orgId: string,
  pageId: string
): boolean {
  const res = db
    .prepare("DELETE FROM ghl_local_pages WHERE id = ? AND organization_id = ?")
    .run(pageId, orgId);
  return res.changes > 0;
}

export function recordLocalSiteVisit(db: Database.Database, pageId: string): void {
  db.prepare("UPDATE ghl_local_pages SET visits = visits + 1 WHERE id = ?").run(pageId);
}

export function captureLocalSiteLead(
  db: Database.Database,
  page: LocalGhlPage,
  lead: {
    firstName?: string;
    lastName?: string;
    email?: string;
    phone?: string;
    company?: string;
    notes?: string;
  },
  uidFn: () => string,
  nowFn: () => string
) {
  const contact = createLocalGhlContact(
    db,
    page.organizationId,
    null,
    {
      firstName: lead.firstName,
      lastName: lead.lastName,
      email: lead.email,
      phone: lead.phone,
      companyName: lead.company,
      tags: ["site-lead", page.slug],
    },
    uidFn,
    nowFn
  );

  const opportunity = createLocalGhlOpportunity(
    db,
    page.organizationId,
    null,
    {
      name: `${page.name} — ${contact.contactName || contact.email || "Website Lead"}`.slice(0, 180),
      contactId: contact.id,
      monetaryValue: 2500,
    },
    uidFn,
    nowFn
  );

  db.prepare(
    "UPDATE ghl_local_pages SET submissions = submissions + 1, updated_at = ? WHERE id = ?"
  ).run(nowFn(), page.id);

  return { contact, opportunity };
}

