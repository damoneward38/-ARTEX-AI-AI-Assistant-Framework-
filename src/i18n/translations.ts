export type Locale = 'en' | 'he';

export type WorkspaceTab =
  | 'work'
  | 'chat'
  | 'agents'
  | 'tasks'
  | 'council'
  | 'memory'
  | 'workflows'
  | 'pricing'
  | 'admin'
  | 'spectacle';

export type PlanId =
  | 'free'
  | 'core-essential'
  | 'core-integrations'
  | 'core-enterprise'
  | 'api-only'
  | 'white-label';

export type MaterialFinish = 'teal-glass' | 'burgundy-metal' | 'lavender-grid';

export interface CubeFaceContent {
  id: 'front' | 'back' | 'right' | 'left' | 'top' | 'bottom';
  label: string;
  title: string;
  description: string;
  metric: string;
  targetX: number;
  targetY: number;
}

export interface TranslationBundle {
  dir: 'ltr' | 'rtl';
  brand: string;
  brandSubtitle: string;
  langToggleLabel: string;
  langEnglish: string;
  langHebrew: string;
  statusNotConnected: string;
  statusAuthenticated: string;
  signOut: string;
  nav: Record<WorkspaceTab, string>;
  auth: {
    eyebrow: string;
    heroTitle: string;
    heroLead: string;
    createOrgTitle: string;
    orgPlaceholder: string;
    emailPlaceholder: string;
    passwordPlaceholder: string;
    createAccountBtn: string;
    creatingBtn: string;
    signInTitle: string;
    signInEmailPlaceholder: string;
    signInPasswordPlaceholder: string;
    signInBtn: string;
    signingInBtn: string;
    switchToLogin: string;
    switchToRegister: string;
  };
  spectacle: {
    dragHint: string;
    anglesAria: string;
    selectedFacePrefix: string;
    pauseSpin: string;
    resumeSpin: string;
    explodeView: string;
    assembleView: string;
    resetViewAria: string;
    materialLabel: string;
    focusFaceLabel: string;
    materials: Record<MaterialFinish, { label: string; desc: string }>;
    faces: CubeFaceContent[];
  };
  chat: {
    title: string;
    subtitle: string;
    newChat: string;
    conversationsTitle: string;
    emptyConversations: string;
    providerLabel: string;
    modelLabel: string;
    modelPlaceholder: string;
    promptPlaceholder: string;
    sendBtn: string;
    sendingBtn: string;
    emptyMessages: string;
    youLabel: string;
    assistantLabel: string;
  };
  work: {
    title: string;
    subtitle: string;
    singlePaneBtn: string;
    splitPaneBtn: string;
    paneLabelPrimary: string;
    paneLabelSecondary: string;
    newThreadBtn: string;
    pipelineLabel: string;
    agentLabel: string;
    defaultAgentOption: string;
    pluginsToggleLabel: string;
    autoRoutingLabel: string;
    clearPluginsBtn: string;
    uploadDocBtn: string;
    uploadingBtn: string;
    dropHint: string;
    promptPlaceholder: string;
    sendBtn: string;
    runningBtn: string;
    stopBtn: string;
    openCanvasTitle: string;
    openCanvasSubtitle: string;
    connectedPluginsHeading: string;
    attachedDocsHeading: string;
    liveStagesHeading: string;
    stagePending: string;
    stageRunning: string;
    stageCompleted: string;
    stageFailed: string;
    youLabel: string;
    assistantLabel: string;
    focusPaneHint: string;
  };
  voice: {
    micStart: string;
    micStop: string;
    transcribing: string;
    speakerOn: string;
    speakerOff: string;
    listenBtn: string;
    stopAudioBtn: string;
    generatingAudio: string;
    voiceLabel: string;
    startVoice: string;
    pauseVoice: string;
    resumeVoice: string;
    stopVoice: string;
    statusReady: string;
    statusListening: string;
    statusPaused: string;
    statusProcessing: string;
    statusSpeaking: string;
    statusStopped: string;
  };
  agents: {
    title: string;
    subtitle: string;
    nameLabel: string;
    namePlaceholder: string;
    roleLabel: string;
    rolePlaceholder: string;
    providerLabel: string;
    modelLabel: string;
    modelPlaceholder: string;
    pluginsLabel: string;
    createBtn: string;
    creatingBtn: string;
    refreshBtn: string;
    quickSeedBtn: string;
    emptyState: string;
    enabledLabel: string;
    disabledLabel: string;
    toggleEnable: string;
    toggleDisable: string;
  };
  tasks: {
    title: string;
    subtitle: string;
    titleLabel: string;
    titlePlaceholder: string;
    descLabel: string;
    descPlaceholder: string;
    agentLabel: string;
    noAgentsOption: string;
    createAndRunBtn: string;
    createOnlyBtn: string;
    refreshBtn: string;
    runBtn: string;
    runningBtn: string;
    emptyState: string;
    statusLabels: Record<string, string>;
    resultLabel: string;
    errorLabel: string;
  };
  council: {
    title: string;
    subtitle: string;
    promptLabel: string;
    promptPlaceholder: string;
    selectAgentsLabel: string;
    needMoreAgents: string;
    selectedCount: string;
    runBtn: string;
    runningBtn: string;
    synthesisTitle: string;
    individualTitle: string;
    executionBadge: string;
  };
  memory: {
    title: string;
    subtitle: string;
    contentLabel: string;
    contentPlaceholder: string;
    scopeLabel: string;
    scopePrivate: string;
    scopeShared: string;
    saveBtn: string;
    savingBtn: string;
    searchPlaceholder: string;
    searchBtn: string;
    clearSearchBtn: string;
    emptyState: string;
    deleteBtn: string;
  };
  workflows: {
    title: string;
    subtitle: string;
    nameLabel: string;
    namePlaceholder: string;
    stepsLabel: string;
    addStepBtn: string;
    removeStepBtn: string;
    stepTitlePlaceholder: string;
    stepDescPlaceholder: string;
    createBtn: string;
    refreshBtn: string;
    runBtn: string;
    runningBtn: string;
    emptyState: string;
    stepsCount: string;
    lastRunTitle: string;
  };
  admin: {
    title: string;
    subtitle: string;
    refreshBtn: string;
    overviewTitle: string;
    orgLabel: string;
    planLabel: string;
    usersLabel: string;
    agentsLabel: string;
    workflowsLabel: string;
    memoriesLabel: string;
    providersTitle: string;
    configuredLabel: string;
    notConfiguredLabel: string;
    usageTitle: string;
    noUsage: string;
    apiKeysTitle: string;
    keyNamePlaceholder: string;
    createKeyBtn: string;
    revokeKeyBtn: string;
    revokedLabel: string;
    activeLabel: string;
    auditTitle: string;
    noAudit: string;
    billingBtn: string;
    billingNote: string;
  };
  pricing: {
    title: string;
    subtitle: string;
    viewPricingBtn: string;
    currentPlanLabel: string;
    selectPlanBtn: string;
    selectedPlanLabel: string;
    savingPlanBtn: string;
    planUpdatedNotice: string;
    coreHeading: string;
    coreRange: string;
    slaAddonLabel: string;
    slaAddonDesc: string;
    slaPriceRange: string;
    coreTiers: Array<{
      id: PlanId;
      audience: string;
      name: string;
      usersLimit: string;
      monthlyPrice: number;
      priceUnit: string;
      summary: string;
      limits: string[];
    }>;
    specializedHeading: string;
    apiPlan: {
      id: PlanId;
      name: string;
      audience: string;
      priceLabel: string;
      summary: string;
      limits: string[];
      estimatorLabel: string;
      requestsLabel: string;
      rateLabel: string;
      estimatedTotalLabel: string;
    };
    whiteLabelPlan: {
      id: PlanId;
      name: string;
      audience: string;
      priceLabel: string;
      summary: string;
      limits: string[];
    };
    consultingCard: {
      name: string;
      audience: string;
      priceLabel: string;
      summary: string;
      deliverables: string[];
    };
    benchmarksHeading: string;
    benchmarksSubtitle: string;
    benchmarkHeaders: [string, string, string];
    benchmarks: Array<[string, string, string]>;
    unitEconomicsLabel: string;
    unitEconomicsSummary: string;
  };
}

export const TRANSLATIONS: Record<Locale, TranslationBundle> = {
  en: {
    dir: 'ltr',
    brand: 'ARTEX AI',
    brandSubtitle: 'Multi-tenant AI platform & spatial workspace',
    langToggleLabel: 'Language',
    langEnglish: 'English',
    langHebrew: 'עברית',
    statusNotConnected: 'Not connected',
    statusAuthenticated: 'Authenticated',
    signOut: 'Sign out',
    nav: {
      work: 'Live Work',
      chat: 'AI Chat',
      agents: 'Agents',
      tasks: 'Tasks',
      council: 'Council',
      memory: 'Knowledge',
      workflows: 'Workflows',
      pricing: 'Pricing',
      admin: 'Admin',
      spectacle: '3D Core',
    },
    auth: {
      eyebrow: 'ARTEX AI · Enterprise Workspace',
      heroTitle: 'Multi-agent orchestration in one unified control plane',
      heroLead:
        'Run multi-provider conversations, coordinate specialized agents, execute sequential council reviews, search FTS5 knowledge memory, and inspect your interactive 3D core.',
      createOrgTitle: 'Create Organization',
      orgPlaceholder: 'Organization name',
      emailPlaceholder: 'Work email',
      passwordPlaceholder: 'Password (12+ characters)',
      createAccountBtn: 'Create account',
      creatingBtn: 'Creating account...',
      signInTitle: 'Sign In',
      signInEmailPlaceholder: 'Email address',
      signInPasswordPlaceholder: 'Password',
      signInBtn: 'Sign in',
      signingInBtn: 'Signing in...',
      switchToLogin: 'Already have an account? Sign in',
      switchToRegister: 'New organization? Create an account',
    },
    spectacle: {
      dragHint: 'Drag freely to orbit or click a face',
      anglesAria: 'Current axis angles',
      selectedFacePrefix: 'Active module',
      pauseSpin: 'Pause Spin',
      resumeSpin: 'Resume Spin',
      explodeView: 'Explode Layers',
      assembleView: 'Assemble Cube',
      resetViewAria: 'Reset cube orientation',
      materialLabel: 'Material Finish',
      focusFaceLabel: 'Focus Module Face',
      materials: {
        'teal-glass': {
          label: 'Teal Optical Glass',
          desc: 'Translucent cyan panels with burgundy structural rim',
        },
        'burgundy-metal': {
          label: 'Burgundy Anodized',
          desc: 'Deep anodized chassis with luminous teal edge highlight',
        },
        'lavender-grid': {
          label: 'Lavender Wireframe',
          desc: 'Geometric mesh calibration frame for structural inspection',
        },
      },
      faces: [
        {
          id: 'front',
          label: 'Chat',
          title: 'Multi-Provider AI Chat',
          description: 'Route conversations through Gemini, OpenAI, Anthropic, or Ollama with full history persistence.',
          metric: 'Gemini 4 · Multi-LLM',
          targetX: -12,
          targetY: 24,
        },
        {
          id: 'right',
          label: 'Agents',
          title: 'Specialized Agent Registry',
          description: 'Define role-specific AI agents with isolated organization permissions and toggles.',
          metric: 'RBAC · Tenant Scoped',
          targetX: -10,
          targetY: -90,
        },
        {
          id: 'back',
          label: 'Council',
          title: 'Sequential Agent Council',
          description: 'Query multiple independent agents sequentially and synthesize agreements and gaps.',
          metric: '2–14 Agents · Synthesis',
          targetX: -14,
          targetY: -180,
        },
        {
          id: 'left',
          label: 'Memory',
          title: 'SQLite FTS5 Knowledge Base',
          description: 'Store private or organization-shared context with instant full-text ranking.',
          metric: 'FTS5 · Instant Search',
          targetX: -10,
          targetY: 90,
        },
        {
          id: 'top',
          label: 'Workflows',
          title: 'Sequential Task Pipelines',
          description: 'Chain multiple agent tasks into repeatable, auditable execution workflows.',
          metric: 'Up to 30 Steps',
          targetX: -90,
          targetY: 0,
        },
        {
          id: 'bottom',
          label: 'Security',
          title: 'Tenant Isolation & Audit Log',
          description: 'Bcrypt password hashing, JWT sessions, API key hashing, and full audit trails.',
          metric: 'WAL SQLite · Audited',
          targetX: 90,
          targetY: 0,
        },
      ],
    },
    chat: {
      title: 'AI Chat',
      subtitle: 'Multi-turn conversations persisted per organization in SQLite.',
      newChat: 'New Chat',
      conversationsTitle: 'Recent Conversations',
      emptyConversations: 'No conversations yet. Send a message to start.',
      providerLabel: 'Provider',
      modelLabel: 'Model (optional)',
      modelPlaceholder: 'Default (gemini-4-hydrogen)',
      promptPlaceholder: 'Ask ARTEX AI anything...',
      sendBtn: 'Send Message',
      sendingBtn: 'Generating...',
      emptyMessages: 'Select a conversation or type your first prompt below.',
      youLabel: 'You',
      assistantLabel: 'ARTEX AI',
    },
    work: {
      title: 'Live Work Canvas',
      subtitle: 'Open real-time execution canvas with 10 connected plugins and split conversation panes.',
      singlePaneBtn: 'Single View',
      splitPaneBtn: 'Split Conversation',
      paneLabelPrimary: 'Workspace A',
      paneLabelSecondary: 'Workspace B',
      newThreadBtn: 'Reset',
      pipelineLabel: 'Pipeline',
      agentLabel: 'Agent',
      defaultAgentOption: 'Orchestrator (All Plugins)',
      pluginsToggleLabel: 'Plugins',
      autoRoutingLabel: 'Auto-routing enabled',
      clearPluginsBtn: 'Auto',
      uploadDocBtn: 'Upload Docs',
      uploadingBtn: 'Uploading...',
      dropHint: 'Drop documents or source files here',
      promptPlaceholder: 'Upload documents or describe what to audit, analyze, or build in real time...',
      sendBtn: 'Run',
      runningBtn: 'Working...',
      stopBtn: 'Stop',
      openCanvasTitle: 'Open Execution Canvas',
      openCanvasSubtitle:
        'Attach source files, API specs, logs, or PDFs below and watch every connected plugin stage stream live results.',
      connectedPluginsHeading: 'Connected TypeScript Plugins',
      attachedDocsHeading: 'Attached Documents',
      liveStagesHeading: 'Real-Time Pipeline Execution',
      stagePending: 'Queued',
      stageRunning: 'Running Live',
      stageCompleted: 'Done',
      stageFailed: 'Failed',
      youLabel: 'You',
      assistantLabel: 'ARTEX Pipeline',
      focusPaneHint: 'Click either pane to direct the bottom chat bar',
    },
    voice: {
      micStart: 'Speak',
      micStop: 'Stop Mic',
      transcribing: 'Transcribing...',
      speakerOn: 'Speaker On',
      speakerOff: 'Speaker Muted',
      listenBtn: 'Listen',
      stopAudioBtn: 'Stop Audio',
      generatingAudio: 'Speaking...',
      voiceLabel: 'Voice',
      startVoice: 'Start Voice',
      pauseVoice: 'Pause',
      resumeVoice: 'Resume',
      stopVoice: 'Stop',
      statusReady: 'Voice ready',
      statusListening: 'Listening…',
      statusPaused: 'Paused',
      statusProcessing: 'Thinking…',
      statusSpeaking: 'ARTEX AI is speaking…',
      statusStopped: 'Stopped',
    },
    agents: {
      title: 'Agent Registry',
      subtitle: 'Configure specialized AI personas scoped to your organization.',
      nameLabel: 'Agent Name',
      namePlaceholder: 'e.g. Architecture Reviewer',
      roleLabel: 'Role & Instructions',
      rolePlaceholder: 'Describe expertise, constraints, and expected output format...',
      providerLabel: 'Provider',
      modelLabel: 'Model Identifier',
      modelPlaceholder: 'gemini-4-hydrogen',
      pluginsLabel: 'Connected Plugins',
      createBtn: 'Create Agent',
      creatingBtn: 'Creating...',
      refreshBtn: 'Refresh',
      quickSeedBtn: 'Add Starter Gemini Agent',
      emptyState: 'No agents registered yet. Create one using the form or add a starter Gemini agent.',
      enabledLabel: 'Enabled',
      disabledLabel: 'Paused',
      toggleEnable: 'Enable',
      toggleDisable: 'Pause',
    },
    tasks: {
      title: 'Task Manager',
      subtitle: 'Assign tasks to enabled agents and inspect execution logs.',
      titleLabel: 'Task Title',
      titlePlaceholder: 'e.g. Evaluate Q4 infrastructure risks',
      descLabel: 'Task Description',
      descPlaceholder: 'Provide detailed context and deliverables...',
      agentLabel: 'Assigned Agent',
      noAgentsOption: 'Create an enabled agent first',
      createAndRunBtn: 'Create & Run Task',
      createOnlyBtn: 'Queue Task Only',
      refreshBtn: 'Refresh',
      runBtn: 'Run Task',
      runningBtn: 'Running...',
      emptyState: 'No tasks queued or completed yet.',
      statusLabels: {
        queued: 'Queued',
        running: 'Running',
        completed: 'Completed',
        failed: 'Failed',
      },
      resultLabel: 'Result',
      errorLabel: 'Error',
    },
    council: {
      title: 'Agent Council',
      subtitle: 'Select two or more enabled agents to analyze a prompt sequentially and synthesize findings.',
      promptLabel: 'Council Prompt',
      promptPlaceholder: 'Enter a complex question, decision, or architecture proposal...',
      selectAgentsLabel: 'Select Participating Agents (minimum 2)',
      needMoreAgents: 'Create at least 2 enabled agents in the Agents tab to convene a council.',
      selectedCount: 'selected',
      runBtn: 'Run Council',
      runningBtn: 'Convening Council...',
      synthesisTitle: 'Final Synthesis',
      individualTitle: 'Independent Agent Analyses',
      executionBadge: 'Sequential Execution',
    },
    memory: {
      title: 'Knowledge Memory',
      subtitle: 'Persist private notes or organization-wide knowledge indexed with SQLite FTS5.',
      contentLabel: 'Knowledge Entry',
      contentPlaceholder: 'Enter reference facts, architectural decisions, or SOPs...',
      scopeLabel: 'Visibility Scope',
      scopePrivate: 'Private (only you)',
      scopeShared: 'Shared with organization',
      saveBtn: 'Save Memory',
      savingBtn: 'Saving...',
      searchPlaceholder: 'Search indexed knowledge...',
      searchBtn: 'Search',
      clearSearchBtn: 'Clear',
      emptyState: 'No matching knowledge entries found.',
      deleteBtn: 'Delete',
    },
    workflows: {
      title: 'Workflow Builder',
      subtitle: 'Compose repeatable multi-step agent pipelines.',
      nameLabel: 'Workflow Name',
      namePlaceholder: 'e.g. Research & Risk Audit Pipeline',
      stepsLabel: 'Pipeline Steps',
      addStepBtn: 'Add Step',
      removeStepBtn: 'Remove',
      stepTitlePlaceholder: 'Step title',
      stepDescPlaceholder: 'Step instructions for this agent...',
      createBtn: 'Save Workflow',
      refreshBtn: 'Refresh',
      runBtn: 'Run Workflow',
      runningBtn: 'Executing...',
      emptyState: 'No workflows defined yet.',
      stepsCount: 'steps',
      lastRunTitle: 'Latest Workflow Run Output',
    },
    admin: {
      title: 'Administration & Telemetry',
      subtitle: 'Organization overview, provider readiness, usage breakdown, API keys, and audit trail.',
      refreshBtn: 'Refresh Data',
      overviewTitle: 'Organization Overview',
      orgLabel: 'Organization',
      planLabel: 'Plan',
      usersLabel: 'Members',
      agentsLabel: 'Agents',
      workflowsLabel: 'Workflows',
      memoriesLabel: 'Memories',
      providersTitle: 'Provider Readiness',
      configuredLabel: 'Configured',
      notConfiguredLabel: 'Not configured',
      usageTitle: 'Model Usage Analytics',
      noUsage: 'No inference usage recorded yet.',
      apiKeysTitle: 'Organization API Keys',
      keyNamePlaceholder: 'Key label (e.g. CI Pipeline)',
      createKeyBtn: 'Generate Key',
      revokeKeyBtn: 'Revoke',
      revokedLabel: 'Revoked',
      activeLabel: 'Active',
      auditTitle: 'Recent Audit Events',
      noAudit: 'No audit events recorded yet.',
      billingBtn: 'Manage Subscription',
      billingNote: 'Requires Stripe configuration on server',
    },
    pricing: {
      title: 'Commercial Plans & Pricing',
      subtitle: 'Transparent multi-tenant SaaS tiers, metered API-only access, white-label deployment, and enterprise SLAs.',
      viewPricingBtn: 'Plans & Pricing',
      currentPlanLabel: 'Active Plan',
      selectPlanBtn: 'Select Plan',
      selectedPlanLabel: 'Selected',
      savingPlanBtn: 'Updating...',
      planUpdatedNotice: 'Organization plan updated.',
      coreHeading: 'Core SaaS Subscription',
      coreRange: 'US$129 – $229 / month (tiered by active seats)',
      slaAddonLabel: 'Add Enterprise SLA Guarantee',
      slaAddonDesc: '99.95% guaranteed uptime, priority incident routing, and dedicated support channel.',
      slaPriceRange: '+$50 – $120 / month',
      coreTiers: [
        {
          id: 'core-essential',
          audience: 'For early-stage teams',
          name: 'Essential',
          usersLimit: '1 – 50 users',
          monthlyPrice: 129,
          priceUnit: '/ month',
          summary: 'Core multi-provider AI Chat, Agent Registry, Task Manager, and FTS5 Knowledge Memory.',
          limits: [
            '1 – 50 organization seats',
            'Gemini, OpenAI, Anthropic & Ollama routing',
            'SQLite FTS5 private & shared memory',
          ],
        },
        {
          id: 'core-integrations',
          audience: 'For scaling operations',
          name: 'Integrations',
          usersLimit: '51 – 200 users',
          monthlyPrice: 179,
          priceUnit: '/ month',
          summary: 'Adds Sequential Agent Council, multi-step Workflow pipelines, API keys, and usage telemetry.',
          limits: [
            '51 – 200 organization seats',
            'Up to 14-agent Sequential Council & 30-step Workflows',
            'Organization API keys & usage analytics',
          ],
        },
        {
          id: 'core-enterprise',
          audience: 'For large-scale organizations',
          name: 'Enterprise',
          usersLimit: '201+ users',
          monthlyPrice: 229,
          priceUnit: '/ month',
          summary: 'Full enterprise-grade orchestration, dedicated SLA readiness, audit trails, and custom boundaries.',
          limits: [
            '201+ unlimited seat capacity',
            'Enterprise SLA readiness & full audit log export',
            'Priority model routing & custom compliance hooks',
          ],
        },
      ],
      specializedHeading: 'API-Only, White-Label & Implementation',
      apiPlan: {
        id: 'api-only',
        name: 'API-Only Plan',
        audience: 'For headless LLM integrations without UI',
        priceLabel: '$12 – $24 / 1,000 req',
        summary: 'Direct access to unified provider orchestration, council synthesis, and FTS5 memory endpoints.',
        limits: [
          'Zero UI overhead — pure REST /api/v1/* endpoints',
          'Metered at $12 (standard) to $24 (high-reasoning) per 1,000 requests',
          'Scoped API key authentication & rate-limit controls',
        ],
        estimatorLabel: 'Monthly Volume Estimator',
        requestsLabel: 'Requests / month',
        rateLabel: 'Tier rate / 1k req',
        estimatedTotalLabel: 'Estimated monthly spend',
      },
      whiteLabelPlan: {
        id: 'white-label',
        name: 'White-Label (Brand-Own)',
        audience: 'For agencies & SaaS resellers',
        priceLabel: 'Base $499 + $179 / month',
        summary: 'Complete brand ownership with custom domain, bespoke theme kit, managed hosting, updates, and 24/7 support.',
        limits: [
          '$499 one-time branding & deployment kit',
          '$179 / month managed hosting, updates & 24/7 support',
          'Custom bilingual UI & isolated tenant database',
        ],
      },
      consultingCard: {
        name: 'Implementation & Consulting',
        audience: 'Custom engineering engagement',
        priceLabel: '$3,500 – $7,000 one-time',
        summary: 'Hands-on setup of custom agent pipelines, data-privacy hooks, and bespoke domain modules.',
        deliverables: [
          'Custom workflow & council pipeline architecture',
          'Data-privacy redaction & compliance hooks',
          'Custom model adapters & deployment hardening',
        ],
      },
      benchmarksHeading: '01. How These Numbers Were Derived',
      benchmarksSubtitle: '2023–24 SaaS market benchmarks & projected unit economics',
      benchmarkHeaders: ['Market Insight', 'Source', 'Price Point'],
      benchmarks: [
        ['Average price for AI-assistant SaaS (e.g. Otter.ai, Jasper)', '2023–24 SaaS Benchmarks', '$129 – $229 / mo'],
        ['API-only pricing for LLM calls', 'OpenAI, Anthropic', '$12 – $24 / 1,000 req'],
        ['White-label & brand-own trends', 'SaaS consultancy reports', '$3k – $6k startup, $179 / mo hosting'],
        ['Enterprise SLA premiums', 'Enterprise software pricing studies', '+$50 – $120 / mo'],
      ],
      unitEconomicsLabel: 'Projected Net Retail Margin',
      unitEconomicsSummary:
        'After a typical 20% B2B SaaS operating margin, each small-to-mid-market client yields US$80–$180 net profit per month, alongside $3k–$6k upfront per white-label implementation.',
    },
  },
  he: {
    dir: 'rtl',
    brand: "ספקצ׳ר",
    brandSubtitle: 'פלטפורמת AI ארגונית וסביבת עבודה תלת-ממדית',
    langToggleLabel: 'שפה',
    langEnglish: 'English',
    langHebrew: 'עברית',
    statusNotConnected: 'לא מחובר',
    statusAuthenticated: 'מחובר',
    signOut: 'התנתק',
    nav: {
      work: 'מרחב עבודה חי',
      chat: 'שיחת AI',
      agents: 'סוכנים',
      tasks: 'משימות',
      council: 'מועצת סוכנים',
      memory: 'מאגר ידע',
      workflows: 'תהליכי עבודה',
      pricing: 'תמחור ותוכניות',
      admin: 'ניהול ובקרה',
      spectacle: 'ליבת 3D',
    },
    auth: {
      eyebrow: "ספקצ׳ר · סביבת עבודה ארגונית",
      heroTitle: 'תזמור סוכני AI במערכת בקרה אחודה',
      heroLead:
        'נהלו שיחות מול ספקי מודלים מרובים, הגדירו סוכנים ייעודיים, הריצו מועצת מומחים סדרתית, חפשו במאגר הידע (FTS5) ובחנו את הליבה התלת-ממדית.',
      createOrgTitle: 'פתיחת ארגון חדש',
      orgPlaceholder: 'שם הארגון',
      emailPlaceholder: 'דוא״ל ארגוני',
      passwordPlaceholder: 'סיסמה (12 תווים לפחות)',
      createAccountBtn: 'צור חשבון',
      creatingBtn: 'יוצר חשבון...',
      signInTitle: 'התחברות',
      signInEmailPlaceholder: 'כתובת דוא״ל',
      signInPasswordPlaceholder: 'סיסמה',
      signInBtn: 'התחבר',
      signingInBtn: 'מתחבר...',
      switchToLogin: 'כבר יש לך חשבון? להתחברות',
      switchToRegister: 'ארגון חדש? לפתיחת חשבון',
    },
    spectacle: {
      dragHint: 'גרור לסיבוב חופשי או לחץ על פאה',
      anglesAria: 'זוויות צירים נוכחיות',
      selectedFacePrefix: 'מודול פעיל',
      pauseSpin: 'השהה סיבוב',
      resumeSpin: 'המשך סיבוב',
      explodeView: 'פירוק שכבות',
      assembleView: 'הרכבת קובייה',
      resetViewAria: 'אפס זווית תצוגה',
      materialLabel: 'בחירת גימור חומר',
      focusFaceLabel: 'מיקוד בפאת מודול',
      materials: {
        'teal-glass': {
          label: 'זכוכית טורקיז',
          desc: 'פאות חצי-שקופות בטורקיז עם מסגרת בורגונדי',
        },
        'burgundy-metal': {
          label: 'בורגונדי מטאלי',
          desc: 'שלדת אלומיניום בגוון בורגונדי עם הבלטת טורקיז',
        },
        'lavender-grid': {
          label: 'פריזמת רשת',
          desc: 'רשת כיול גאומטרית לבחינת מבנה ושכבות',
        },
      },
      faces: [
        {
          id: 'front',
          label: 'שיחה',
          title: 'שיחת AI רב-ספקית',
          description: 'ניתוב שיחות דרך Gemini, OpenAI, Anthropic או Ollama עם שמירת היסטוריה.',
          metric: 'Gemini 4 · רב-מודל',
          targetX: -12,
          targetY: 24,
        },
        {
          id: 'right',
          label: 'סוכנים',
          title: 'מרשם סוכנים ייעודיים',
          description: 'הגדרת סוכני AI מותאמי תפקיד בהפרדה מלאה ברמת הארגון.',
          metric: 'RBAC · הפרדת דיירים',
          targetX: -10,
          targetY: -90,
        },
        {
          id: 'back',
          label: 'מועצה',
          title: 'מועצת סוכנים סדרתית',
          description: 'הרצת סוכנים עצמאיים בזה אחר זה וסינתזה של הסכמות ופערים.',
          metric: '2–14 סוכנים · סינתזה',
          targetX: -14,
          targetY: -180,
        },
        {
          id: 'left',
          label: 'זיכרון',
          title: 'מאגר ידע SQLite FTS5',
          description: 'שמירת ידע פרטי או ארגוני עם חיפוש טקסט מלא ודירוג מיידי.',
          metric: 'FTS5 · חיפוש מיידי',
          targetX: -10,
          targetY: 90,
        },
        {
          id: 'top',
          label: 'תהליכים',
          title: 'צינורות משימות סדרתיים',
          description: 'חיבור שלבי סוכנים לתהליכי עבודה חזרתיים ומתועדים.',
          metric: 'עד 30 שלבים',
          targetX: -90,
          targetY: 0,
        },
        {
          id: 'bottom',
          label: 'אבטחה',
          title: 'בידוד ארגוני ויומן ביקורת',
          description: 'הצפנת סיסמאות bcrypt, אסימוני JWT, מפתחות API ויומן אירועים.',
          metric: 'WAL SQLite · מבוקר',
          targetX: 90,
          targetY: 0,
        },
      ],
    },
    chat: {
      title: 'שיחת AI',
      subtitle: 'שיחות רב-תוריות נשמרות במסד הנתונים של הארגון.',
      newChat: 'שיחה חדשה',
      conversationsTitle: 'שיחות אחרונות',
      emptyConversations: 'אין שיחות עדיין. שלחו הודעה כדי להתחיל.',
      providerLabel: 'ספק מודל',
      modelLabel: 'שם מודל (אופציונלי)',
      modelPlaceholder: 'ברירת מחדל (gemini-4-hydrogen)',
      promptPlaceholder: "שאלו את ספקצ׳ר...",
      sendBtn: 'שלח הודעה',
      sendingBtn: 'מעבד תשובה...',
      emptyMessages: 'בחרו שיחה קיימת או הזינו הודעה חדשה למטה.',
      youLabel: 'אתם',
      assistantLabel: "ספקצ׳ר",
    },
    work: {
      title: 'מרחב עבודה חי',
      subtitle: 'משטח ביצוע פתוח בזמן אמת עם 10 תוספים מחוברים וחלוקת שיחה.',
      singlePaneBtn: 'תצוגה אחת',
      splitPaneBtn: 'פצל שיחה',
      paneLabelPrimary: 'סביבה א׳',
      paneLabelSecondary: 'סביבה ב׳',
      newThreadBtn: 'אפס',
      pipelineLabel: 'צינור עבודה',
      agentLabel: 'סוכן',
      defaultAgentOption: 'מתזמר ראשי (כל התוספים)',
      pluginsToggleLabel: 'תוספים',
      autoRoutingLabel: 'ניתוב אוטומטי פעיל',
      clearPluginsBtn: 'אוטומטי',
      uploadDocBtn: 'העלה מסמכים',
      uploadingBtn: 'מעלה...',
      dropHint: 'גרור מסמכים או קבצי קוד לכאן',
      promptPlaceholder: 'העלו מסמכים או כתבו משימה לניתוח, ביקורת או ביצוע בזמן אמת...',
      sendBtn: 'הפעל',
      runningBtn: 'עובד...',
      stopBtn: 'עצור',
      openCanvasTitle: 'משטח עבודה פתוח',
      openCanvasSubtitle:
        'צרפו קבצי קוד, מפרטי API, לוגים או PDF למטה וצפו בכל שלבי התוספים רצים וזורמים בזמן אמת.',
      connectedPluginsHeading: '10 תוספי TypeScript מחוברים',
      attachedDocsHeading: 'מסמכים מצורפים',
      liveStagesHeading: 'ביצוע שלבי צינור בזמן אמת',
      stagePending: 'ממתין',
      stageRunning: 'רץ בשידור חי',
      stageCompleted: 'הושלם',
      stageFailed: 'נכשל',
      youLabel: 'אתם',
      assistantLabel: 'ספקצ׳ר · צינור חי',
      focusPaneHint: 'לחצו על כל חלונית כדי לנתב אליה את שורת הצ׳אט התחתונה',
    },
    voice: {
      micStart: 'דבר',
      micStop: 'עצור מיקרופון',
      transcribing: 'מתמלל...',
      speakerOn: 'רמקול פעיל',
      speakerOff: 'רמקול מושתק',
      listenBtn: 'האזן',
      stopAudioBtn: 'עצור שמע',
      generatingAudio: 'מייצר קול...',
      voiceLabel: 'קול',
      startVoice: 'הפעל שיחה קולית',
      pauseVoice: 'השהה',
      resumeVoice: 'המשך',
      stopVoice: 'עצור',
      statusReady: 'מצב קולי מוכן',
      statusListening: 'מאזין…',
      statusPaused: 'מושהה',
      statusProcessing: 'מעבד תשובה…',
      statusSpeaking: "ספקצ׳ר מדבר…",
      statusStopped: 'נעצר',
    },
    agents: {
      title: 'מרשם סוכנים',
      subtitle: 'הגדרת סוכני AI ייעודיים עבור הארגון שלכם.',
      nameLabel: 'שם הסוכן',
      namePlaceholder: 'לדוגמה: מבקר ארכיטקטורה',
      roleLabel: 'תפקיד והנחיות',
      rolePlaceholder: 'תארו מומחיות, מגבלות ומבנה תוצאה רצוי...',
      providerLabel: 'ספק',
      modelLabel: 'מזהה מודל',
      modelPlaceholder: 'gemini-4-hydrogen',
      pluginsLabel: 'תוספים מחוברים',
      createBtn: 'צור סוכן',
      creatingBtn: 'יוצר סוכן...',
      refreshBtn: 'רענן',
      quickSeedBtn: 'הוסף סוכן Gemini התחלתי',
      emptyState: 'אין סוכנים רשומים עדיין. צרו סוכן בטופס או הוסיפו סוכן Gemini התחלתי.',
      enabledLabel: 'פעיל',
      disabledLabel: 'מושהה',
      toggleEnable: 'הפעל',
      toggleDisable: 'השהה',
    },
    tasks: {
      title: 'מנהל משימות',
      subtitle: 'שיוך משימות לסוכנים פעילים ומעקב אחר תוצאות.',
      titleLabel: 'כותרת משימה',
      titlePlaceholder: 'לדוגמה: סקירת סיכוני תשתית לרבעון',
      descLabel: 'תיאור המשימה',
      descPlaceholder: 'פרטו הקשר ודרישות תוצר...',
      agentLabel: 'סוכן משויך',
      noAgentsOption: 'יש ליצור סוכן פעיל תחילה',
      createAndRunBtn: 'צור והרץ משימה',
      createOnlyBtn: 'הוסף לתור בלבד',
      refreshBtn: 'רענן',
      runBtn: 'הרץ משימה',
      runningBtn: 'מריץ...',
      emptyState: 'אין משימות עדיין.',
      statusLabels: {
        queued: 'בתור',
        running: 'רץ כעת',
        completed: 'הושלם',
        failed: 'נכשל',
      },
      resultLabel: 'תוצאה',
      errorLabel: 'שגיאה',
    },
    council: {
      title: 'מועצת סוכנים',
      subtitle: 'בחרו שני סוכנים פעילים או יותר לניתוח עצמאי סדרתי וסינתזה סופית.',
      promptLabel: 'שאלת מועצה',
      promptPlaceholder: 'הזינו סוגיה מורכבת, החלטה או הצעה טכנית...',
      selectAgentsLabel: 'בחירת סוכנים משתתפים (לפחות 2)',
      needMoreAgents: 'יש ליצור לפחות 2 סוכנים פעילים בלשונית הסוכנים.',
      selectedCount: 'נבחרו',
      runBtn: 'הפעל מועצה',
      runningBtn: 'מכנס מועצה...',
      synthesisTitle: 'סינתזה מסכמת',
      individualTitle: 'ניתוחים עצמאיים לפי סוכן',
      executionBadge: 'הרצה סדרתית',
    },
    memory: {
      title: 'מאגר ידע',
      subtitle: 'שמירת רשומות פרטיות או ארגוניות עם חיפוש מהיר מבוסס SQLite FTS5.',
      contentLabel: 'תוכן הרשומה',
      contentPlaceholder: 'הזינו עובדות, החלטות ארכיטקטוניות או נהלים...',
      scopeLabel: 'היקף הרשאה',
      scopePrivate: 'פרטי (לשימושך בלבד)',
      scopeShared: 'משותף לכל הארגון',
      saveBtn: 'שמור בזיכרון',
      savingBtn: 'שומר...',
      searchPlaceholder: 'חיפוש במאגר הידע...',
      searchBtn: 'חפש',
      clearSearchBtn: 'נקה',
      emptyState: 'לא נמצאו רשומות ידע תואמות.',
      deleteBtn: 'מחק',
    },
    workflows: {
      title: 'בונה תהליכים',
      subtitle: 'בניית צינורות עבודה סדרתיים בין סוכנים.',
      nameLabel: 'שם התהליך',
      namePlaceholder: 'לדוגמה: צינור מחקר ובקרת סיכונים',
      stepsLabel: 'שלבי התהליך',
      addStepBtn: 'הוסף שלב',
      removeStepBtn: 'הסר',
      stepTitlePlaceholder: 'כותרת השלב',
      stepDescPlaceholder: 'הנחיות לסוכן בשלב זה...',
      createBtn: 'שמור תהליך',
      refreshBtn: 'רענן',
      runBtn: 'הרץ תהליך',
      runningBtn: 'מריץ תהליך...',
      emptyState: 'לא הוגדרו תהליכי עבודה עדיין.',
      stepsCount: 'שלבים',
      lastRunTitle: 'פלט הרצת התהליך האחרונה',
    },
    admin: {
      title: 'ניהול ובקרה',
      subtitle: 'סקירת ארגון, זמינות ספקים, נתוני שימוש, מפתחות API ויומן ביקורת.',
      refreshBtn: 'רענן נתונים',
      overviewTitle: 'סקירת הארגון',
      orgLabel: 'ארגון',
      planLabel: 'תוכנית',
      usersLabel: 'משתמשים',
      agentsLabel: 'סוכנים',
      workflowsLabel: 'תהליכים',
      memoriesLabel: 'רשומות ידע',
      providersTitle: 'זמינות ספקי AI',
      configuredLabel: 'מוגדר',
      notConfiguredLabel: 'לא מוגדר',
      usageTitle: 'מדדי שימוש לפי מודל',
      noUsage: 'לא נרשם שימוש במודלים עדיין.',
      apiKeysTitle: 'מפתחות API ארגוניים',
      keyNamePlaceholder: 'תיאור מפתח (למשל CI)',
      createKeyBtn: 'צור מפתח',
      revokeKeyBtn: 'בטל מפתח',
      revokedLabel: 'בוטל',
      activeLabel: 'פעיל',
      auditTitle: 'אירועי ביקורת אחרונים',
      noAudit: 'לא נרשמו אירועי ביקורת עדיין.',
      billingBtn: 'ניהול מנוי',
      billingNote: 'דורש הגדרת Stripe בשרת',
    },
    pricing: {
      title: 'תוכניות ומודל תמחור',
      subtitle: 'חבילות SaaS ארגוניות מדורגות, מסלול API ייעודי, תצורת מיתוג עצמי (White-Label) והסכמי SLA.',
      viewPricingBtn: 'תוכניות ותמחור',
      currentPlanLabel: 'תוכנית פעילה',
      selectPlanBtn: 'בחירת תוכנית',
      selectedPlanLabel: 'נבחרה',
      savingPlanBtn: 'מעדכן...',
      planUpdatedNotice: 'תוכנית הארגון עודכנה.',
      coreHeading: 'מנוי SaaS מרכזי',
      coreRange: '129$ – 229$ לחודש (מדורג לפי משתמשים)',
      slaAddonLabel: 'תוספת הסכם SLA ארגוני',
      slaAddonDesc: 'זמינות מובטחת של 99.95%, ניתוב תקלות בעדיפות ותמיכה ייעודית.',
      slaPriceRange: '+50$ – 120$ לחודש',
      coreTiers: [
        {
          id: 'core-essential',
          audience: 'לצוותים בתחילת הדרך',
          name: 'בסיסי (Essential)',
          usersLimit: '1 – 50 משתמשים',
          monthlyPrice: 129,
          priceUnit: '/ לחודש',
          summary: 'שיחת AI רב-ספקית, מרשם סוכנים, מנהל משימות ומאגר ידע FTS5.',
          limits: [
            '1 – 50 מושבים ארגוניים',
            'ניתוב Gemini, OpenAI, Anthropic ו-Ollama',
            'זיכרון פרטי ומשותף מבוסס SQLite FTS5',
          ],
        },
        {
          id: 'core-integrations',
          audience: 'לארגונים בצמיחה',
          name: 'אינטגרציות (Integrations)',
          usersLimit: '51 – 200 משתמשים',
          monthlyPrice: 179,
          priceUnit: '/ לחודש',
          summary: 'כולל מועצת סוכנים סדרתית, תהליכי עבודה רב-שלביים, מפתחות API ומדדי שימוש.',
          limits: [
            '51 – 200 מושבים ארגוניים',
            'מועצה של עד 14 סוכנים ותהליכים בני 30 שלבים',
            'ניהול מפתחות API ואנליטיקת שימוש',
          ],
        },
        {
          id: 'core-enterprise',
          audience: 'לארגוני אנטרפרייז',
          name: 'אנטרפרייז (Enterprise)',
          usersLimit: '201+ משתמשים',
          monthlyPrice: 229,
          priceUnit: '/ לחודש',
          summary: 'תזמור ארגוני מלא, מוכנות ל-SLA, יומני ביקורת מורחבים והתאמות אבטחה.',
          limits: [
            '201+ משתמשים ללא הגבלת מושבים',
            'מוכנות SLA ארגונית וייצוא יומן ביקורת',
            'עדיפות בניתוב מודלים והגדרות ציות מותאמות',
          ],
        },
      ],
      specializedHeading: 'מסלול API, מיתוג עצמי (White-Label) והטמעה',
      apiPlan: {
        id: 'api-only',
        name: 'תוכנית API בלבד',
        audience: 'לשילוב ישיר במערכות ללא ממשק משתמש',
        priceLabel: '12$ – 24$ / 1,000 בקשות',
        summary: 'גישה ישירה לשכבת התזמור, סינתזת המועצה ומאגר הידע FTS5 דרך ממשק REST.',
        limits: [
          'ללא ממשק UI — נקודות קצה נקיות /api/v1/*',
          'תמחור מדורג של 12$ (סטנדרטי) עד 24$ (הסקה מעמיקה) ל-1,000 בקשות',
          'אימות מפתחות API ארגוניים והגבלת קצב',
        ],
        estimatorLabel: 'מחשבון נפח חודשי',
        requestsLabel: 'בקשות בחודש',
        rateLabel: 'תעריף ל-1,000 בקשות',
        estimatedTotalLabel: 'עלות חודשית משוערת',
      },
      whiteLabelPlan: {
        id: 'white-label',
        name: 'מיתוג עצמי (White-Label)',
        audience: 'לסוכנויות ומשווקי SaaS',
        priceLabel: 'בסיס 499$ + 179$ / לחודש',
        summary: 'בעלות מלאה על המותג עם דומיין מותאם, ערכת עיצוב ייעודית, אירוח מנוהל ותמיכה 24/7.',
        limits: [
          '499$ חד-פעמי עבור ערכת מיתוג והטמעה',
          '179$ לחודש עבור אירוח, עדכונים ותמיכה 24/7',
          'ממשק דו-לשוני מותאם ומסד נתונים מבודד',
        ],
      },
      consultingCard: {
        name: 'הטמעה וייעוץ הנדסי',
        audience: 'פרויקט הקמה מותאם אישית',
        priceLabel: '3,500$ – 7,000$ חד-פעמי',
        summary: 'הקמת צינורות סוכנים מותאמים, בקרות פרטיות נתונים ופיתוח מודולים ייעודיים.',
        deliverables: [
          'תכנון ארכיטקטורת תהליכים ומועצת סוכנים',
          'מנגנוני הסתרת מידע רגיש ובקרת פרטיות',
          'התאמות מודלים והקשחת סביבת הייצור',
        ],
      },
      benchmarksHeading: '01. כיצד נגזרו המחירים (מדדי שוק)',
      benchmarksSubtitle: 'השוואת שוק לשנים 2023–24 וכלכלת יחידה חזויה',
      benchmarkHeaders: ['תובנת שוק', 'מקור', 'טווח מחיר'],
      benchmarks: [
        ['מחיר ממוצע ל-SaaS עוזר AI (למשל Otter.ai, Jasper)', 'מדדי SaaS 2023–24', '129$ – 229$ / לחודש'],
        ['תמחור קריאות LLM במודל API בלבד', 'OpenAI, Anthropic', '12$ – 24$ / 1,000 בקשות'],
        ['מגמות מיתוג עצמי (White-Label)', 'דוחות ייעוץ SaaS', 'הקמה 3k$–6k$, אירוח 179$ / לחודש'],
        ['תוספת SLA ארגוני', 'מחקרי תמחור תוכנה ארגונית', '+50$ – 120$ / לחודש'],
      ],
      unitEconomicsLabel: 'רווח קמעונאי נטו חזוי',
      unitEconomicsSummary:
        'לאחר שולי תפעול טיפוסיים של 20% ב-B2B SaaS, כל לקוח קטן-בינוני מניב רווח חודשי של 80$–180$, לצד 3,000$–6,000$ מקדמה לכל הטמעת White-Label מלאה.',
    },
  },
};
