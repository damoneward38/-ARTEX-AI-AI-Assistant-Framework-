export type Locale = 'en' | 'he';

export type WorkspaceTab =
  | 'work'
  | 'chat'
  | 'agents'
  | 'tasks'
  | 'council'
  | 'memory'
  | 'workflows'
  | 'business'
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

export type ThemeId = 'dark-breeze' | 'gold-port' | 'neon-shade';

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
  themes: {
    label: string;
    'dark-breeze': string;
    'gold-port': string;
    'neon-shade': string;
  };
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
    googleSignInBtn: string;
    googleSigningInBtn: string;
    googleSyncHint: string;
    orDivider: string;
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
    savedChatsBtn: string;
    noSavedChats: string;
    closeBtn: string;
    searchPluginsPlaceholder: string;
    allCategoriesLabel: string;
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
    editBtn: string;
    saveChangesBtn: string;
    deleteBtn: string;
    cancelBtn: string;
    savedNotice: string;
    searchPluginsPlaceholder: string;
    allCategoriesLabel: string;
    clearPluginsBtn: string;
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
    savedNotice: string;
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
    savedNotice: string;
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
    savedNotice: string;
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
    brandVoiceTitle: string;
    brandVoiceDesc: string;
    brandVoicePlaceholder: string;
    brandVoiceSaveBtn: string;
    brandVoiceSavingBtn: string;
    brandVoiceSaved: string;
    exportCsvBtn: string;
    exportJsonBtn: string;
    estTokensCol: string;
    copyKeyBtn: string;
    copiedKeyLabel: string;
    taskBreakdownLabel: string;
    cloudSyncTitle: string;
    cloudSyncDesc: string;
    syncNowBtn: string;
    syncingLabel: string;
    syncedLabel: string;
    notConnectedCloudLabel: string;
    connectGoogleBtn: string;
    exportBackupBtn: string;
    importBackupBtn: string;
    restoredNotice: string;
    connectedAsLabel: string;
    offlineBackupHint: string;
    tasksLabel: string;
    chatsLabel: string;
    docsLabel: string;
  };
  templates: {
    toggleBtn: string;
    heading: string;
    items: Array<{
      id: string;
      label: string;
      prompt: string;
    }>;
  };
  portal: {
    navFeatures: string;
    navArchitecture: string;
    whyHeading: string;
    whySubtitle: string;
    whyItems: Array<{ title: string; impact: string }>;
    featuresHeading: string;
    featuresSubtitle: string;
    featureCategories: Array<{
      num: string;
      category: string;
      items: Array<{ name: string; desc: string }>;
    }>;
    architectureHeading: string;
    architectureSubtitle: string;
    architectureCards: Array<{
      domain: string;
      summary: string;
      guarantee: string;
      scope: string;
    }>;
  };
  common: {
    deleteBtn: string;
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
    themes: {
      label: 'Theme',
      'dark-breeze': 'Dark Breeze',
      'gold-port': 'Gold Port',
      'neon-shade': 'Neon Shade',
    },
    nav: {
      work: 'Live Work',
      chat: 'AI Chat',
      agents: 'Agents',
      tasks: 'Tasks',
      council: 'Council',
      memory: 'Knowledge',
      workflows: 'Workflows',
      business: 'Business & CRM',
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
      googleSignInBtn: 'Continue with Google (Cloud Sync & Backup)',
      googleSigningInBtn: 'Connecting Google account...',
      googleSyncHint:
        'Signing in with Google automatically backs up your bots, workflows, knowledge, files, and chats to Firestore across restarts.',
      orDivider: 'or use organization email & password',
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
      subtitle: 'Open real-time execution canvas with 43 connected plugins and split conversation panes.',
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
      connectedPluginsHeading: '43 Connected TypeScript Plugins',
      attachedDocsHeading: 'Attached Documents',
      liveStagesHeading: 'Real-Time Pipeline Execution',
      stagePending: 'Queued',
      stageRunning: 'Running Live',
      stageCompleted: 'Done',
      stageFailed: 'Failed',
      youLabel: 'You',
      assistantLabel: 'ARTEX Pipeline',
      focusPaneHint: 'Click either pane to direct the bottom chat bar',
      savedChatsBtn: 'Saved Chats',
      noSavedChats: 'No saved chats yet.',
      closeBtn: 'Close',
      searchPluginsPlaceholder: 'Search 43 plugins by name, ID, or capability...',
      allCategoriesLabel: 'All Categories',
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
      editBtn: 'Edit',
      saveChangesBtn: 'Save Changes',
      deleteBtn: 'Delete',
      cancelBtn: 'Cancel',
      savedNotice: 'Agent saved permanently.',
      searchPluginsPlaceholder: 'Filter 43 plugins...',
      allCategoriesLabel: 'All Categories',
      clearPluginsBtn: 'Clear',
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
      savedNotice: 'Task saved.',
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
      savedNotice: 'Knowledge entry saved.',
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
      savedNotice: 'Workflow saved.',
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
      billingNote: 'Native ARTEX billing & invoicing active (optional Stripe supported)',
      brandVoiceTitle: 'Organization Brand Voice & Guidelines',
      brandVoiceDesc: 'Injected into every chat and pipeline response across your workspace.',
      brandVoicePlaceholder: 'Example: Reply concisely, avoid filler, cite concrete data, and keep tone formal.',
      brandVoiceSaveBtn: 'Save Guidelines',
      brandVoiceSavingBtn: 'Saving...',
      brandVoiceSaved: 'Brand guidelines saved for your organization.',
      exportCsvBtn: 'Export CSV',
      exportJsonBtn: 'Export JSON',
      estTokensCol: 'Est. Tokens',
      copyKeyBtn: 'Copy Key',
      copiedKeyLabel: 'Copied',
      taskBreakdownLabel: 'Task Status Breakdown',
      cloudSyncTitle: 'Cloud Sync & Workspace Backup',
      cloudSyncDesc:
        'Two-way Firestore sync preserves your agents, workflows, knowledge base, documents, chats, CRM, contracts, and business records across devices and restarts.',
      syncNowBtn: 'Sync & Save Snapshot',
      syncingLabel: 'Syncing...',
      syncedLabel: 'Cloud Synced',
      notConnectedCloudLabel: 'Google Sync Not Linked',
      connectGoogleBtn: 'Connect Google Backup',
      exportBackupBtn: 'Download Full Backup (.json)',
      importBackupBtn: 'Restore Backup (.json)',
      restoredNotice: 'Workspace backup restored cleanly.',
      connectedAsLabel: 'Synced account',
      offlineBackupHint:
        'Connect Google above to enable automatic Firestore cloud sync, or export/restore a full JSON backup anytime.',
      tasksLabel: 'Tasks',
      chatsLabel: 'Chats',
      docsLabel: 'Documents',
    },
    templates: {
      toggleBtn: 'Smart Templates',
      heading: 'One-Click Productivity Templates',
      items: [
        {
          id: 'email',
          label: 'Email Reply',
          prompt: 'Draft a clear, structured email reply matching our organization brand voice. Key points to cover: ',
        },
        {
          id: 'meeting',
          label: 'Meeting Notes',
          prompt: 'Convert these raw meeting notes into structured decisions, owners, risks, and dated action items:\n\n',
        },
        {
          id: 'plan',
          label: 'Project Plan',
          prompt: 'Create a phased project execution plan with milestones, dependencies, and owners for: ',
        },
        {
          id: 'summarize',
          label: '2-Second Summary',
          prompt: 'Summarize the attached document or text below into concise executive bullets, verified facts, and open questions:\n\n',
        },
        {
          id: 'sentiment',
          label: 'Sentiment & Intent',
          prompt: 'Analyze sentiment, urgency, primary intent, and recommended follow-up action for this conversation:\n\n',
        },
      ],
    },
    portal: {
      navFeatures: 'Capabilities',
      navArchitecture: 'Architecture',
      whyHeading: '01. Why ARTEX AI Matters',
      whySubtitle: 'One workspace uniting context memory, organization tone, modular plugins, and tenant isolation.',
      whyItems: [
        {
          title: 'Context-Aware Multi-Turn Memory',
          impact: 'Keeps the active conversation history and FTS5 organization memory in sync so replies stay grounded.',
        },
        {
          title: 'Consistent Organization Brand Voice',
          impact: 'Store your tone and formatting guidelines once; every model and pipeline applies them automatically.',
        },
        {
          title: '43 Connected Modular Plugins',
          impact: 'Chain reconnaissance, API hardening, SAST, supply-chain inspection, runtime fuzzing, CI/CD security, and reporting.',
        },
        {
          title: 'One-Click Productivity Workflows',
          impact: 'Populate email drafts, meeting summaries, project plans, and sentiment analysis directly from templates.',
        },
        {
          title: 'Private SQLite WAL Tenant Storage',
          impact: 'All conversations, uploaded documents, hashed API keys, and audit trails stay isolated per organization.',
        },
        {
          title: 'Multi-Provider Cost Control',
          impact: 'Route tasks across Gemini, OpenAI, Anthropic, or self-hosted Ollama with live token and request tracking.',
        },
      ],
      featuresHeading: '02. Platform Capabilities',
      featuresSubtitle: 'Engineered across conversational orchestration, plugin pipelines, governance, and developer APIs.',
      featureCategories: [
        {
          num: '01',
          category: 'Conversational Core',
          items: [
            { name: 'Context Management', desc: 'Persisted conversation turns with SQLite history and document attachment tracking.' },
            { name: 'Dual-Language UI & Voice', desc: 'Full English and Hebrew RTL interfaces with real-time STT transcription and TTS playback.' },
            { name: 'Workspace Agent Tools', desc: 'Direct function-calling tools to open tabs, edit agents, queue tasks, and search memory.' },
          ],
        },
        {
          num: '02',
          category: 'Data & Automation',
          items: [
            { name: 'Plugin Architecture', desc: '43 specialized TypeScript playbooks selectable per agent or pipeline stage.' },
            { name: 'Sequential Council & Workflows', desc: 'Query 2–14 agents independently and synthesize consensus or run up to 30-step pipelines.' },
            { name: 'Real-Time Code & Spec Analysis', desc: 'Upload TypeScript, Python, SQL, YAML, PDF, or images directly into Live Work panes.' },
          ],
        },
        {
          num: '03',
          category: 'Security & Governance',
          items: [
            { name: 'Role-Based Access', desc: 'Owner and admin gates on agent mutations, workflows, API keys, and brand voice rules.' },
            { name: 'Hashed Credentials & Sessions', desc: 'Bcrypt password hashing, SHA-256 API keys, and HttpOnly partitioned session cookies.' },
            { name: 'Audit & Telemetry Export', desc: 'Every login, chat, task, and key event logged with instant CSV and JSON export.' },
          ],
        },
        {
          num: '04',
          category: 'Developer & UI Engine',
          items: [
            { name: 'Direct REST /api/v1/* API', desc: 'Authenticate automated pipelines with generated artex_ API keys.' },
            { name: 'Theme Engine', desc: 'Instant switching across Dark Breeze, Gold Port, and Neon Shade palettes.' },
            { name: 'Token Cost Analytics', desc: 'Track per-model requests, character throughput, and estimated monthly tokens.' },
          ],
        },
      ],
      architectureHeading: '03. Verified System Architecture',
      architectureSubtitle: 'Implemented runtime engines, commercial billing loops, and persistence guarantees wired into every workspace.',
      architectureCards: [
        {
          domain: 'Execution & Orchestration',
          summary: 'Dual-pane Live Work streams adaptive stages with document uploads, Gemini Live voice control, and multi-agent council synthesis.',
          guarantee: 'Supports Gemini, OpenAI, Anthropic, and offline local Ollama (127.0.0.1:11435) without silent cloud fallback.',
          scope: '43 Plugins · 6 Pipelines',
        },
        {
          domain: 'Commercial & CRM Operations',
          summary: 'GoHighLevel API v2 sub-account sync paired with Stripe Checkout, SHA-256 contract seals, Twilio/Resend dispatch, and background jobs.',
          guarantee: 'Every client engagement binds findings, deliverables, contracts, invoices, and recurring retainers inside one ledger.',
          scope: '36 GHL Endpoints · 5 Pillars',
        },
        {
          domain: 'Tenant Persistence & Backup',
          summary: 'Organization-isolated SQLite WAL database with FTS5 memory indexing, bcrypt + HttpOnly JWT sessions, and hashed API keys.',
          guarantee: 'Real-time Firestore cloud sync plus portable full-workspace JSON export and idempotent restore.',
          scope: 'SQLite WAL + Firestore Sync',
        },
      ],
    },
    common: {
      deleteBtn: 'Delete',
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
    themes: {
      label: 'ערכת נושא',
      'dark-breeze': 'בריזה כהה',
      'gold-port': 'נמל זהב',
      'neon-shade': 'צל ניאון',
    },
    nav: {
      work: 'מרחב עבודה חי',
      chat: 'שיחת AI',
      agents: 'סוכנים',
      tasks: 'משימות',
      council: 'מועצת סוכנים',
      memory: 'מאגר ידע',
      workflows: 'תהליכי עבודה',
      business: 'עסקים ו-CRM',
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
      googleSignInBtn: 'המשך עם Google (גיבוי וסנכרון בענן)',
      googleSigningInBtn: 'מתחבר לחשבון Google...',
      googleSyncHint:
        'התחברות עם Google מגבה אוטומטית את הסוכנים, התהליכים, מאגר הידע, הקבצים והשיחות שלך ל-Firestore.',
      orDivider: 'או התחברו עם דוא״ל וסיסמה',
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
      subtitle: 'משטח ביצוע פתוח בזמן אמת עם 43 תוספים מחוברים וחלוקת שיחה.',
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
      connectedPluginsHeading: '43 תוספי TypeScript מחוברים',
      attachedDocsHeading: 'מסמכים מצורפים',
      liveStagesHeading: 'ביצוע שלבי צינור בזמן אמת',
      stagePending: 'ממתין',
      stageRunning: 'רץ בשידור חי',
      stageCompleted: 'הושלם',
      stageFailed: 'נכשל',
      youLabel: 'אתם',
      assistantLabel: "ספקצ׳ר · צינור חי",
      focusPaneHint: 'לחצו על כל חלונית כדי לנתב אליה את שורת הצ׳אט התחתונה',
      savedChatsBtn: 'שיחות שמורות',
      noSavedChats: 'אין שיחות שמורות עדיין.',
      closeBtn: 'סגור',
      searchPluginsPlaceholder: 'חיפוש בין 43 תוספים לפי שם, מזהה או תחום...',
      allCategoriesLabel: 'כל הקטגוריות',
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
      editBtn: 'ערוך',
      saveChangesBtn: 'שמור שינויים',
      deleteBtn: 'מחק',
      cancelBtn: 'ביטול',
      savedNotice: 'הסוכן נשמר בהצלחה.',
      searchPluginsPlaceholder: 'סינון 43 תוספים...',
      allCategoriesLabel: 'כל הקטגוריות',
      clearPluginsBtn: 'נקה',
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
      savedNotice: 'המשימה נשמרה.',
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
      savedNotice: 'רשומת הידע נשמרה.',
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
      savedNotice: 'התהליך נשמר.',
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
      billingNote: 'חיוב וחשבוניות ARTEX פעילים מקומית (תומך ב-Stripe אופציונלי)',
      brandVoiceTitle: 'קול מותג והנחיות ארגוניות',
      brandVoiceDesc: 'מוזרק אוטומטית לכל שיחה וצינור עבודה בארגון.',
      brandVoicePlaceholder: 'לדוגמה: ענה בתמציתיות, ציין עובדות מאומתות בלבד ושמור על טון מקצועי.',
      brandVoiceSaveBtn: 'שמור הנחיות',
      brandVoiceSavingBtn: 'שומר...',
      brandVoiceSaved: 'הנחיות המותג נשמרו לארגון.',
      exportCsvBtn: 'ייצא CSV',
      exportJsonBtn: 'ייצא JSON',
      estTokensCol: 'אומדן טוקנים',
      copyKeyBtn: 'העתק מפתח',
      copiedKeyLabel: 'הועתק',
      taskBreakdownLabel: 'פילוח סטטוס משימות',
      cloudSyncTitle: 'סנכרון ענן וגיבוי סביבת העבודה',
      cloudSyncDesc:
        'סנכרון דו-כיווני ל-Firestore שומר את הסוכנים, התהליכים, מאגר הידע, המסמכים, השיחות, ה-CRM, החוזים והרשומות העסקיות גם לאחר אתחול שרת.',
      syncNowBtn: 'סנכרן ושמור תמונת מצב',
      syncingLabel: 'מסנכרן...',
      syncedLabel: 'מסונכרן בענן',
      notConnectedCloudLabel: 'Google Sync לא מקושר',
      connectGoogleBtn: 'חבר גיבוי Google',
      exportBackupBtn: 'הורד גיבוי מלא (.json)',
      importBackupBtn: 'שחזר מגיבוי (.json)',
      restoredNotice: 'גיבוי סביבת העבודה שוחזר בהצלחה.',
      connectedAsLabel: 'חשבון מסונכרן',
      offlineBackupHint:
        'חברו חשבון Google למעלה לסנכרון אוטומטי בענן, או ייצאו ושחזרו גיבוי JSON מלא בכל עת.',
      tasksLabel: 'משימות',
      chatsLabel: 'שיחות',
      docsLabel: 'מסמכים',
    },
    templates: {
      toggleBtn: 'תבניות חכמות',
      heading: 'תבניות פרודוקטיביות בלחיצה',
      items: [
        {
          id: 'email',
          label: 'טיוטת דוא״ל',
          prompt: 'נסח תשובת דוא״ל מקצועית וברורה בהתאם לקול המותג של הארגון. נקודות עיקריות:\n',
        },
        {
          id: 'meeting',
          label: 'סיכום פגישה',
          prompt: 'המר את סיכום הפגישה הבא להחלטות, בעלי משימות, סיכונים ופעולות המשך מתוארכות:\n\n',
        },
        {
          id: 'plan',
          label: 'תוכנית פרויקט',
          prompt: 'בנה תוכנית ביצוע רב-שלבית עם אבני דרך, תלויות ואחראים עבור:\n',
        },
        {
          id: 'summarize',
          label: 'תקציר מהיר',
          prompt: 'סכם את המסמך או הטקסט המצורף לנקודות מפתח תמציתיות, עובדות מאומתות ושאלות פתוחות:\n\n',
        },
        {
          id: 'sentiment',
          label: 'סנטימנט וכוונה',
          prompt: 'נתח סנטימנט, רמת דחיפות, כוונה עיקרית והמלצה להמשך טיפול עבור השיחה הבאה:\n\n',
        },
      ],
    },
    portal: {
      navFeatures: 'יכולות',
      navArchitecture: 'ארכיטקטורה',
      whyHeading: '01. מדוע ספקצ׳ר (ARTEX AI)',
      whySubtitle: 'סביבה אחודה המשלבת זיכרון הקשר, קול מותג ארגוני, תוספים מודולריים ובידוד דיירים.',
      whyItems: [
        {
          title: 'ניהול הקשר רב-תורי',
          impact: 'שומר על היסטוריית השיחה וזיכרון FTS5 ארגוני מסונכרנים לתשובות מדויקות.',
        },
        {
          title: 'קול מותג עקבי לכל צוות',
          impact: 'הגדירו הנחיות סגנון פעם אחת; כל מודל וצינור עבודה מאמץ אותן אוטומטית.',
        },
        {
          title: '43 תוספים מודולריים מחוברים',
          impact: 'שילוב מיפוי API, ביקורת קוד, SAST, בדיקת תלויות, פאזינג, CI/CD ודוחות.',
        },
        {
          title: 'תבניות פרודוקטיביות מיידיות',
          impact: 'טיוטות מייל, סיכומי פגישות, תוכניות עבודה וניתוח סנטימנט בלחיצה אחת.',
        },
        {
          title: 'פרטיות מלאה במסד מבודד',
          impact: 'כל השיחות, המסמכים, מפתחות ה-API ויומני הביקורת נשמרים בהפרדה ארגונית מלאה.',
        },
        {
          title: 'גמישות מול ספקי מודלים',
          impact: 'ניתוב בין Gemini, OpenAI, Anthropic או Ollama מקומי עם מעקב שימוש וטוקנים.',
        },
      ],
      featuresHeading: '02. מערך היכולות המלא',
      featuresSubtitle: 'מתוכנן לתזמור שיחות, הרצת צינורות תוספים, בקרה ארגונית וחיבור API.',
      featureCategories: [
        {
          num: '01',
          category: 'ליבת שיחה והקשר',
          items: [
            { name: 'ניהול הקשר מתמשך', desc: 'שמירת שיחות ומסמכים מצורפים במסד נתונים ארגוני.' },
            { name: 'ממשק וקול דו-לשוני', desc: 'תמיכה מלאה בעברית (RTL) ואנגלית כולל תמלול והקראה קולית.' },
            { name: 'כלי סוכן חיים בממשק', desc: 'פתיחת לשוניות, עריכת סוכנים, יצירת משימות וחיפוש זיכרון מתוך השיחה.' },
          ],
        },
        {
          num: '02',
          category: 'אוטומציה ונתונים',
          items: [
            { name: 'ארכיטקטורת תוספים', desc: '43 ספריות ביצוע מובנות הניתנות לשיוך לכל סוכן או צינור עבודה.' },
            { name: 'מועצת סוכנים ותהליכים', desc: 'התייעצות סדרתית בין 2–14 סוכנים והרצת תהליכים בני עד 30 שלבים.' },
            { name: 'ניתוח קבצים בזמן אמת', desc: 'טעינת קוד, לוגים, מפרטי YAML/JSON, PDF ותמונות ישירות למרחב העבודה.' },
          ],
        },
        {
          num: '03',
          category: 'אבטחה וממשל',
          items: [
            { name: 'הרשאות מבוססות תפקיד', desc: 'הפרדת הרשאות בין בעלים/מנהל לבין חברי צוות בשינויי תצורה ומפתחות.' },
            { name: 'אימות והצפנה מחמירים', desc: 'סיסמאות bcrypt, מפתחות SHA-256 ועוגיות סשן מאובטחות HttpOnly.' },
            { name: 'יומן ביקורת וייצוא', desc: 'תיעוד כל פעולה עם אפשרות ייצוא מיידית ל-CSV ול-JSON.' },
          ],
        },
        {
          num: '04',
          category: 'חוויית מפתח ועיצוב',
          items: [
            { name: 'ממשק REST /api/v1/*', desc: 'הפעלה אוטומטית מקצה לקצה באמצעות מפתחות API ארגוניים מסוג artex_.' },
            { name: 'מנוע ערכות נושא', desc: 'מעבר מיידי בין Dark Breeze, Gold Port ו-Neon Shade.' },
            { name: 'אנליטיקת טוקנים ועלויות', desc: 'מעקב בקשות, תווים ואומדן טוקנים לפי ספק ומודל.' },
          ],
        },
      ],
      architectureHeading: '03. ארכיטקטורה מאומתת בפועל',
      architectureSubtitle: 'מנועי זמן אמת, מחזורי חיוב והגנת נתונים המחוברים ישירות לסביבת העבודה.',
      architectureCards: [
        {
          domain: 'הרצה ותזמור סוכנים',
          summary: 'מרחב Live Work כפול-חלוניות עם הזרמת שלבים, קלט מסמכים, שליטה קולית ומועצת סוכנים סדרתית.',
          guarantee: 'תמיכה ב-Gemini, OpenAI, Anthropic ו-Ollama מקומי אופליין (127.0.0.1:11435) ללא זליגה לענן.',
          scope: '43 תוספים · 6 צינורות',
        },
        {
          domain: 'תפעול עסקי ו-CRM',
          summary: 'סנכרון GoHighLevel API v2, תשלומי Stripe, חתימת חוזים SHA-256, דיוור Twilio/Resend ותזמון משימות.',
          guarantee: 'כל התקשרות לקוח מחברת ממצאים, דוחות, הסכמים, חשבוניות וריטיינרים באותו יומן.',
          scope: '36 נקודות GHL · 5 עמודים',
        },
        {
          domain: 'התמדה, בידוד וגיבוי',
          summary: 'מסד SQLite WAL מבודד לכל ארגון עם חיפוש FTS5, סשנים מוצפנים ומפתחות API מגובבים.',
          guarantee: 'סנכרון ענן בזמן אמת ב-Firestore לצד ייצוא ושחזור JSON מלא בכל עת.',
          scope: 'SQLite WAL + Firestore Sync',
        },
      ],
    },
    common: {
      deleteBtn: 'מחק',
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
