import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Calculator,
  CheckCircle2,
  Clock,
  DollarSign,
  Layers,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import type { PlanId } from '../i18n/translations';

export interface BuyBlogGuideProps {
  selectedPlan: PlanId;
  onSelectPlan?: (plan: PlanId) => void;
  onOpenBundles?: () => void;
  onOpenPaywallCatalog?: () => void;
}

interface PersonaCard {
  persona: string;
  pain: string;
  need: string;
  solution: string;
  planId: Exclude<PlanId, 'free'>;
  ctaLabel: string;
}

const PERSONAS: PersonaCard[] = [
  {
    persona: 'Solopreneur / Solo-Dev',
    pain: '“I only have one person and still need to answer customer queries.”',
    need: 'One-click AI chat & customer-specific knowledge base.',
    solution: 'Essentials → $129/month, 1–50 seats, zero extra overhead.',
    planId: 'core-essential',
    ctaLabel: 'Unlock Essentials · $129/mo',
  },
  {
    persona: 'Rapid Growth Startup',
    pain: '“We grew from 30 to 120 people in 3 months—our existing processes cannot keep up.”',
    need: 'Fully-automated workflow pipelines & multi-step Agent Councils.',
    solution: 'Integrations → $179/month, 51–200 seats, instant workflow execution.',
    planId: 'core-integrations',
    ctaLabel: 'Unlock Integrations · $179/mo',
  },
  {
    persona: 'Regulated Enterprise',
    pain: '“We need full audit logs, guaranteed uptime, and compliance hooks.”',
    need: '99.95% SLA, full audit export, custom compliance rules.',
    solution: 'Enterprise → $229/month, 201+ seats, +SLA options.',
    planId: 'core-enterprise',
    ctaLabel: 'Unlock Enterprise · $229/mo',
  },
  {
    persona: 'SaaS Reseller',
    pain: '“I want to sell AI & security checks under my own brand.”',
    need: 'White-label kit, custom checkout URL, bilingual UI & tenant isolation.',
    solution: '$499 one-time + $179/month — complete brand-own storefront.',
    planId: 'white-label',
    ctaLabel: 'Unlock White-Label · $499+$179',
  },
  {
    persona: 'DevOps Team',
    pain: '“We need raw LLM orchestration with zero UI overhead.”',
    need: 'API-only orchestration, council synthesis & 1k request rates.',
    solution: '$12–$24 / 1k requests — just the high-throughput engine.',
    planId: 'api-only',
    ctaLabel: 'Unlock API-Only · $12/1k',
  },
];

const TIER_BREAKDOWN = [
  {
    tier: 'Essentials – $129/mo',
    planId: 'core-essential' as PlanId,
    coreFeatures: [
      'AI chat + multi-model assistant',
      'Task manager & think-to-do pipeline',
      'Shared searchable FTS5 knowledge base',
      'Business Hub CRM & 10 core security plugins',
    ],
    perks: '1–50 seats per organization footprint',
    whyItMatters: 'Reduces manual answering time by 70%',
  },
  {
    tier: 'Integrations – $179/mo',
    planId: 'core-integrations' as PlanId,
    coreFeatures: [
      'All Essentials features included',
      'Sequential Agent Council synthesis',
      '2-step to 30-step automated workflows',
      '25 security, static audit & compliance plugins',
    ],
    perks: 'Tenant API keys, usage metering & CRM hooks',
    whyItMatters: 'Cuts operational workflow effort by 50%',
  },
  {
    tier: 'Enterprise – $229/mo',
    planId: 'core-enterprise' as PlanId,
    coreFeatures: [
      'All Integrations features + all 43 security plugins',
      'Dedicated 99.95%–99.99% uptime SLA',
      'Full organization audit-log export',
      'White-Label Partner Storefront HTML export',
    ],
    perks: 'Custom SOC-2 / HIPAA / ISO-27001 evidence packs',
    whyItMatters: 'Reduces manual compliance audit costs by 80%',
  },
  {
    tier: 'API-Only – $12–$24 / 1k req',
    planId: 'api-only' as PlanId,
    coreFeatures: [
      'Unified Gemini / OpenAI / Anthropic / Local Ollama routing',
      'Programmatic Agent Council synthesis API',
      'Full-text FTS5 memory retrieval endpoints',
    ],
    perks: 'Immediate backend integration with zero UI friction',
    whyItMatters: 'Adds governed AI to any microservice for cents per 1k requests',
  },
  {
    tier: 'White-Label – $499 + $179/mo',
    planId: 'white-label' as PlanId,
    coreFeatures: [
      'Custom partner domain & 3-palette storefront exporter',
      'Managed multi-tenant isolation & backup restore',
      'Bilingual EN / HE RTL UI + 25 security plugins',
    ],
    perks: 'Ready-to-ship standalone partner checkout page',
    whyItMatters: 'Launch an agency-branded security & AI offer without server buildout',
  },
];

const DIY_SAVINGS_ROWS = [
  {
    diy: '$15,000 / yr (developer time + manual support)',
    tier: 'Essentials ($129 × 12 = $1,548/yr)',
    savings: '10× more productive hours · up to $13,452+ net labor saved',
  },
  {
    diy: '$30,000 / yr (custom workflow build & audit prep)',
    tier: 'Integrations ($179 × 12 = $2,148/yr)',
    savings: 'Automation replaces ~$25,000/yr of repetitive coordination',
  },
  {
    diy: '$80,000 / yr (comprehensive security & compliance audits)',
    tier: 'Enterprise ($229 × 12 = $2,748/yr)',
    savings: 'Audit prep overhead drops 70% ($80k → $24k)',
  },
  {
    diy: '$5,000 / yr (host & maintain custom LLM gateway)',
    tier: 'API-Only ($12 / 1k req × 50k req = $600/yr)',
    savings: '88% lower infrastructure & gateway maintenance cost',
  },
  {
    diy: '$10,000 / yr (build reseller portal from scratch)',
    tier: 'White-Label ($499 + $179/mo = $2,647 yr 1)',
    savings: 'Instant partner launch with 73% less upfront dev cost',
  },
];

const ITEMIZED_SUMMARY = [
  { tier: 'Essentials', base: '$129/mo', sla50: '$179/mo', sla120: '$249/mo', api: '—', wlInit: '—', wlMonthly: '—' },
  { tier: 'Integrations', base: '$179/mo', sla50: '$229/mo', sla120: '$299/mo', api: '—', wlInit: '—', wlMonthly: '—' },
  { tier: 'Enterprise', base: '$229/mo', sla50: '$279/mo', sla120: '$349/mo', api: '—', wlInit: '—', wlMonthly: '—' },
  { tier: 'API-Only', base: '—', sla50: '—', sla120: '—', api: '$12–$24 / 1k req', wlInit: '—', wlMonthly: '—' },
  { tier: 'White-Label', base: '—', sla50: '—', sla120: '—', api: '—', wlInit: '$499 one-time', wlMonthly: '$179/mo' },
];

export const BuyBlogGuide: React.FC<BuyBlogGuideProps> = ({
  selectedPlan,
  onSelectPlan,
  onOpenBundles,
  onOpenPaywallCatalog,
}) => {
  const [weeklyTickets, setWeeklyTickets] = useState<number>(60);
  const [hourlyRate, setHourlyRate] = useState<number>(65);
  const [minutesPerTicket, setMinutesPerTicket] = useState<number>(18);

  const roi = useMemo(() => {
    const manualHoursPerYear = (weeklyTickets * minutesPerTicket * 52) / 60;
    const hoursSavedPerYear = Math.round(manualHoursPerYear * 0.7);
    const grossAnnualSavings = Math.round(hoursSavedPerYear * hourlyRate);
    const integrationsCost = 179 * 12;
    const netSavings = grossAnnualSavings - integrationsCost;
    const weeklyHoursSaved = (hoursSavedPerYear / 52).toFixed(1);
    return {
      hoursSavedPerYear,
      weeklyHoursSaved,
      grossAnnualSavings,
      netSavings,
    };
  }, [weeklyTickets, hourlyRate, minutesPerTicket]);

  return (
    <div className="space-y-10">
      {/* Intro Banner */}
      <section className="bg-[#232327] border border-white/10 rounded-xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="space-y-2 max-w-3xl">
          <h3 className="font-display text-2xl font-bold text-[#E0E0E0]">
            Why Pay for ARTEX: What You Save &amp; How It Gets Results
          </h3>
          <p className="text-sm text-[#E0E0E0]/80 leading-relaxed">
            A clear, dollar-by-dollar breakdown in plain operational terms—how many hours a week
            your team gets back, what each tier unlocks behind the price wall, and exact itemized
            costs with zero hidden fees.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {onOpenPaywallCatalog && (
            <button
              type="button"
              onClick={onOpenPaywallCatalog}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#2d78d6] hover:bg-[#256bb1] text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
            >
              <span>Unlock Plans &amp; Single SKUs</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
          {onOpenBundles && (
            <button
              type="button"
              onClick={onOpenBundles}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#1A1A1D] border border-white/15 hover:border-[#00B8D4] text-xs font-semibold text-[#00B8D4] transition-colors cursor-pointer whitespace-nowrap"
            >
              <span>43 Security Bundles</span>
            </button>
          )}
        </div>
      </section>

      {/* 1. Who It Helps */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h4 className="font-display text-lg font-bold text-[#E0E0E0]">
            1. Who It Helps
          </h4>
          <span className="font-mono-tabular text-xs text-[#B39DDB]">5 operating profiles</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {PERSONAS.map((item) => {
            const active = selectedPlan === item.planId;
            return (
              <article
                key={item.persona}
                className={`bg-[#232327] rounded-xl p-5 flex flex-col justify-between gap-4 border ${
                  active ? 'border-[#00B8D4]' : 'border-white/10'
                }`}
              >
                <div className="space-y-2.5">
                  <div className="font-display text-base font-bold text-[#E0E0E0]">
                    {item.persona}
                  </div>
                  <p className="text-xs text-[#FF80AB] italic leading-relaxed">{item.pain}</p>
                  <div className="text-xs text-[#E0E0E0]/75">
                    <span className="font-semibold text-[#B39DDB]">Looking for: </span>
                    {item.need}
                  </div>
                  <div className="text-xs text-[#E0E0E0] pt-1 border-t border-white/10">
                    {item.solution}
                  </div>
                </div>

                {onSelectPlan && (
                  <button
                    type="button"
                    onClick={() => onSelectPlan(item.planId)}
                    className={`w-full py-2 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-[#00B8D4] text-[#1A1A1D]'
                        : 'bg-[#1A1A1D] border border-white/15 text-[#E0E0E0] hover:border-[#00B8D4]'
                    }`}
                  >
                    {active ? 'Selected Tier' : item.ctaLabel}
                  </button>
                )}
              </article>
            );
          })}
        </div>
      </section>

      {/* 2. What You Get – Tier-by-Tier */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h4 className="font-display text-lg font-bold text-[#E0E0E0]">
            2. What You Get – Tier-by-Tier
          </h4>
          <span className="font-mono-tabular text-xs text-[#00B8D4]">Real-world outcomes</span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {TIER_BREAKDOWN.map((row) => (
            <div
              key={row.tier}
              className="bg-[#232327] border border-white/10 rounded-xl p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2.5">
                  <span className="font-display text-base font-bold text-[#00B8D4]">
                    {row.tier}
                  </span>
                  <span className="font-mono-tabular text-[11px] text-[#B39DDB]">
                    {row.perks}
                  </span>
                </div>
                <ul className="space-y-1.5 text-xs text-[#E0E0E0]/85">
                  {row.coreFeatures.map((feat) => (
                    <li key={feat} className="flex items-start gap-2">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#00B8D4] shrink-0 mt-0.5" aria-hidden="true" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="pt-2.5 border-t border-white/10 flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[#4ADE80]">{row.whyItMatters}</span>
                {onSelectPlan && (
                  <button
                    type="button"
                    onClick={() => onSelectPlan(row.planId)}
                    className="text-[#00B8D4] hover:underline font-semibold cursor-pointer whitespace-nowrap"
                  >
                    Select Tier →
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 3. How You Save + Live ROI Calculator */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-7 bg-[#232327] border border-white/10 rounded-xl p-5 space-y-4">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-[#4ADE80]" aria-hidden="true" />
            <h4 className="font-display text-lg font-bold text-[#E0E0E0]">
              3. How You Save vs. DIY
            </h4>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-start">
              <thead>
                <tr className="border-b border-white/10 text-[#B39DDB]">
                  <th className="py-2 pe-3 text-start font-medium">Cost to DIY (Estimate)</th>
                  <th className="py-2 pe-3 text-start font-medium">With ARTEX Tier</th>
                  <th className="py-2 text-start font-medium">Net Impact</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10">
                {DIY_SAVINGS_ROWS.map((r) => (
                  <tr key={r.tier}>
                    <td className="py-2.5 pe-3 text-[#E0E0E0]/75">{r.diy}</td>
                    <td className="py-2.5 pe-3 font-mono-tabular text-[#00B8D4]">{r.tier}</td>
                    <td className="py-2.5 text-[#4ADE80] font-medium">{r.savings}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Interactive ROI Calculator */}
        <div className="xl:col-span-5 bg-[#232327] border border-white/10 rounded-xl p-5 space-y-4">
          <div className="flex items-center gap-2 border-b border-white/10 pb-3">
            <Calculator className="w-4 h-4 text-[#00B8D4]" aria-hidden="true" />
            <h4 className="font-display text-base font-bold text-[#E0E0E0]">
              Interactive Time &amp; Dollar ROI Calculator
            </h4>
          </div>

          <div className="space-y-3 text-xs">
            <div>
              <div className="flex justify-between text-[#B39DDB] mb-1">
                <span>Weekly Support / Audit Tickets</span>
                <span className="font-mono-tabular text-[#E0E0E0]">{weeklyTickets} / wk</span>
              </div>
              <input
                type="range"
                min={10}
                max={300}
                step={5}
                value={weeklyTickets}
                onChange={(e) => setWeeklyTickets(Number(e.target.value))}
                className="w-full accent-[#00B8D4] cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between text-[#B39DDB] mb-1">
                <span>Manual Minutes per Ticket</span>
                <span className="font-mono-tabular text-[#E0E0E0]">{minutesPerTicket} min</span>
              </div>
              <input
                type="range"
                min={5}
                max={60}
                value={minutesPerTicket}
                onChange={(e) => setMinutesPerTicket(Number(e.target.value))}
                className="w-full accent-[#00B8D4] cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between text-[#B39DDB] mb-1">
                <span>Team Hourly Cost</span>
                <span className="font-mono-tabular text-[#E0E0E0]">${hourlyRate}/hr</span>
              </div>
              <input
                type="range"
                min={25}
                max={200}
                step={5}
                value={hourlyRate}
                onChange={(e) => setHourlyRate(Number(e.target.value))}
                className="w-full accent-[#00B8D4] cursor-pointer"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 pt-3 border-t border-white/10">
            <div className="bg-[#1A1A1D] border border-white/10 rounded-lg p-3">
              <div className="flex items-center gap-1 text-[11px] text-[#B39DDB]">
                <Clock className="w-3.5 h-3.5 text-[#00B8D4]" aria-hidden="true" />
                <span>Time Returned</span>
              </div>
              <div className="font-mono-tabular text-lg font-bold text-[#00B8D4] mt-1">
                {roi.weeklyHoursSaved} hrs/wk
              </div>
              <div className="font-mono-tabular text-[11px] text-[#E0E0E0]/60">
                {roi.hoursSavedPerYear.toLocaleString()} hrs / yr (70% cut)
              </div>
            </div>

            <div className="bg-[#1A1A1D] border border-white/10 rounded-lg p-3">
              <div className="flex items-center gap-1 text-[11px] text-[#B39DDB]">
                <DollarSign className="w-3.5 h-3.5 text-[#4ADE80]" aria-hidden="true" />
                <span>Net Annual Savings</span>
              </div>
              <div className="font-mono-tabular text-lg font-bold text-[#4ADE80] mt-1">
                ${roi.netSavings.toLocaleString()}
              </div>
              <div className="font-mono-tabular text-[11px] text-[#E0E0E0]/60">
                vs. Integrations ($2,148/yr)
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 4. How to Start – 3-Step Implementation */}
      <section className="space-y-4">
        <h4 className="font-display text-lg font-bold text-[#E0E0E0]">
          4. How to Start – 3-Step Implementation
        </h4>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[
            {
              step: '01',
              title: 'Choose a Tier or Bundle',
              body: 'Pick Essentials ($129), Integrations ($179), Enterprise ($229), White-Label ($499+$179), API-Only, or individual plugins ($30–$70).',
            },
            {
              step: '02',
              title: 'Unlock Behind the Price Wall',
              body: 'Confirm payment natively or via Stripe to activate your tenant entitlements, seat capacity, and API keys immediately.',
            },
            {
              step: '03',
              title: 'Deploy in ≤ 15 Minutes',
              body: 'Launch your workspace console, plug API keys into your microservice, or download your white-label storefront HTML.',
            },
          ].map((s) => (
            <div
              key={s.step}
              className="bg-[#232327] border border-white/10 rounded-xl p-5 space-y-2"
            >
              <div className="font-mono-tabular text-xs font-bold text-[#00B8D4]">
                STEP {s.step}
              </div>
              <div className="font-display text-base font-bold text-[#E0E0E0]">{s.title}</div>
              <p className="text-xs text-[#E0E0E0]/75 leading-relaxed">{s.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* 5. Pricing – Itemized Summary */}
      <section className="bg-[#232327] border border-white/10 rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-[#00B8D4]" aria-hidden="true" />
            <h4 className="font-display text-lg font-bold text-[#E0E0E0]">
              5. Itemized Price Wall Summary
            </h4>
          </div>
          <span className="font-mono-tabular text-xs text-[#B39DDB]">Monthly &amp; one-time SKUs</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-start">
            <thead>
              <tr className="border-b border-white/10 text-[#B39DDB]">
                <th className="py-2.5 pe-3 text-start font-medium">Tier</th>
                <th className="py-2.5 pe-3 text-end font-medium">Base</th>
                <th className="py-2.5 pe-3 text-end font-medium">SLA +$50</th>
                <th className="py-2.5 pe-3 text-end font-medium">SLA +$120</th>
                <th className="py-2.5 pe-3 text-end font-medium">API / 1k req</th>
                <th className="py-2.5 pe-3 text-end font-medium">White-Label Setup</th>
                <th className="py-2.5 text-end font-medium">White-Label Monthly</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/10 font-mono-tabular">
              {ITEMIZED_SUMMARY.map((row) => (
                <tr key={row.tier}>
                  <td className="py-2.5 pe-3 font-sans font-semibold text-[#E0E0E0]">
                    {row.tier}
                  </td>
                  <td className="py-2.5 pe-3 text-end text-[#00B8D4]">{row.base}</td>
                  <td className="py-2.5 pe-3 text-end text-[#E0E0E0]/80">{row.sla50}</td>
                  <td className="py-2.5 pe-3 text-end text-[#E0E0E0]/80">{row.sla120}</td>
                  <td className="py-2.5 pe-3 text-end text-[#00B8D4]">{row.api}</td>
                  <td className="py-2.5 pe-3 text-end text-[#B39DDB]">{row.wlInit}</td>
                  <td className="py-2.5 text-end text-[#B39DDB]">{row.wlMonthly}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* 6. CTA */}
        <div className="pt-4 border-t border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-2.5 text-xs text-[#E0E0E0]/80">
            <ShieldCheck className="w-4 h-4 text-[#00B8D4] shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              Ready to unlock? Every bundle, monthly tier, and single security plugin is available
              for instant checkout right inside the Price Wall.
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              if (onOpenPaywallCatalog) onOpenPaywallCatalog();
              else onSelectPlan?.('core-integrations');
            }}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-[#2d78d6] hover:bg-[#256bb1] text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>Get Started — Unlock Tier or Bundle</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </section>
    </div>
  );
};
