import { PLUGINS, PLUGIN_IDS, PluginCategory, PluginId } from './plugins';

export type SecureStackBundleId = 'starter' | 'growth' | 'enterprise';

export interface SecureStackPluginCommercial {
  id: PluginId;
  name: string;
  category: PluginCategory;
  categoryLabel: string;
  bundleTier: SecureStackBundleId;
  annualPrice: 30 | 45 | 70;
  valueHeadline: string;
}

export interface SecureStackBundleSpec {
  id: SecureStackBundleId;
  name: string;
  audience: string;
  annualPrice: number;
  pluginCountLabel: string;
  pluginIds: PluginId[];
  highlights: string[];
}

export interface WhiteLabelPalette {
  id: 1 | 2 | 3;
  name: string;
  description: string;
  primary: string;
  primaryHover: string;
  secondary: string;
  accent: string;
  bg: string;
  text: string;
}

export interface WhiteLabelStorefrontConfig {
  companyName: string;
  checkoutUrl: string;
  iconUrl: string;
  paletteId: 1 | 2 | 3;
  showAddOnCart: boolean;
}

export const STARTER_PLUGIN_IDS: PluginId[] = [
  'api-recon',
  'api-security',
  'bbot-recon',
  'codeaudit',
  'ssh-inspector',
  'graphql-schema-analyzer',
  'websocket-dedunder',
  'live-threat-map',
  'impact-score-forecast',
  'automated-remediation-planner',
];

export const GROWTH_ADDITIONAL_IDS: PluginId[] = [
  'ghidra',
  'patch-diff',
  'dynamic-api-fuzzer',
  'client-side-xss-patcher',
  'container-runtime-hardening',
  'cloudflare-worker-auditor',
  'policy-encoder',
  'compliance-reporter',
  'data-masking-scanner',
  'secrets-hygiene-analyser',
  'k8s-hardening-evaluator',
  'vpc-flow-log-miner',
  'tls-ticket-responder',
  'obsolete-protocol-ripper',
  'static-header-checker',
];

export const ENTERPRISE_ADDITIONAL_IDS: PluginId[] = PLUGIN_IDS.filter(
  (id) => !STARTER_PLUGIN_IDS.includes(id) && !GROWTH_ADDITIONAL_IDS.includes(id)
);

const COMMERCIAL_META: Record<
  PluginId,
  {
    categoryLabel: string;
    annualPrice: 30 | 45 | 70;
    valueHeadline: string;
  }
> = {
  'api-recon': {
    categoryLabel: 'Recon',
    annualPrice: 30,
    valueHeadline: 'Full visibility for external APIs, SPA routes & parameter schemas',
  },
  'api-security': {
    categoryLabel: 'API Policy',
    annualPrice: 30,
    valueHeadline: 'OWASP API BOLA/BFLA, JWT/OAuth & SSRF verification baseline',
  },
  'bbot-recon': {
    categoryLabel: 'Recon',
    annualPrice: 30,
    valueHeadline: 'Recursive subdomain, ASN/IP & domain-takeover surface discovery',
  },
  codeaudit: {
    categoryLabel: 'Static Audit',
    annualPrice: 45,
    valueHeadline: 'Attacker-first forward source trace with 3-gate exploit proof',
  },
  ghidra: {
    categoryLabel: 'Binary RE',
    annualPrice: 70,
    valueHeadline: 'Headless ELF/PE/Mach-O decompilation and attack-surface ranking',
  },
  'patch-diff': {
    categoryLabel: 'Binary RE',
    annualPrice: 70,
    valueHeadline: 'N-day root-cause diffing and guard recovery across releases',
  },
  'playwright-cli': {
    categoryLabel: 'Automation',
    annualPrice: 45,
    valueHeadline: 'Deterministic DOM snapshots, auth-flow scripting & trace capture',
  },
  rea: {
    categoryLabel: 'Binary RE',
    annualPrice: 70,
    valueHeadline: 'Read-only inspection of APKs, IPAs, WASM, ZIPs & compiled bundles',
  },
  scopesentry: {
    categoryLabel: 'Automation',
    annualPrice: 45,
    valueHeadline: 'Two-stage project asset orchestration and indexed DSL triage',
  },
  'third-party-code-review': {
    categoryLabel: 'Governance',
    annualPrice: 45,
    valueHeadline: 'SHA-256 blocklist screening & outbound network destination audit',
  },
  'active-network-suggester': {
    categoryLabel: 'Recon',
    annualPrice: 30,
    valueHeadline: 'DNS & CT log correlation to surface unindexed hostnames safely',
  },
  'passive-asr-awareness': {
    categoryLabel: 'Recon',
    annualPrice: 30,
    valueHeadline: 'Zero-touch passive TLS cert, SAN & threat-intel surface awareness',
  },
  'serverless-recon': {
    categoryLabel: 'Cloud Recon',
    annualPrice: 45,
    valueHeadline: 'FaaS trigger inventory, IAM role scoping & public URL auditing',
  },
  'weak-iam-chainer': {
    categoryLabel: 'IAM Policy',
    annualPrice: 70,
    valueHeadline: 'Cross-resource privilege-escalation chains & least-privilege diffs',
  },
  'graphql-schema-analyzer': {
    categoryLabel: 'API Policy',
    annualPrice: 30,
    valueHeadline: 'Schema introspection check, query depth limits & resolver auth audit',
  },
  'websocket-dedunder': {
    categoryLabel: 'API Policy',
    annualPrice: 30,
    valueHeadline: 'WebSocket handshake Origin/CSWSH checks & frame bounds auditing',
  },
  'odata-units': {
    categoryLabel: 'API Policy',
    annualPrice: 30,
    valueHeadline: 'OData $filter/$expand allowlist & pagination enforcement checks',
  },
  'ssh-inspector': {
    categoryLabel: 'Infrastructure',
    annualPrice: 45,
    valueHeadline: 'sshd_config cipher/KEX hardening & key-only login enforcement',
  },
  'multi-lang-static-analyzer': {
    categoryLabel: 'Static Audit',
    annualPrice: 45,
    valueHeadline: 'Polyglot C/C++/Go/Rust/Java/TS SAST rules with SARIF output',
  },
  'database-credentials-leak': {
    categoryLabel: 'Static Audit',
    annualPrice: 45,
    valueHeadline: 'Entropy & DSN leak detection across repositories and commits',
  },
  'binary-package-integrity': {
    categoryLabel: 'Supply Chain',
    annualPrice: 45,
    valueHeadline: 'SHA-256, Sigstore/PGP attestation & SBOM drift verification',
  },
  'dependency-2fa-validator': {
    categoryLabel: 'Supply Chain',
    annualPrice: 45,
    valueHeadline: 'npm/PyPI maintainer 2FA posture, lockfile pinning & typosquat check',
  },
  'ssl-tls-best-practice': {
    categoryLabel: 'Hardening',
    annualPrice: 45,
    valueHeadline: 'TLS 1.2/1.3 AEAD ciphers, HSTS preload & certificate lifecycle review',
  },
  'cloud-storage-bucket-analyser': {
    categoryLabel: 'Cloud Recon',
    annualPrice: 45,
    valueHeadline: 'GCS/S3/Azure public ACL prevention, KMS encryption & CORS audit',
  },
  'dynamic-api-fuzzer': {
    categoryLabel: 'Dynamic Test',
    annualPrice: 45,
    valueHeadline: 'OpenAPI schema fuzzing for boundary, coercion & 5xx crash triage',
  },
  'client-side-xss-patcher': {
    categoryLabel: 'Static Audit',
    annualPrice: 45,
    valueHeadline: 'DOM-XSS sink detection with framework-safe binding & CSP patches',
  },
  'container-runtime-hardening': {
    categoryLabel: 'Hardening',
    annualPrice: 45,
    valueHeadline: 'Non-root Dockerfile checks, capability drops & seccomp profiles',
  },
  'cloudflare-worker-auditor': {
    categoryLabel: 'Edge Recon',
    annualPrice: 45,
    valueHeadline: 'Edge Workers KV/D1/R2 binding hygiene & SSRF fetch path tracing',
  },
  'policy-encoder': {
    categoryLabel: 'Compliance',
    annualPrice: 45,
    valueHeadline: 'Compiles natural-language security policies into OPA Rego & Rules',
  },
  'incident-response-orchestrator': {
    categoryLabel: 'Incident',
    annualPrice: 70,
    valueHeadline: 'Full-stack IR containment runbooks, blast-radius & forensic steps',
  },
  'compliance-reporter': {
    categoryLabel: 'Compliance',
    annualPrice: 45,
    valueHeadline: 'Automated SOC 2, ISO 27001, HIPAA & OWASP ASVS evidence packs',
  },
  'data-masking-scanner': {
    categoryLabel: 'Compliance',
    annualPrice: 45,
    valueHeadline: 'PII/PHI/PCI exposure detection across logs, DTOs & API payloads',
  },
  'secrets-hygiene-analyser': {
    categoryLabel: 'Compliance',
    annualPrice: 45,
    valueHeadline: 'API key scope minimization, rotation cadence & secret boundaries',
  },
  'k8s-hardening-evaluator': {
    categoryLabel: 'Hardening',
    annualPrice: 45,
    valueHeadline: 'Kubernetes PSS Restricted, RBAC & default-deny NetworkPolicies',
  },
  'vpc-flow-log-miner': {
    categoryLabel: 'Recon',
    annualPrice: 45,
    valueHeadline: 'VPC lateral-movement & anomalous egress port pattern analytics',
  },
  'tls-ticket-responder': {
    categoryLabel: 'Compliance',
    annualPrice: 45,
    valueHeadline: 'Expiry escalation triage & zero-downtime session ticket rotation',
  },
  'obsolete-protocol-ripper': {
    categoryLabel: 'Hardening',
    annualPrice: 45,
    valueHeadline: 'Identifies cleartext FTP/Telnet/SMBv1/SSLv3 & drafts cutover plans',
  },
  'static-header-checker': {
    categoryLabel: 'Static Audit',
    annualPrice: 45,
    valueHeadline: 'HTTP security header matrix & strict credentialed CORS auditing',
  },
  'pipeline-gatekeeper': {
    categoryLabel: 'CI/CD Gate',
    annualPrice: 45,
    valueHeadline: 'CI/CD severity release gates, pinned actions & SBOM sign-off',
  },
  'chaos-injection-engine': {
    categoryLabel: 'Resilience',
    annualPrice: 70,
    valueHeadline: 'Controlled fault injection experiments with automated abort triggers',
  },
  'live-threat-map': {
    categoryLabel: 'Threat Intel',
    annualPrice: 70,
    valueHeadline: 'Real-time surface topology & exposure hotspot correlation map',
  },
  'impact-score-forecast': {
    categoryLabel: 'Threat Intel',
    annualPrice: 45,
    valueHeadline: 'Reachability-weighted CVSS/EPSS blast-radius risk forecasting',
  },
  'automated-remediation-planner': {
    categoryLabel: 'Remediation',
    annualPrice: 70,
    valueHeadline: 'Sequenced fix sprint plans, patch diffs & regression test specs',
  },
};

export const SECURE_STACK_BUNDLES: SecureStackBundleSpec[] = [
  {
    id: 'starter',
    name: 'Starter Bundle',
    audience: 'For core application teams · 10 Core Plugins',
    annualPrice: 749,
    pluginCountLabel: '10 core plugins',
    pluginIds: [...STARTER_PLUGIN_IDS],
    highlights: [
      'Organization-wide flat annual quote (no per-seat fees)',
      'API Recon, Code Audit, SSH, GraphQL & Remediation Planner',
      '30-day money-back guarantee & SSO included',
    ],
  },
  {
    id: 'growth',
    name: 'Growth Bundle',
    audience: 'For scaling security teams · 25 Mid-Grade Plugins',
    annualPrice: 1499,
    pluginCountLabel: '25 plugins total',
    pluginIds: [...STARTER_PLUGIN_IDS, ...GROWTH_ADDITIONAL_IDS],
    highlights: [
      'Everything in Starter plus 15 Static, Dynamic & Compliance modules',
      'Includes Ghidra, Patch Diff, K8s Hardening & SOC-2/HIPAA Reporting',
      'Flat organization license + enterprise SLA',
    ],
  },
  {
    id: 'enterprise',
    name: 'Enterprise Bundle',
    audience: 'For security-first organizations · Complete Suite',
    annualPrice: 2999,
    pluginCountLabel: `All ${PLUGIN_IDS.length} plugins`,
    pluginIds: [...PLUGIN_IDS],
    highlights: [
      `Complete ${PLUGIN_IDS.length}-plugin suite including IAM chaining, IR & Chaos`,
      'Includes CI/CD Pipeline Gatekeeper, REA & Supply-Chain Integrity',
      '24/7 priority SLA, SSO & zero per-user fees',
    ],
  },
];

export const SECURE_STACK_PLUGINS: SecureStackPluginCommercial[] = PLUGIN_IDS.map((id) => {
  const def = PLUGINS[id];
  const meta = COMMERCIAL_META[id];
  const bundleTier: SecureStackBundleId = STARTER_PLUGIN_IDS.includes(id)
    ? 'starter'
    : GROWTH_ADDITIONAL_IDS.includes(id)
      ? 'growth'
      : 'enterprise';

  return {
    id,
    name: def.nameEn,
    category: def.category,
    categoryLabel: meta.categoryLabel,
    bundleTier,
    annualPrice: meta.annualPrice,
    valueHeadline: meta.valueHeadline,
  };
});

export const WHITE_LABEL_PALETTES: WhiteLabelPalette[] = [
  {
    id: 1,
    name: 'Corporate Blue',
    description: 'High-trust enterprise cyan-blue palette for B2B security portals',
    primary: '#2d78d6',
    primaryHover: '#256bb1',
    secondary: '#f3f5f9',
    accent: '#38c172',
    bg: '#ffffff',
    text: '#222222',
  },
  {
    id: 2,
    name: 'Energetic Orange',
    description: 'High-visibility amber-orange conversion palette for agency partners',
    primary: '#ff9800',
    primaryHover: '#e65100',
    secondary: '#fff3e0',
    accent: '#f57c00',
    bg: '#ffffff',
    text: '#222222',
  },
  {
    id: 3,
    name: 'Modern Purple',
    description: 'Executive violet palette tailored for advisory & managed services',
    primary: '#7e57c2',
    primaryHover: '#5e35b1',
    secondary: '#f3e6ff',
    accent: '#6a47c1',
    bg: '#ffffff',
    text: '#222222',
  },
];

export const DEFAULT_WHITE_LABEL_CONFIG: WhiteLabelStorefrontConfig = {
  companyName: 'ARTEX Security Partners',
  checkoutUrl: '/#checkout',
  iconUrl: '',
  paletteId: 1,
  showAddOnCart: true,
};

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeSafeUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '#checkout';
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // Reject unsafe schemes cleanly
  }
  return '#checkout';
}

export function buildWhiteLabelStorefrontHtml(config: WhiteLabelStorefrontConfig): string {
  const company = escapeHtml(config.companyName.trim() || 'Secure-Stack Partner');
  const checkoutUrl = escapeHtml(sanitizeSafeUrl(config.checkoutUrl));
  const iconTag = config.iconUrl.trim()
    ? `<link rel="icon" href="${escapeHtml(sanitizeSafeUrl(config.iconUrl))}">`
    : '';
  const initialPalette =
    WHITE_LABEL_PALETTES.find((p) => p.id === config.paletteId) || WHITE_LABEL_PALETTES[0];

  const bundleCardsHtml = SECURE_STACK_BUNDLES.map((b) => {
    const listText = b.pluginIds.join(', ');
    return `
      <div class="tier">
        <div class="tier-head">
          <div>
            <h3>${escapeHtml(b.name)} – ${escapeHtml(b.pluginCountLabel)}</h3>
            <p class="muted">${escapeHtml(b.audience)}</p>
          </div>
          <p class="price">$${b.annualPrice.toLocaleString()} / yr</p>
        </div>
        <p class="roster">${escapeHtml(listText)}</p>
        <button class="btn" type="button" data-bundle="${escapeHtml(b.id)}" data-price="${b.annualPrice}">
          Select ${escapeHtml(b.name)}
        </button>
      </div>`;
  }).join('\n');

  const matrixRowsHtml = SECURE_STACK_PLUGINS.map(
    (p) => `
        <tr>
          <td class="mono">${escapeHtml(p.id)}</td>
          <td>${escapeHtml(p.categoryLabel)}</td>
          <td class="left">${escapeHtml(p.valueHeadline)}</td>
          <td class="capitalize">${escapeHtml(p.bundleTier)}</td>
          <td class="mono">$${p.annualPrice}</td>
        </tr>`
  ).join('\n');

  const addOnItemsJson = JSON.stringify(
    SECURE_STACK_PLUGINS.map((p) => ({
      id: p.id,
      name: p.name,
      price: p.annualPrice,
    }))
  );

  const palettesJson = JSON.stringify(
    Object.fromEntries(WHITE_LABEL_PALETTES.map((p) => [p.id, p]))
  );

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${company} · Secure-Stack – All-In-One Security Platform</title>
${iconTag}
<style>
  :root {
    --theme-style: ${initialPalette.id};
    --primary: ${initialPalette.primary};
    --primary-h: ${initialPalette.primaryHover};
    --secondary: ${initialPalette.secondary};
    --accent: ${initialPalette.accent};
    --bg: ${initialPalette.bg};
    --text: ${initialPalette.text};
    --max-width: 1020px;
    --border: 1px solid #d9e0ea;
    --radius: 8px;
  }
  * { box-sizing: border-box; }
  body { font-family: "Plus Jakarta Sans", Arial, Helvetica, sans-serif; margin: 0; padding: 0; background: var(--secondary); color: var(--text); line-height: 1.55; }
  .container { max-width: var(--max-width); margin: 28px auto; padding: 32px; background: var(--bg); border: var(--border); border-radius: var(--radius); }
  .topbar { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 16px; border-bottom: var(--border); padding-bottom: 16px; margin-bottom: 28px; }
  .brand { font-weight: 700; font-size: 1.1rem; color: var(--text); }
  .palette-bar { display: flex; gap: 8px; flex-wrap: wrap; }
  .palette-btn { border: var(--border); background: var(--bg); color: var(--text); padding: 6px 12px; border-radius: 6px; font-size: 0.82rem; cursor: pointer; font-weight: 600; }
  .palette-btn[data-active="true"] { background: var(--primary); color: #ffffff; border-color: var(--primary); }
  h1 { font-size: 2rem; margin: 0 0 10px 0; color: var(--text); }
  h2 { font-size: 1.35rem; margin: 0 0 14px 0; padding-bottom: 8px; border-bottom: var(--border); color: var(--text); }
  h3 { font-size: 1.05rem; margin: 0 0 4px 0; color: var(--text); }
  p { margin: 0 0 12px 0; }
  .muted { color: #526071; font-size: 0.9rem; }
  .section { margin-bottom: 36px; }
  .features { margin: 0; padding-left: 20px; }
  .features li { margin-bottom: 6px; }
  .tier { border: var(--border); border-radius: var(--radius); padding: 18px; margin-bottom: 16px; background: var(--bg); }
  .tier-head { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: 12px; margin-bottom: 8px; }
  .price { font-size: 1.35rem; font-weight: 700; color: var(--primary); font-variant-numeric: tabular-nums; margin: 0; }
  .roster { font-size: 0.85rem; color: #4a5568; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
  .btn { display: inline-block; background: var(--primary); color: #ffffff; border: none; padding: 10px 18px; border-radius: 6px; cursor: pointer; font-weight: 600; font-size: 0.9rem; }
  .btn:hover { background: var(--primary-h); }
  .table-wrap { overflow-x: auto; }
  table { width: 100%; border-collapse: collapse; font-size: 0.88rem; }
  th, td { padding: 10px 10px; border: var(--border); text-align: center; }
  th { background: var(--secondary); font-weight: 700; color: var(--text); }
  td.left { text-align: left; }
  td.mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-variant-numeric: tabular-nums; }
  td.capitalize { text-transform: capitalize; }
  #cart-w { margin-top: 24px; background: var(--secondary); border: var(--border); padding: 18px; border-radius: var(--radius); }
  #addOnList { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 8px; max-height: 240px; overflow-y: auto; margin: 12px 0; }
  .addon-item { display: flex; align-items: center; gap: 8px; font-size: 0.84rem; background: var(--bg); padding: 6px 10px; border: var(--border); border-radius: 6px; }
</style>
</head>
<body>
<div class="container">
  <header class="topbar">
    <div class="brand">${company}</div>
    <div class="palette-bar">
      <button type="button" class="palette-btn" data-palette="1">1 · Corporate Blue</button>
      <button type="button" class="palette-btn" data-palette="2">2 · Energetic Orange</button>
      <button type="button" class="palette-btn" data-palette="3">3 · Modern Purple</button>
    </div>
  </header>

  <section class="section">
    <h1>Secure-Stack – All-In-One Security Platform</h1>
    <p class="muted">Everything you need to discover, analyze, harden, and continuously protect your application stack. Flat organization pricing with 30-day guarantee, 24/7 SLA, and SSO.</p>
    <ul class="features">
      <li>Vulnerability Discovery &amp; Attack-Surface Reconnaissance</li>
      <li>Static, Dynamic &amp; Binary Reverse-Engineering Pipelines</li>
      <li>SOC-2 / ISO-27001 / HIPAA Policy &amp; Compliance Validation</li>
      <li>Incident Response Orchestration &amp; Automated Remediation</li>
      <li>Real-Time Threat Topology &amp; Impact Risk Forecasting</li>
    </ul>
  </section>

  <section class="section">
    <h2>Pricing by Value Tier (Flat Org License · No Per-User Fees)</h2>
    ${bundleCardsHtml}
  </section>

  <section class="section">
    <h2>All ${SECURE_STACK_PLUGINS.length} Security Plugins – Annual Value &amp; Price</h2>
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Plugin ID</th>
            <th>Category</th>
            <th>Commercial Value</th>
            <th>Bundle</th>
            <th>Annual Price</th>
          </tr>
        </thead>
        <tbody>
          ${matrixRowsHtml}
        </tbody>
      </table>
    </div>
  </section>

  ${
    config.showAddOnCart
      ? `<section id="cart-w">
    <h3>Custom Plugin Add-on Quote Builder</h3>
    <p class="muted">Select discrete add-on modules alongside any bundle or standalone quote:</p>
    <div id="addOnList"></div>
    <p id="cartTotal" style="font-weight:700;font-variant-numeric:tabular-nums;">Selected Bundle: None · Add-ons: 0 ($0)</p>
    <button id="addToCartBtn" class="btn" type="button">Proceed to Checkout</button>
  </section>`
      : `<section class="section">
    <button id="purchaseBtn" class="btn" type="button">Get Started – Request Annual License</button>
  </section>`
  }
</div>

<script>
const themeMap = ${palettesJson};
const checkoutBase = ${JSON.stringify(checkoutUrl)};
const addOnPlugins = ${addOnItemsJson};

function applyPalette(id) {
  const p = themeMap[id] || themeMap[1];
  const root = document.documentElement;
  root.style.setProperty('--theme-style', String(p.id));
  root.style.setProperty('--primary', p.primary);
  root.style.setProperty('--primary-h', p.primaryHover);
  root.style.setProperty('--secondary', p.secondary);
  root.style.setProperty('--accent', p.accent);
  root.style.setProperty('--bg', p.bg);
  root.style.setProperty('--text', p.text);
  document.querySelectorAll('.palette-btn').forEach(function(btn) {
    btn.setAttribute('data-active', btn.getAttribute('data-palette') === String(p.id) ? 'true' : 'false');
  });
}

document.querySelectorAll('.palette-btn').forEach(function(btn) {
  btn.addEventListener('click', function() {
    applyPalette(Number(btn.getAttribute('data-palette')) || 1);
  });
});
applyPalette(${initialPalette.id});

let selectedBundle = null;
const cart = {};

function updateSummary() {
  const totalEl = document.getElementById('cartTotal');
  if (!totalEl) return;
  const addonEntries = Object.entries(cart);
  const addonSum = addonEntries.reduce(function(acc, pair) { return acc + pair[1]; }, 0);
  const bundlePrice = selectedBundle ? selectedBundle.price : 0;
  const grand = bundlePrice + addonSum;
  totalEl.textContent = 'Bundle: ' + (selectedBundle ? selectedBundle.id + ' ($' + bundlePrice + '/yr)' : 'None') +
    ' · Add-ons: ' + addonEntries.length + ' ($' + addonSum + ') · Total: $' + grand + '/yr';
}

document.querySelectorAll('[data-bundle]').forEach(function(btn) {
  btn.addEventListener('click', function() {
    selectedBundle = {
      id: btn.getAttribute('data-bundle'),
      price: Number(btn.getAttribute('data-price')) || 0
    };
    updateSummary();
    const cartEl = document.getElementById('cart-w');
    if (cartEl) cartEl.scrollIntoView({ behavior: 'smooth' });
  });
});

const listEl = document.getElementById('addOnList');
if (listEl) {
  addOnPlugins.forEach(function(p) {
    const label = document.createElement('label');
    label.className = 'addon-item';
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.value = p.id;
    cb.addEventListener('change', function() {
      if (cb.checked) cart[p.id] = p.price;
      else delete cart[p.id];
      updateSummary();
    });
    const text = document.createElement('span');
    text.textContent = p.id + ' – $' + p.price + '/yr';
    label.appendChild(cb);
    label.appendChild(text);
    listEl.appendChild(label);
  });
}

function goCheckout() {
  const params = new URLSearchParams();
  if (selectedBundle) params.set('bundle', selectedBundle.id);
  const addons = Object.keys(cart);
  if (addons.length) params.set('addons', addons.join(','));
  const sep = checkoutBase.indexOf('?') >= 0 ? '&' : '?';
  const query = params.toString();
  window.location.href = query ? checkoutBase + sep + query : checkoutBase;
}

const addToCartBtn = document.getElementById('addToCartBtn');
if (addToCartBtn) addToCartBtn.addEventListener('click', goCheckout);
const purchaseBtn = document.getElementById('purchaseBtn');
if (purchaseBtn) purchaseBtn.addEventListener('click', goCheckout);
updateSummary();
</script>
</body>
</html>`;
}
