export interface PricingTierAssumptions {
  id: 'starter' | 'growth' | 'professional' | 'enterprise';
  name: string;
  userRange: string;
  pricePerUser: number;
  assumedSeats: number;
  benchmarkNote: string;
}

export interface CostCategoryAssumptions {
  cloudHosting: number;
  telecomSaas: number;
  thirdPartyApis: number;
  supportAndSales: number;
  marketing: number;
  complianceAudits: number;
  ghlPartnerSavings: number;
}

export interface PricingValidationEntry {
  id: string;
  companyName: string;
  contactRole: string;
  willingToPayPerMonth: number;
  interestedTier: 'starter' | 'growth' | 'professional' | 'enterprise';
  notes: string;
  recordedAt: string;
}

export interface GtmKPIState {
  betaCustomersTarget: number;
  betaCustomersCurrent: number;
  timeToFirstImpactDays: number;
  ghlMarketplaceListed: boolean;
  monthlyChurnPct: number;
}

export interface RevenueModelConfig {
  tiers: PricingTierAssumptions[];
  earlyAdopterDiscountPct: number;
  applyEarlyAdopterDiscount: boolean;
  complianceExportPackPrice: number;
  compliancePackAttachRatePct: number;
  perScanOverageRate: number;
  monthlyBillableScans: number;
  freemiumScansPerMonth: number;
  applyGhlChannelSavings: boolean;
  opexTargetPct: number;
  costs: CostCategoryAssumptions;
  validationSurvey: PricingValidationEntry[];
  gtm: GtmKPIState;
}

export const DEFAULT_REVENUE_MODEL: RevenueModelConfig = {
  tiers: [
    {
      id: 'starter',
      name: 'Starter',
      userRange: '10-20 users',
      pricePerUser: 29,
      assumedSeats: 15,
      benchmarkNote: 'Light-weight SaaS (Sentry / Snyk: $20-$80)',
    },
    {
      id: 'growth',
      name: 'Growth',
      userRange: '30-50 users',
      pricePerUser: 99,
      assumedSeats: 35,
      benchmarkNote: 'Mid-market security (Prisma Cloud: $50-$200)',
    },
    {
      id: 'professional',
      name: 'Professional',
      userRange: '70-120 users',
      pricePerUser: 249,
      assumedSeats: 80,
      benchmarkNote: 'Full compliance + fuzzing stack',
    },
    {
      id: 'enterprise',
      name: 'Enterprise',
      userRange: '200+ users',
      pricePerUser: 499,
      assumedSeats: 200,
      benchmarkNote: 'Enterprise SLA 99.99% (Gartner / PCI: $200-$500)',
    },
  ],
  earlyAdopterDiscountPct: 25,
  applyEarlyAdopterDiscount: false,
  complianceExportPackPrice: 99,
  compliancePackAttachRatePct: 25,
  perScanOverageRate: 0.01,
  monthlyBillableScans: 50000,
  freemiumScansPerMonth: 10,
  applyGhlChannelSavings: true,
  opexTargetPct: 30,
  costs: {
    cloudHosting: 1800,
    telecomSaas: 650,
    thirdPartyApis: 400,
    supportAndSales: 3000,
    marketing: 1800,
    complianceAudits: 1200,
    ghlPartnerSavings: 2250,
  },
  validationSurvey: [],
  gtm: {
    betaCustomersTarget: 5,
    betaCustomersCurrent: 0,
    timeToFirstImpactDays: 10,
    ghlMarketplaceListed: false,
    monthlyChurnPct: 3.5,
  },
};

export interface ProjectionMonthRow {
  month: number;
  label: string;
  users: number;
  avgMonthlyPerUser: number;
  mrr: number;
  addOnAndUsageRevenue: number;
  grossRevenue: number;
  stripeFees: number;
  operatingCost: number;
  netCashflow: number;
  comment: string;
}

export function computeMonthlyFixedCost(model: RevenueModelConfig): number {
  const base =
    model.costs.cloudHosting +
    model.costs.telecomSaas +
    model.costs.thirdPartyApis +
    model.costs.supportAndSales +
    model.costs.marketing +
    model.costs.complianceAudits;
  const adjusted = model.applyGhlChannelSavings
    ? Math.max(500, base - model.costs.ghlPartnerSavings)
    : base;
  return Number(adjusted.toFixed(2));
}

export function compute12MonthProjection(model: RevenueModelConfig): {
  rows: ProjectionMonthRow[];
  monthlyFixedCost: number;
  breakEvenMonth: number | null;
  year1Gross: number;
  year1Net: number;
} {
  const discountFactor = model.applyEarlyAdopterDiscount
    ? Math.max(0.25, 1 - model.earlyAdopterDiscountPct / 100)
    : 1;

  const starterPrice = model.tiers.find((t) => t.id === 'starter')?.pricePerUser ?? 29;
  const growthPrice = model.tiers.find((t) => t.id === 'growth')?.pricePerUser ?? 99;
  const proPrice = model.tiers.find((t) => t.id === 'professional')?.pricePerUser ?? 249;
  const entPrice = model.tiers.find((t) => t.id === 'enterprise')?.pricePerUser ?? 499;

  const milestones: Array<{
    month: number;
    label: string;
    users: number;
    basePrice: number;
    addOnMultiplier: number;
    comment: string;
  }> = [
    { month: 0, label: '0 (Alpha)', users: 0, basePrice: starterPrice, addOnMultiplier: 0, comment: 'Launch pilot' },
    { month: 3, label: '3 (Seed)', users: 35, basePrice: growthPrice, addOnMultiplier: 0.19, comment: '20+ high-value contacts' },
    { month: 6, label: '6 (Beta)', users: 80, basePrice: proPrice, addOnMultiplier: 0.19, comment: 'Beta via GHL channel' },
    { month: 9, label: '9 (Scale)', users: 180, basePrice: entPrice, addOnMultiplier: 0.19, comment: 'Enterprise upsell' },
    { month: 12, label: '12 (Target)', users: 300, basePrice: entPrice, addOnMultiplier: 0.19, comment: 'Full mid-market run-rate' },
  ];

  const monthlyFixedCost = computeMonthlyFixedCost(model);
  const rows: ProjectionMonthRow[] = milestones.map((m) => {
    const effectivePerUser = Number((m.basePrice * discountFactor).toFixed(2));
    const mrr = Number((m.users * effectivePerUser).toFixed(2));
    const scanRevenue =
      m.users > 0
        ? Math.max(0, model.monthlyBillableScans - 2000) * model.perScanOverageRate
        : 0;
    const packAccounts = Math.round((m.users / 10) * (model.compliancePackAttachRatePct / 100));
    const packRevenue = packAccounts * model.complianceExportPackPrice;
    const addOnAndUsageRevenue = Number(
      Math.max(mrr * m.addOnMultiplier, scanRevenue + packRevenue).toFixed(2)
    );
    const grossRevenue = m.users === 0 ? 0 : Number((mrr + addOnAndUsageRevenue).toFixed(2));
    const stripeFees = m.users === 0 ? 0 : Number((grossRevenue * 0.029 + m.users * 0.3).toFixed(2));
    const variableOps = Number((grossRevenue * (model.opexTargetPct / 100)).toFixed(2));
    const operatingCost =
      m.users === 0 ? monthlyFixedCost : Number(Math.max(monthlyFixedCost, variableOps).toFixed(2));
    const netCashflow = Number((grossRevenue - stripeFees - operatingCost).toFixed(2));

    return {
      month: m.month,
      label: m.label,
      users: m.users,
      avgMonthlyPerUser: effectivePerUser,
      mrr,
      addOnAndUsageRevenue,
      grossRevenue,
      stripeFees,
      operatingCost,
      netCashflow,
      comment: m.comment,
    };
  });

  const firstPositive = rows.find((r) => r.netCashflow > 0);
  const year1Gross = Number(rows.reduce((sum, r) => sum + r.grossRevenue * 3, 0).toFixed(2));
  const year1Net = Number(rows.reduce((sum, r) => sum + r.netCashflow * 3, 0).toFixed(2));

  return {
    rows,
    monthlyFixedCost,
    breakEvenMonth: firstPositive ? firstPositive.month : null,
    year1Gross,
    year1Net,
  };
}
