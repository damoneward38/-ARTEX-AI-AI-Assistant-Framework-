import type { PlanId } from '../i18n/translations';
import { PLUGIN_IDS, type PluginId } from './plugins';
import {
  SECURE_STACK_BUNDLES,
  SECURE_STACK_PLUGINS,
  type SecureStackBundleId,
} from './secureStackCatalog';

export type WorkspaceFeatureKey =
  | 'live-work-plugins'
  | 'council'
  | 'workflows'
  | 'business-hub'
  | 'api-keys-audit'
  | 'white-label-export';

export type PaywallItemType = 'plan' | 'bundle' | 'plugin' | 'feature' | 'addon';

export interface PaywallCheckoutItemInput {
  type: PaywallItemType;
  id: string;
}

export interface StandaloneFeatureSku {
  id: WorkspaceFeatureKey;
  title: string;
  price: number;
  billingLabel: string;
  description: string;
  includedInPlans: PlanId[];
  includedInBundles: SecureStackBundleId[];
}

export interface PlanPricingSku {
  id: Exclude<PlanId, 'free'>;
  name: string;
  price: number;
  billingLabel: string;
  seatSummary: string;
  pluginTierIncluded: SecureStackBundleId | 'none';
  description: string;
}

export interface SlaAddonSku {
  id: 'sla-standard' | 'sla-dedicated';
  name: string;
  price: number;
  billingLabel: string;
  description: string;
}

export const PLAN_PRICING_SKUS: PlanPricingSku[] = [
  {
    id: 'core-essential',
    name: 'Essentials',
    price: 129,
    billingLabel: '/mo',
    seatSummary: '1–50 seats',
    pluginTierIncluded: 'starter',
    description: 'AI chat, tasks, knowledge base, Business Hub & 10 core security plugins.',
  },
  {
    id: 'core-integrations',
    name: 'Integrations',
    price: 179,
    billingLabel: '/mo',
    seatSummary: '51–200 seats',
    pluginTierIncluded: 'growth',
    description: 'Agent Council, 2–30 step Workflows, API Keys & 25 mid-grade plugins.',
  },
  {
    id: 'core-enterprise',
    name: 'Enterprise',
    price: 229,
    billingLabel: '/mo',
    seatSummary: '201+ seats',
    pluginTierIncluded: 'enterprise',
    description: 'All 43 plugins, 99.95% SLA hooks, audit log export & White-Label kit.',
  },
  {
    id: 'api-only',
    name: 'API-Only Engine',
    price: 12,
    billingLabel: '/1k req',
    seatSummary: 'Zero UI API metering',
    pluginTierIncluded: 'starter',
    description: 'Programmatic orchestration, council synthesis & FTS5 memory endpoints.',
  },
  {
    id: 'white-label',
    name: 'White-Label (Brand-Own)',
    price: 499,
    billingLabel: ' setup + $179/mo',
    seatSummary: 'Custom brand & reseller',
    pluginTierIncluded: 'growth',
    description: 'Custom domain, standalone partner storefront export, bilingual UI & 25 plugins.',
  },
];

export const SLA_ADDON_SKUS: SlaAddonSku[] = [
  {
    id: 'sla-standard',
    name: 'Standard SLA Add-on',
    price: 50,
    billingLabel: '/mo',
    description: '99.95% uptime SLA commitment & priority email response.',
  },
  {
    id: 'sla-dedicated',
    name: 'Dedicated SLA & Account Manager',
    price: 120,
    billingLabel: '/mo',
    description: '99.99% uptime guarantee, priority routing & compliance advisory.',
  },
];

export const STANDALONE_FEATURE_SKUS: StandaloneFeatureSku[] = [
  {
    id: 'live-work-plugins',
    title: 'Live Work Security Pipeline Runner',
    price: 49,
    billingLabel: '/mo',
    description: 'Execute multi-stage security & architecture plugin pipelines inside Live Work.',
    includedInPlans: ['core-essential', 'core-integrations', 'core-enterprise', 'white-label', 'api-only'],
    includedInBundles: ['starter', 'growth', 'enterprise'],
  },
  {
    id: 'council',
    title: 'Multi-Agent Council',
    price: 49,
    billingLabel: '/mo',
    description: 'Sequential multi-specialist consultation with conflict analysis & synthesis.',
    includedInPlans: ['core-integrations', 'core-enterprise', 'white-label'],
    includedInBundles: ['growth', 'enterprise'],
  },
  {
    id: 'workflows',
    title: 'Automated 2–30 Step Workflows',
    price: 49,
    billingLabel: '/mo',
    description: 'Chain agents, memory & remediation actions into repeatable automated runs.',
    includedInPlans: ['core-integrations', 'core-enterprise', 'white-label'],
    includedInBundles: ['growth', 'enterprise'],
  },
  {
    id: 'business-hub',
    title: 'Business Hub & Compliance Vault',
    price: 79,
    billingLabel: '/mo',
    description: 'Native CRM, pipelines, findings vault, invoices, contracts & scheduler.',
    includedInPlans: ['core-essential', 'core-integrations', 'core-enterprise', 'white-label'],
    includedInBundles: ['starter', 'growth', 'enterprise'],
  },
  {
    id: 'api-keys-audit',
    title: 'API Key Management & Audit Export',
    price: 39,
    billingLabel: '/mo',
    description: 'Issue tenant API keys and export organization security & billing audit logs.',
    includedInPlans: ['core-integrations', 'core-enterprise', 'api-only', 'white-label'],
    includedInBundles: ['growth', 'enterprise'],
  },
  {
    id: 'white-label-export',
    title: 'White-Label Partner Storefront Export',
    price: 499,
    billingLabel: ' one-time',
    description: 'Download & copy complete standalone branded HTML storefront with 43 plugins.',
    includedInPlans: ['white-label', 'core-enterprise'],
    includedInBundles: ['enterprise'],
  },
];

export interface EntitlementRecord {
  id: string;
  itemType: PaywallItemType;
  itemId: string;
  amount: number;
  invoiceId: string;
  grantedAt: string;
}

export interface OrgEntitlementSummary {
  plan: PlanId;
  isPaid: boolean;
  isPlatformAdmin?: boolean;
  unlockedFeatures: WorkspaceFeatureKey[];
  unlockedPlugins: PluginId[];
  unlockedBundles: SecureStackBundleId[];
  unlockedPluginCount: number;
  totalPluginCount: number;
  activePlanPriceLabel: string;
  paidInvoicesCount: number;
  paidRevenueTotal: number;
  activeEntitlements: EntitlementRecord[];
}

export interface WorkspaceCountsSnapshot {
  work: number;
  chat: number;
  agents: number;
  tasks: number;
  council: number;
  memory: number;
  workflows: number;
  business: number;
  pricing: number;
  admin: number;
  spectacle: number;
  unlockedPluginCount: number;
  totalPluginCount: number;
  paidRevenueTotal: number;
  plan: PlanId;
  isPlatformAdmin?: boolean;
  activePlanPriceLabel: string;
  unlockedFeatures: WorkspaceFeatureKey[];
  unlockedPlugins: PluginId[];
}

export function getPlanDisplayPrice(plan: PlanId, unlockedBundles: SecureStackBundleId[]): string {
  if (plan === 'core-enterprise' || unlockedBundles.includes('enterprise')) return '$229/mo';
  if (plan === 'white-label') return '$499+$179/mo';
  if (plan === 'core-integrations' || unlockedBundles.includes('growth')) return '$179/mo';
  if (plan === 'core-essential' || unlockedBundles.includes('starter')) return '$129/mo';
  if (plan === 'api-only') return '$12/1k req';
  return '$0 Free';
}

export function computeUnlockedState(
  plan: PlanId,
  entitlements: EntitlementRecord[]
): {
  unlockedFeatures: WorkspaceFeatureKey[];
  unlockedPlugins: PluginId[];
  unlockedBundles: SecureStackBundleId[];
  isPaid: boolean;
} {
  const bundleSet = new Set<SecureStackBundleId>();
  const featureSet = new Set<WorkspaceFeatureKey>();
  const pluginSet = new Set<PluginId>();

  const validPluginIds = new Set<string>(PLUGIN_IDS);

  for (const ent of entitlements) {
    if (ent.itemType === 'bundle') {
      if (ent.itemId === 'starter' || ent.itemId === 'growth' || ent.itemId === 'enterprise') {
        bundleSet.add(ent.itemId);
      }
    } else if (ent.itemType === 'plugin' && validPluginIds.has(ent.itemId)) {
      pluginSet.add(ent.itemId as PluginId);
    } else if (ent.itemType === 'feature') {
      const matched = STANDALONE_FEATURE_SKUS.find((f) => f.id === ent.itemId);
      if (matched) featureSet.add(matched.id);
    }
  }

  // Unlock plugins derived from active plan
  const planSku = PLAN_PRICING_SKUS.find((p) => p.id === plan);
  if (planSku && planSku.pluginTierIncluded !== 'none') {
    const bundleSpec = SECURE_STACK_BUNDLES.find((b) => b.id === planSku.pluginTierIncluded);
    bundleSpec?.pluginIds.forEach((pid) => pluginSet.add(pid));
  }

  // Unlock plugins derived from purchased bundles
  for (const bId of bundleSet) {
    const bundleSpec = SECURE_STACK_BUNDLES.find((b) => b.id === bId);
    bundleSpec?.pluginIds.forEach((pid) => pluginSet.add(pid));
  }

  // Unlock workspace features from active plan or purchased bundles
  for (const feat of STANDALONE_FEATURE_SKUS) {
    if (plan !== 'free' && feat.includedInPlans.includes(plan)) {
      featureSet.add(feat.id);
    }
    for (const bId of bundleSet) {
      if (feat.includedInBundles.includes(bId)) {
        featureSet.add(feat.id);
      }
    }
  }

  // If user has unlocked any individual plugin, allow executing unlocked plugins in Live Work
  if (pluginSet.size > 0) {
    featureSet.add('live-work-plugins');
  }

  const isPaid = plan !== 'free' || entitlements.length > 0;

  return {
    unlockedFeatures: Array.from(featureSet),
    unlockedPlugins: Array.from(pluginSet),
    unlockedBundles: Array.from(bundleSet),
    isPaid,
  };
}

export interface ResolvedCheckoutLine {
  type: PaywallItemType;
  id: string;
  label: string;
  amount: number;
  billingLabel: string;
}

export function resolveAuthoritativeCheckoutLines(
  items: PaywallCheckoutItemInput[]
): ResolvedCheckoutLine[] {
  const lines: ResolvedCheckoutLine[] = [];
  const seen = new Set<string>();

  for (const raw of items) {
    const key = `${raw.type}:${raw.id}`;
    if (seen.has(key)) continue;
    seen.add(key);

    if (raw.type === 'plan') {
      const planSku = PLAN_PRICING_SKUS.find((p) => p.id === raw.id);
      if (planSku) {
        lines.push({
          type: 'plan',
          id: planSku.id,
          label: `ARTEX ${planSku.name} (${planSku.seatSummary})`,
          amount: planSku.price,
          billingLabel: planSku.billingLabel,
        });
      }
    } else if (raw.type === 'bundle') {
      const bundle = SECURE_STACK_BUNDLES.find((b) => b.id === raw.id);
      if (bundle) {
        lines.push({
          type: 'bundle',
          id: bundle.id,
          label: `Secure-Stack ${bundle.name} (${bundle.pluginCountLabel})`,
          amount: bundle.annualPrice,
          billingLabel: '/yr',
        });
      }
    } else if (raw.type === 'plugin') {
      const plugin = SECURE_STACK_PLUGINS.find((p) => p.id === raw.id);
      if (plugin) {
        lines.push({
          type: 'plugin',
          id: plugin.id,
          label: `Plugin: ${plugin.id} (${plugin.name})`,
          amount: plugin.annualPrice,
          billingLabel: '/yr',
        });
      }
    } else if (raw.type === 'feature') {
      const feat = STANDALONE_FEATURE_SKUS.find((f) => f.id === raw.id);
      if (feat) {
        lines.push({
          type: 'feature',
          id: feat.id,
          label: feat.title,
          amount: feat.price,
          billingLabel: feat.billingLabel,
        });
      }
    } else if (raw.type === 'addon') {
      const addon = SLA_ADDON_SKUS.find((a) => a.id === raw.id);
      if (addon) {
        lines.push({
          type: 'addon',
          id: addon.id,
          label: addon.name,
          amount: addon.price,
          billingLabel: addon.billingLabel,
        });
      }
    }
  }

  return lines;
}
