export interface GhlChecklistItem {
  key: string;
  group:
    | 'CRM and sales'
    | 'Communication'
    | 'Marketing and web'
    | 'Scheduling and services'
    | 'Commerce and finance'
    | 'Platform administration';
  label: string;
  apiPath: string;
  liveSupported: boolean;
}

export const GHL_CORE_CHECKLIST: GhlChecklistItem[] = [
  // CRM and sales (10)
  { key: 'contacts', group: 'CRM and sales', label: 'Contacts', apiPath: '/contacts/', liveSupported: true },
  { key: 'companies', group: 'CRM and sales', label: 'Companies', apiPath: '/companies/', liveSupported: false },
  { key: 'businesses', group: 'CRM and sales', label: 'Businesses', apiPath: '/businesses/', liveSupported: false },
  { key: 'custom_fields', group: 'CRM and sales', label: 'Custom Fields', apiPath: '/locations/:locationId/customFields', liveSupported: false },
  { key: 'custom_objects', group: 'CRM and sales', label: 'Custom Objects', apiPath: '/objects/', liveSupported: false },
  { key: 'associations', group: 'CRM and sales', label: 'Associations', apiPath: '/associations/', liveSupported: false },
  { key: 'opportunities', group: 'CRM and sales', label: 'Opportunities', apiPath: '/opportunities/search', liveSupported: true },
  { key: 'users', group: 'CRM and sales', label: 'Users', apiPath: '/users/', liveSupported: false },
  { key: 'tasks', group: 'CRM and sales', label: 'Tasks', apiPath: '/contacts/:contactId/tasks', liveSupported: false },
  { key: 'notes', group: 'CRM and sales', label: 'Notes', apiPath: '/contacts/:contactId/notes', liveSupported: false },
  // Communication (6)
  { key: 'conversations', group: 'Communication', label: 'Conversations', apiPath: '/conversations/search', liveSupported: true },
  { key: 'emails', group: 'Communication', label: 'Emails', apiPath: '/conversations/messages', liveSupported: true },
  { key: 'campaigns', group: 'Communication', label: 'Campaigns', apiPath: '/campaigns/', liveSupported: false },
  { key: 'lc_email', group: 'Communication', label: 'LC Email', apiPath: '/emails/builder', liveSupported: false },
  { key: 'messaging_webhooks', group: 'Communication', label: 'Messaging webhooks', apiPath: '/api/v1/ghl/webhook/:orgId', liveSupported: true },
  { key: 'trigger_links', group: 'Communication', label: 'Trigger Links', apiPath: '/links/', liveSupported: false },
  // Marketing and web (6)
  { key: 'forms', group: 'Marketing and web', label: 'Forms', apiPath: '/forms/', liveSupported: false },
  { key: 'surveys', group: 'Marketing and web', label: 'Surveys', apiPath: '/surveys/', liveSupported: false },
  { key: 'funnels', group: 'Marketing and web', label: 'Funnels', apiPath: '/funnels/funnel/list', liveSupported: false },
  { key: 'websites_blogs', group: 'Marketing and web', label: 'Websites and Blogs', apiPath: '/blogs/site/all', liveSupported: false },
  { key: 'media_library', group: 'Marketing and web', label: 'Media Library', apiPath: '/medias/files', liveSupported: false },
  { key: 'social_media_posting', group: 'Marketing and web', label: 'Social Media Posting', apiPath: '/social-media-posting/', liveSupported: false },
  // Scheduling and services (4)
  { key: 'calendars', group: 'Scheduling and services', label: 'Calendars', apiPath: '/calendars/', liveSupported: true },
  { key: 'appointments', group: 'Scheduling and services', label: 'Appointments', apiPath: '/calendars/events', liveSupported: false },
  { key: 'events', group: 'Scheduling and services', label: 'Events', apiPath: '/calendars/events/appointments', liveSupported: false },
  { key: 'courses', group: 'Scheduling and services', label: 'Courses', apiPath: '/courses/courses-exporter/public/import', liveSupported: false },
  // Commerce and finance (5)
  { key: 'payments', group: 'Commerce and finance', label: 'Payments', apiPath: '/payments/orders', liveSupported: false },
  { key: 'invoices', group: 'Commerce and finance', label: 'Invoices', apiPath: '/invoices/', liveSupported: true },
  { key: 'products', group: 'Commerce and finance', label: 'Products', apiPath: '/products/', liveSupported: false },
  { key: 'orders_store', group: 'Commerce and finance', label: 'Orders and Store', apiPath: '/payments/transactions', liveSupported: false },
  { key: 'subscriptions_saas', group: 'Commerce and finance', label: 'Subscriptions / SaaS', apiPath: '/payments/subscriptions', liveSupported: false },
  // Platform administration (5)
  { key: 'sub_accounts_locations', group: 'Platform administration', label: 'Sub-accounts / Locations', apiPath: '/locations/:locationId', liveSupported: true },
  { key: 'workflows', group: 'Platform administration', label: 'Workflows', apiPath: '/workflows/', liveSupported: false },
  { key: 'snapshots', group: 'Platform administration', label: 'Snapshots', apiPath: '/snapshots/', liveSupported: false },
  { key: 'marketplace', group: 'Platform administration', label: 'Marketplace', apiPath: '/marketplace/', liveSupported: false },
  { key: 'custom_menus', group: 'Platform administration', label: 'Custom Menus', apiPath: '/custom-menus/', liveSupported: false },
];

export interface BusinessCapabilityItem {
  id: string;
  pillar:
    | 'A. Sales, marketing, and customer acquisition'
    | 'B. Contracts, sales completion, and payments'
    | 'C. Cybersecurity service delivery'
    | 'D. Operations and project management'
    | 'E. Company administration and protection';
  name: string;
  purpose: string;
  source: 'GoHighLevel' | 'ARTEX Native' | 'Hybrid (GHL + ARTEX)' | 'Local / External';
  artexTarget?: 'work' | 'chat' | 'agents' | 'tasks' | 'memory' | 'workflows' | 'pricing' | 'admin' | 'business';
}

export const BUSINESS_ENVIRONMENT_CAPABILITIES: BusinessCapabilityItem[] = [
  // A. Sales, marketing, and customer acquisition
  { id: 'ghl-crm', pillar: 'A. Sales, marketing, and customer acquisition', name: 'GHL CRM', purpose: 'Contacts, companies, lead records, customer history', source: 'GoHighLevel', artexTarget: 'business' },
  { id: 'ghl-opportunities', pillar: 'A. Sales, marketing, and customer acquisition', name: 'GHL Opportunities', purpose: 'Sales pipeline and deal stages', source: 'GoHighLevel', artexTarget: 'business' },
  { id: 'ghl-forms', pillar: 'A. Sales, marketing, and customer acquisition', name: 'GHL Forms and Surveys', purpose: 'Lead capture and assessment requests', source: 'GoHighLevel', artexTarget: 'business' },
  { id: 'ghl-funnels', pillar: 'A. Sales, marketing, and customer acquisition', name: 'GHL Funnels and Websites', purpose: 'Landing pages and service pages', source: 'GoHighLevel', artexTarget: 'business' },
  { id: 'ghl-workflows', pillar: 'A. Sales, marketing, and customer acquisition', name: 'GHL Workflows', purpose: 'Automated follow-ups and internal notifications', source: 'Hybrid (GHL + ARTEX)', artexTarget: 'workflows' },
  { id: 'ghl-email', pillar: 'A. Sales, marketing, and customer acquisition', name: 'GHL Email', purpose: 'Prospecting and customer email', source: 'GoHighLevel', artexTarget: 'business' },
  { id: 'ghl-sms', pillar: 'A. Sales, marketing, and customer acquisition', name: 'GHL SMS and Calling', purpose: 'Customer communication, with consent and compliance', source: 'GoHighLevel', artexTarget: 'business' },
  { id: 'ghl-social', pillar: 'A. Sales, marketing, and customer acquisition', name: 'GHL Social Planner', purpose: 'Social content and campaign scheduling', source: 'GoHighLevel', artexTarget: 'business' },
  { id: 'ghl-ads', pillar: 'A. Sales, marketing, and customer acquisition', name: 'GHL Ad Manager', purpose: 'Campaign tracking and lead attribution', source: 'GoHighLevel', artexTarget: 'business' },
  { id: 'ghl-reputation', pillar: 'A. Sales, marketing, and customer acquisition', name: 'GHL Reputation Management', purpose: 'Reviews and customer feedback', source: 'GoHighLevel', artexTarget: 'business' },
  { id: 'ghl-conv-ai', pillar: 'A. Sales, marketing, and customer acquisition', name: 'GHL Conversation AI', purpose: 'Initial lead responses', source: 'Hybrid (GHL + ARTEX)', artexTarget: 'business' },
  { id: 'ghl-voice-ai', pillar: 'A. Sales, marketing, and customer acquisition', name: 'GHL Voice AI', purpose: 'Call handling and lead qualification', source: 'Hybrid (GHL + ARTEX)', artexTarget: 'business' },
  { id: 'lead-enrichment', pillar: 'A. Sales, marketing, and customer acquisition', name: 'Lead enrichment', purpose: 'Business and contact research from lawful sources', source: 'Local / External' },
  { id: 'email-verification', pillar: 'A. Sales, marketing, and customer acquisition', name: 'Email verification', purpose: 'Validate prospect addresses before outreach', source: 'Local / External' },
  { id: 'analytics-attribution', pillar: 'A. Sales, marketing, and customer acquisition', name: 'Analytics and attribution', purpose: 'Track where qualified leads originate', source: 'Hybrid (GHL + ARTEX)', artexTarget: 'admin' },

  // B. Contracts, sales completion, and payments
  { id: 'e-signature', pillar: 'B. Contracts, sales completion, and payments', name: 'E-signature', purpose: 'SHA-256 sealed proposals, agreements, and statements of work', source: 'ARTEX Native', artexTarget: 'business' },
  { id: 'proposal-generation', pillar: 'B. Contracts, sales completion, and payments', name: 'Proposal generation', purpose: 'Company-specific proposals and service quotes', source: 'Hybrid (GHL + ARTEX)', artexTarget: 'business' },
  { id: 'contract-management', pillar: 'B. Contracts, sales completion, and payments', name: 'Contract management', purpose: 'Versions, renewal dates, and signed documents', source: 'ARTEX Native', artexTarget: 'business' },
  { id: 'stripe-payments', pillar: 'B. Contracts, sales completion, and payments', name: 'Stripe / Payment Processor', purpose: 'Deposits, invoices, Checkout links, and payment collection', source: 'Hybrid (GHL + ARTEX)', artexTarget: 'business' },
  { id: 'accounting-integration', pillar: 'B. Contracts, sales completion, and payments', name: 'Accounting integration', purpose: 'Revenue, expenses, taxes, and reconciliation', source: 'Hybrid (GHL + ARTEX)', artexTarget: 'business' },
  { id: 'subscription-billing', pillar: 'B. Contracts, sales completion, and payments', name: 'Subscription billing', purpose: 'Recurring retainers, MRR tracking, and Stripe billing', source: 'ARTEX Native', artexTarget: 'business' },
  { id: 'accounts-receivable', pillar: 'B. Contracts, sales completion, and payments', name: 'Accounts receivable', purpose: 'Outstanding invoices and payment reminders', source: 'Hybrid (GHL + ARTEX)', artexTarget: 'business' },
  { id: 'expense-management', pillar: 'B. Contracts, sales completion, and payments', name: 'Expense management', purpose: 'Business expenses and receipts', source: 'Local / External' },
  { id: 'financial-reporting', pillar: 'B. Contracts, sales completion, and payments', name: 'Financial reporting', purpose: 'Profitability by client and engagement', source: 'Hybrid (GHL + ARTEX)', artexTarget: 'business' },

  // C. Cybersecurity service delivery
  { id: 'scopesentry-delivery', pillar: 'C. Cybersecurity service delivery', name: 'ScopeSentry', purpose: 'Authorization and scope control', source: 'ARTEX Native', artexTarget: 'work' },
  { id: 'bbot-delivery', pillar: 'C. Cybersecurity service delivery', name: 'BBOT', purpose: 'Authorized asset discovery', source: 'ARTEX Native', artexTarget: 'work' },
  { id: 'api-recon-delivery', pillar: 'C. Cybersecurity service delivery', name: 'API Recon', purpose: 'API inventory', source: 'ARTEX Native', artexTarget: 'work' },
  { id: 'api-security-delivery', pillar: 'C. Cybersecurity service delivery', name: 'API Security', purpose: 'API security assessments', source: 'ARTEX Native', artexTarget: 'work' },
  { id: 'codeaudit-delivery', pillar: 'C. Cybersecurity service delivery', name: 'CodeAudit', purpose: 'Source-code security review', source: 'ARTEX Native', artexTarget: 'work' },
  { id: 'ghidra-delivery', pillar: 'C. Cybersecurity service delivery', name: 'Ghidra', purpose: 'Authorized binary analysis', source: 'ARTEX Native', artexTarget: 'work' },
  { id: 'third-party-delivery', pillar: 'C. Cybersecurity service delivery', name: 'Third-Party Review', purpose: 'Dependency and supply-chain review', source: 'ARTEX Native', artexTarget: 'work' },
  { id: 'playwright-delivery', pillar: 'C. Cybersecurity service delivery', name: 'Playwright', purpose: 'Authorized browser testing', source: 'ARTEX Native', artexTarget: 'work' },
  { id: 'patch-diff-delivery', pillar: 'C. Cybersecurity service delivery', name: 'Patch Diff', purpose: 'Remediation and code-change review', source: 'ARTEX Native', artexTarget: 'work' },
  { id: 'rea-delivery', pillar: 'C. Cybersecurity service delivery', name: 'REA', purpose: 'Existing security operations integration', source: 'ARTEX Native', artexTarget: 'work' },
  { id: 'vuln-intelligence', pillar: 'C. Cybersecurity service delivery', name: 'Vulnerability intelligence', purpose: 'CVE and security advisory data', source: 'ARTEX Native', artexTarget: 'work' },
  { id: 'risk-scoring', pillar: 'C. Cybersecurity service delivery', name: 'Risk scoring', purpose: 'Severity, business impact, and prioritization', source: 'ARTEX Native', artexTarget: 'business' },
  { id: 'findings-management', pillar: 'C. Cybersecurity service delivery', name: 'Findings management', purpose: 'Track each verified and unverified issue', source: 'ARTEX Native', artexTarget: 'business' },
  { id: 'evidence-management', pillar: 'C. Cybersecurity service delivery', name: 'Evidence management', purpose: 'Store protected assessment evidence', source: 'ARTEX Native', artexTarget: 'business' },
  { id: 'remediation-management', pillar: 'C. Cybersecurity service delivery', name: 'Remediation management', purpose: 'Assign, track, and verify fixes', source: 'ARTEX Native', artexTarget: 'business' },
  { id: 'retesting-cycle', pillar: 'C. Cybersecurity service delivery', name: 'Retesting', purpose: 'Confirm whether fixes work', source: 'ARTEX Native', artexTarget: 'business' },
  { id: 'report-generation', pillar: 'C. Cybersecurity service delivery', name: 'Report generation', purpose: 'Executive and technical reports', source: 'ARTEX Native', artexTarget: 'business' },
  { id: 'client-portal', pillar: 'C. Cybersecurity service delivery', name: 'Client security portal', purpose: 'Give each client access to approved deliverables', source: 'ARTEX Native', artexTarget: 'business' },

  // D. Operations and project management
  { id: 'project-management', pillar: 'D. Operations and project management', name: 'Project management', purpose: 'Engagement tasks, milestones, and deadlines', source: 'ARTEX Native', artexTarget: 'tasks' },
  { id: 'team-task-assignment', pillar: 'D. Operations and project management', name: 'Team task assignment', purpose: 'Assign assessments and remediation work', source: 'ARTEX Native', artexTarget: 'tasks' },
  { id: 'team-calendar', pillar: 'D. Operations and project management', name: 'Team calendar', purpose: 'Meetings, project schedules, and deadlines', source: 'GoHighLevel', artexTarget: 'business' },
  { id: 'time-tracking', pillar: 'D. Operations and project management', name: 'Time tracking', purpose: 'Record billable and nonbillable hours', source: 'Local / External' },
  { id: 'internal-comms', pillar: 'D. Operations and project management', name: 'Internal communications', purpose: 'Staff and contractor collaboration', source: 'Local / External' },
  { id: 'file-management', pillar: 'D. Operations and project management', name: 'File management', purpose: 'Proposals, contracts, reports, and work documents', source: 'ARTEX Native', artexTarget: 'work' },
  { id: 'doc-version-control', pillar: 'D. Operations and project management', name: 'Document version control', purpose: 'Preserve revisions and approvals', source: 'ARTEX Native', artexTarget: 'admin' },
  { id: 'support-ticketing', pillar: 'D. Operations and project management', name: 'Customer support / ticketing', purpose: 'Client requests and issue tracking', source: 'Hybrid (GHL + ARTEX)', artexTarget: 'tasks' },
  { id: 'knowledge-base', pillar: 'D. Operations and project management', name: 'Knowledge base', purpose: 'Procedures, playbooks, and internal documentation', source: 'ARTEX Native', artexTarget: 'memory' },
  { id: 'notifications', pillar: 'D. Operations and project management', name: 'Notifications', purpose: 'Alerts for assignments, deadlines, and approvals', source: 'Hybrid (GHL + ARTEX)', artexTarget: 'business' },

  // E. Company administration and protection
  { id: 'iam-rbac', pillar: 'E. Company administration and protection', name: 'Identity and access management', purpose: 'Staff roles and permissions', source: 'ARTEX Native', artexTarget: 'admin' },
  { id: 'mfa-auth', pillar: 'E. Company administration and protection', name: 'Multi-factor authentication', purpose: 'Protect administrative accounts (Google Verified Auth)', source: 'ARTEX Native', artexTarget: 'admin' },
  { id: 'backup-recovery', pillar: 'E. Company administration and protection', name: 'Backup and disaster recovery', purpose: 'Firestore Cloud Sync + JSON workspace restore', source: 'ARTEX Native', artexTarget: 'admin' },
  { id: 'audit-logging', pillar: 'E. Company administration and protection', name: 'Audit logging', purpose: 'Track access, actions, and changes', source: 'ARTEX Native', artexTarget: 'admin' },
  { id: 'secrets-management', pillar: 'E. Company administration and protection', name: 'Secrets management', purpose: 'Protect API keys and credentials', source: 'ARTEX Native', artexTarget: 'admin' },
  { id: 'local-ollama-orgo', pillar: 'E. Company administration and protection', name: 'Local Ollama Bridge (127.0.0.1:11435)', purpose: 'Offline local Llama inference without silent cloud fallback', source: 'Local / External', artexTarget: 'business' },
  { id: 'security-monitoring', pillar: 'E. Company administration and protection', name: 'Security monitoring', purpose: 'Detect suspicious activity and rate-limit abuse', source: 'ARTEX Native', artexTarget: 'admin' },
  { id: 'privacy-retention', pillar: 'E. Company administration and protection', name: 'Privacy and retention controls', purpose: 'Manage client information responsibly', source: 'ARTEX Native', artexTarget: 'admin' },
  { id: 'business-continuity', pillar: 'E. Company administration and protection', name: 'Business continuity', purpose: 'Document recovery procedures', source: 'ARTEX Native', artexTarget: 'memory' },
  { id: 'legal-compliance', pillar: 'E. Company administration and protection', name: 'Legal and compliance records', purpose: 'Maintain required agreements and policies', source: 'ARTEX Native', artexTarget: 'memory' },
];
