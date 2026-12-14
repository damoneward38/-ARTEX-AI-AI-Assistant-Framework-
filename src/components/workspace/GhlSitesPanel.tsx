import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Code2,
  Copy,
  ExternalLink,
  Eye,
  Globe,
  Monitor,
  Plus,
  Smartphone,
  Trash2,
} from 'lucide-react';
import { apiRequest } from '../../lib/api';

export interface GhlLocalPageSection {
  title: string;
  body: string;
  metric?: string;
}

export interface GhlLocalPage {
  id: string;
  organizationId: string;
  name: string;
  slug: string;
  pageType: 'funnel' | 'website';
  status: 'draft' | 'published';
  headline: string;
  subheadline: string;
  ctaLabel: string;
  ctaUrl: string;
  primaryColor: string;
  accentColor: string;
  captureLeads: boolean;
  customHtml: string;
  sections: GhlLocalPageSection[];
  visits: number;
  submissions: number;
  livePath: string;
  renderedHtml: string;
  createdAt: string;
  updatedAt: string;
}

interface GhlSitesPanelProps {
  token: string;
  searchQuery: string;
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
  onLeadOrPageUpdated?: () => void;
}

const DEFAULT_SECTIONS: GhlLocalPageSection[] = [
  {
    title: '01. Rapid Qualification',
    body: 'Capture lead details directly into your local GoHighLevel pipeline with zero manual entry.',
    metric: 'Real-Time CRM Sync',
  },
  {
    title: '02. Automated Deal Creation',
    body: 'Every submission creates a contact and qualified deal opportunity automatically.',
    metric: '100% Tracked',
  },
];

export const GhlSitesPanel: React.FC<GhlSitesPanelProps> = ({
  token,
  searchQuery,
  onNotice,
  onError,
  onLeadOrPageUpdated,
}) => {
  const [pages, setPages] = useState<GhlLocalPage[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editorMode, setEditorMode] = useState<'visual' | 'html'>('visual');
  const [viewportMode, setViewportMode] = useState<'desktop' | 'mobile'>('desktop');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Form fields
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [pageType, setPageType] = useState<'funnel' | 'website'>('funnel');
  const [status, setStatus] = useState<'draft' | 'published'>('published');
  const [headline, setHeadline] = useState('');
  const [subheadline, setSubheadline] = useState('');
  const [ctaLabel, setCtaLabel] = useState('Schedule Discovery Call');
  const [ctaUrl, setCtaUrl] = useState('#lead-form');
  const [primaryColor, setPrimaryColor] = useState('#00B8D4');
  const [captureLeads, setCaptureLeads] = useState(true);
  const [customHtml, setCustomHtml] = useState('');
  const [sections, setSections] = useState<GhlLocalPageSection[]>(DEFAULT_SECTIONS);

  const loadIntoForm = useCallback((page: GhlLocalPage) => {
    setSelectedId(page.id);
    setName(page.name);
    setSlug(page.slug);
    setPageType(page.pageType);
    setStatus(page.status);
    setHeadline(page.headline);
    setSubheadline(page.subheadline);
    setCtaLabel(page.ctaLabel);
    setCtaUrl(page.ctaUrl);
    setPrimaryColor(page.primaryColor || '#00B8D4');
    setCaptureLeads(page.captureLeads);
    setCustomHtml(page.customHtml);
    setSections(page.sections.length > 0 ? page.sections : DEFAULT_SECTIONS);
    setEditorMode(page.customHtml.trim() ? 'html' : 'visual');
  }, []);

  const resetBlankForm = useCallback(() => {
    setSelectedId(null);
    setName('');
    setSlug('');
    setPageType('funnel');
    setStatus('published');
    setHeadline('');
    setSubheadline('');
    setCtaLabel('Schedule Discovery Call');
    setCtaUrl('#lead-form');
    setPrimaryColor('#00B8D4');
    setCaptureLeads(true);
    setCustomHtml('');
    setSections(DEFAULT_SECTIONS);
    setEditorMode('visual');
  }, []);

  const fetchPages = useCallback(
    async (preferId?: string) => {
      setLoading(true);
      try {
        const qParam = searchQuery.trim()
          ? `?q=${encodeURIComponent(searchQuery.trim())}`
          : '';
        const res = await apiRequest<{ pages: GhlLocalPage[] }>(
          `/ghl/pages${qParam}`,
          token
        );
        const list = Array.isArray(res.pages) ? res.pages : [];
        setPages(list);
        if (preferId) {
          const match = list.find((p) => p.id === preferId);
          if (match) loadIntoForm(match);
        } else if (!selectedId && list.length > 0) {
          loadIntoForm(list[0]);
        }
      } catch (err) {
        onError((err as Error).message);
      } finally {
        setLoading(false);
      }
    },
    [searchQuery, token, selectedId, loadIntoForm, onError]
  );

  useEffect(() => {
    void fetchPages();
  }, [fetchPages]);

  const selectedPage = useMemo(
    () => pages.find((p) => p.id === selectedId) || null,
    [pages, selectedId]
  );

  const handleCreateFromTemplate = async (
    templateId: 'security-audit-funnel' | 'consulting-landing-page' | 'product-launch-waitlist'
  ) => {
    setSaving(true);
    try {
      const res = await apiRequest<{ page: GhlLocalPage }>('/ghl/pages', token, {
        method: 'POST',
        body: JSON.stringify({ templateId, status: 'published' }),
      });
      await fetchPages(res.page.id);
      onNotice(`Created & published "${res.page.name}" at ${res.page.livePath}`);
      onLeadOrPageUpdated?.();
    } catch (err) {
      onError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const handleSavePage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      onError('Page name is required.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        ...(slug.trim() ? { slug: slug.trim() } : {}),
        pageType,
        status,
        headline: headline.trim() || name.trim(),
        subheadline: subheadline.trim(),
        ctaLabel: ctaLabel.trim() || 'Get Started',
        ctaUrl: ctaUrl.trim() || '#lead-form',
        primaryColor,
        captureLeads,
        customHtml: editorMode === 'html' ? customHtml : '',
        sections: editorMode === 'visual' ? sections : undefined,
      };

      const res = selectedId
        ? await apiRequest<{ page: GhlLocalPage }>(`/ghl/pages/${selectedId}`, token, {
            method: 'PUT',
            body: JSON.stringify(payload),
          })
        : await apiRequest<{ page: GhlLocalPage }>('/ghl/pages', token, {
            method: 'POST',
            body: JSON.stringify(payload),
          });

      await fetchPages(res.page.id);
      onNotice(
        res.page.status === 'published'
          ? `Published "${res.page.name}" — live at ${res.page.livePath}`
          : `Saved draft "${res.page.name}".`
      );
      onLeadOrPageUpdated?.();
    } catch (err) {
      onError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const handleDeletePage = async (pageId: string) => {
    setSaving(true);
    try {
      await apiRequest(`/ghl/pages/${pageId}`, token, { method: 'DELETE' });
      if (selectedId === pageId) resetBlankForm();
      await fetchPages();
      onNotice('Deleted website/funnel page.');
      onLeadOrPageUpdated?.();
    } catch (err) {
      onError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const handleCopyUrl = (page: GhlLocalPage) => {
    const fullUrl =
      typeof window !== 'undefined'
        ? `${window.location.origin}${page.livePath}`
        : page.livePath;
    navigator.clipboard?.writeText(fullUrl).catch(() => {});
    setCopiedId(page.id);
    setTimeout(() => setCopiedId(null), 1800);
    onNotice(`Copied live URL: ${fullUrl}`);
  };

  // Client-side preview mirrors server rendering so edits update instantaneously
  const livePreviewHtml = useMemo(() => {
    if (selectedPage && editorMode === 'visual' && !headline && !customHtml) {
      return selectedPage.renderedHtml;
    }
    if (editorMode === 'html' && customHtml.trim()) {
      return customHtml;
    }
    if (selectedPage) {
      const sameDraft =
        selectedPage.name === name &&
        selectedPage.headline === headline &&
        selectedPage.subheadline === subheadline &&
        selectedPage.ctaLabel === ctaLabel &&
        selectedPage.primaryColor === primaryColor &&
        selectedPage.captureLeads === captureLeads &&
        JSON.stringify(selectedPage.sections) === JSON.stringify(sections);
      if (sameDraft) return selectedPage.renderedHtml;
    }

    const esc = (s: string) =>
      s
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

    const safeTitle = esc(name || 'Untitled Landing Page');
    const safeHead = esc(headline || name || 'Build High-Converting Funnels Locally');
    const safeSub = esc(subheadline || '');
    const safeCta = esc(ctaLabel || 'Get Started');
    const secHtml = sections
      .filter((s) => s.title || s.body)
      .map(
        (s, idx) =>
          `<div style="border:1px solid #e2e8f0;border-radius:10px;padding:20px;background:${
            idx === 0 ? '#f8fafc' : '#fff'
          };${idx === 0 ? 'grid-column:span 2;' : ''}">${
            s.metric
              ? `<div style="font-size:12px;font-weight:700;color:#0f172a;margin-bottom:6px;">${esc(
                  s.metric
                )}</div>`
              : ''
          }<h3 style="margin:0 0 6px;font-size:17px;">${esc(
            s.title
          )}</h3><p style="margin:0;color:#475569;font-size:14px;">${esc(s.body)}</p></div>`
      )
      .join('');

    return `<!doctype html><html><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /></head><body style="margin:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;background:#fff;color:#0f172a;line-height:1.5;"><header style="border-bottom:1px solid #e2e8f0;padding:16px 24px;display:flex;justify-content:space-between;align-items:center;"><strong>${safeTitle}</strong><span style="padding:8px 14px;border-radius:6px;background:#0f172a;color:#fff;font-size:12px;font-weight:600;">${safeCta}</span></header><main style="max-width:960px;margin:0 auto;padding:44px 24px;"><div style="font-size:12px;font-weight:600;color:#475569;margin-bottom:8px;">${
      pageType === 'funnel' ? 'Conversion Funnel' : 'Website'
    } · Live Preview</div><h1 style="margin:0 0 14px;font-size:34px;line-height:1.15;">${safeHead}</h1>${
      safeSub ? `<p style="margin:0 0 22px;color:#334155;font-size:16px;">${safeSub}</p>` : ''
    }<span style="display:inline-block;padding:12px 22px;border-radius:8px;background:${primaryColor};color:#0f172a;font-weight:700;font-size:14px;">${safeCta}</span>${
      secHtml
        ? `<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;margin-top:36px;">${secHtml}</div>`
        : ''
    }${
      captureLeads
        ? `<div style="margin-top:36px;border:1px solid #e2e8f0;border-radius:10px;padding:22px;background:#f8fafc;"><strong>Built-in GoHighLevel Lead Form</strong><p style="margin:6px 0 0;color:#475569;font-size:13px;">Submissions from the published URL save straight into your CRM Contacts &amp; Deals.</p></div>`
        : ''
    }</main></body></html>`;
  }, [
    selectedPage,
    editorMode,
    customHtml,
    name,
    headline,
    subheadline,
    ctaLabel,
    primaryColor,
    captureLeads,
    sections,
    pageType,
  ]);

  return (
    <div className="space-y-4">
      {/* Quick Starter Templates */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-[var(--bg)] p-3">
        <div className="text-xs font-medium text-[#E0E0E0]">Quick-Create Template</div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleCreateFromTemplate('security-audit-funnel')}
            className="px-3 py-1.5 rounded-md border border-[#00B8D4]/40 bg-[#00B8D4]/10 text-xs font-medium text-[#00B8D4] hover:bg-[#00B8D4] hover:text-[#141417] disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
          >
            + Security Audit Funnel
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleCreateFromTemplate('consulting-landing-page')}
            className="px-3 py-1.5 rounded-md border border-white/15 bg-[var(--surface)] text-xs font-medium text-[#E0E0E0] hover:border-[#00B8D4] disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
          >
            + Advisory Landing Page
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleCreateFromTemplate('product-launch-waitlist')}
            className="px-3 py-1.5 rounded-md border border-white/15 bg-[var(--surface)] text-xs font-medium text-[#E0E0E0] hover:border-[#00B8D4] disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
          >
            + Launch Waitlist
          </button>
          <button
            type="button"
            onClick={resetBlankForm}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-[var(--accent-2)] text-white text-xs font-medium hover:bg-[#00B8D4] hover:text-[#141417] cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Page</span>
          </button>
        </div>
      </div>

      {/* Saved Pages List */}
      <div className="space-y-2 max-h-44 overflow-y-auto">
        {loading ? (
          <p className="text-xs text-[#E0E0E0]/60 py-2">Loading websites &amp; funnels...</p>
        ) : pages.length === 0 ? (
          <p className="text-xs text-[#E0E0E0]/60 py-3 text-center border border-white/10 rounded-lg bg-[var(--bg)]">
            No pages created yet. Pick a template above or fill the builder below to publish your first site.
          </p>
        ) : (
          pages.map((p) => {
            const isSelected = selectedId === p.id;
            return (
              <div
                key={p.id}
                className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs transition-colors ${
                  isSelected
                    ? 'border-[#00B8D4] bg-[#00B8D4]/10'
                    : 'border-white/10 bg-[var(--bg)] hover:border-white/25'
                }`}
              >
                <button
                  type="button"
                  onClick={() => loadIntoForm(p)}
                  className="text-start min-w-0 flex-1 cursor-pointer"
                >
                  <div className="font-medium text-[#E0E0E0] truncate">{p.name}</div>
                  <div className="text-[11px] font-mono-tabular text-[#B39DDB] truncate">
                    {p.pageType} · {p.status} · /{p.slug} · {p.visits} visits · {p.submissions} leads
                  </div>
                </button>
                <div className="flex items-center gap-1.5 shrink-0">
                  {p.status === 'published' && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleCopyUrl(p)}
                        className="p-1.5 rounded border border-white/15 text-[#E0E0E0] hover:border-[#00B8D4] cursor-pointer"
                        title="Copy live URL"
                      >
                        {copiedId === p.id ? (
                          <Check className="w-3.5 h-3.5 text-[#4ADE80]" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                      <a
                        href={p.livePath}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[#4ADE80]/40 bg-[#4ADE80]/10 text-[11px] text-[#4ADE80] hover:bg-[#4ADE80] hover:text-[#141417] whitespace-nowrap shrink-0"
                      >
                        <ExternalLink className="w-3 h-3" />
                        <span>Open Live</span>
                      </a>
                    </>
                  )}
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleDeletePage(p.id)}
                    className="p-1.5 rounded border border-white/15 text-[#FF80AB] hover:border-[#FF80AB] cursor-pointer"
                    aria-label={`Delete ${p.name}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Editor + Live Preview Split */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start pt-2 border-t border-white/10">
        <form onSubmit={handleSavePage} className="xl:col-span-5 space-y-3 bg-[var(--bg)] border border-white/10 rounded-lg p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#E0E0E0] flex items-center gap-1.5">
              <Globe className="w-3.5 h-3.5 text-[#00B8D4]" />
              <span>{selectedId ? 'Edit Page' : 'Create Page'}</span>
            </span>
            <div className="flex items-center gap-1 p-0.5 rounded bg-[var(--surface)] border border-white/10">
              <button
                type="button"
                onClick={() => setEditorMode('visual')}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] cursor-pointer whitespace-nowrap ${
                  editorMode === 'visual' ? 'bg-[#00B8D4] text-[#141417] font-semibold' : 'text-[#E0E0E0]/75'
                }`}
              >
                <Eye className="w-3 h-3" />
                <span>Visual</span>
              </button>
              <button
                type="button"
                onClick={() => setEditorMode('html')}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] cursor-pointer whitespace-nowrap ${
                  editorMode === 'html' ? 'bg-[#00B8D4] text-[#141417] font-semibold' : 'text-[#E0E0E0]/75'
                }`}
              >
                <Code2 className="w-3 h-3" />
                <span>Custom HTML</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Page Name *"
              className="px-2.5 py-1.5 rounded bg-[var(--surface)] border border-white/15 text-xs text-[#E0E0E0]"
            />
            <input
              type="text"
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
              placeholder="URL slug (auto)"
              className="px-2.5 py-1.5 rounded bg-[var(--surface)] border border-white/15 text-xs font-mono-tabular text-[#E0E0E0]"
            />
          </div>

          <div className="grid grid-cols-3 gap-2">
            <select
              value={pageType}
              onChange={(e) => setPageType(e.target.value as 'funnel' | 'website')}
              className="px-2 py-1.5 rounded bg-[var(--surface)] border border-white/15 text-xs text-[#E0E0E0]"
            >
              <option value="funnel">Funnel</option>
              <option value="website">Website</option>
            </select>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as 'draft' | 'published')}
              className="px-2 py-1.5 rounded bg-[var(--surface)] border border-white/15 text-xs text-[#E0E0E0]"
            >
              <option value="published">Published</option>
              <option value="draft">Draft</option>
            </select>
            <div className="flex items-center gap-1.5 px-2 py-1 rounded bg-[var(--surface)] border border-white/15">
              <input
                type="color"
                value={primaryColor}
                onChange={(e) => setPrimaryColor(e.target.value)}
                className="w-5 h-5 rounded cursor-pointer bg-transparent border-0"
                aria-label="Accent color"
              />
              <span className="text-[11px] font-mono-tabular text-[#E0E0E0] truncate">{primaryColor}</span>
            </div>
          </div>

          {editorMode === 'visual' ? (
            <>
              <input
                type="text"
                value={headline}
                onChange={(e) => setHeadline(e.target.value)}
                placeholder="Main hero headline"
                className="w-full px-2.5 py-1.5 rounded bg-[var(--surface)] border border-white/15 text-xs text-[#E0E0E0]"
              />
              <textarea
                rows={2}
                value={subheadline}
                onChange={(e) => setSubheadline(e.target.value)}
                placeholder="Supporting subheadline..."
                className="w-full px-2.5 py-1.5 rounded bg-[var(--surface)] border border-white/15 text-xs text-[#E0E0E0]"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={ctaLabel}
                  onChange={(e) => setCtaLabel(e.target.value)}
                  placeholder="CTA Button Label"
                  className="px-2.5 py-1.5 rounded bg-[var(--surface)] border border-white/15 text-xs text-[#E0E0E0]"
                />
                <input
                  type="text"
                  value={ctaUrl}
                  onChange={(e) => setCtaUrl(e.target.value)}
                  placeholder="CTA link (#lead-form or https://)"
                  className="px-2.5 py-1.5 rounded bg-[var(--surface)] border border-white/15 text-xs font-mono-tabular text-[#E0E0E0]"
                />
              </div>

              <label className="flex items-center gap-2 text-xs text-[#E0E0E0] cursor-pointer">
                <input
                  type="checkbox"
                  checked={captureLeads}
                  onChange={(e) => setCaptureLeads(e.target.checked)}
                />
                <span>Embed lead capture form (auto-creates CRM Contact + Deal)</span>
              </label>

              <div className="space-y-2 pt-1 border-t border-white/10">
                <div className="flex items-center justify-between text-[11px] text-[#B39DDB]">
                  <span>Content Blocks ({sections.length})</span>
                  {sections.length < 4 && (
                    <button
                      type="button"
                      onClick={() =>
                        setSections((prev) => [
                          ...prev,
                          { title: `0${prev.length + 1}. Feature Block`, body: '', metric: '' },
                        ])
                      }
                      className="text-[#00B8D4] hover:underline cursor-pointer"
                    >
                      + Add Block
                    </button>
                  )}
                </div>
                {sections.map((sec, idx) => (
                  <div key={idx} className="space-y-1.5 rounded border border-white/10 bg-[var(--surface)] p-2">
                    <div className="grid grid-cols-3 gap-1.5">
                      <input
                        type="text"
                        value={sec.title}
                        onChange={(e) =>
                          setSections((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, title: e.target.value } : item))
                          )
                        }
                        placeholder="Block heading"
                        className="col-span-2 px-2 py-1 rounded bg-[var(--bg)] border border-white/15 text-[11px] text-[#E0E0E0]"
                      />
                      <input
                        type="text"
                        value={sec.metric || ''}
                        onChange={(e) =>
                          setSections((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, metric: e.target.value } : item))
                          )
                        }
                        placeholder="Metric"
                        className="px-2 py-1 rounded bg-[var(--bg)] border border-white/15 text-[11px] font-mono-tabular text-[#E0E0E0]"
                      />
                    </div>
                    <input
                      type="text"
                      value={sec.body}
                      onChange={(e) =>
                        setSections((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, body: e.target.value } : item))
                        )
                      }
                      placeholder="Short outcome description"
                      className="w-full px-2 py-1 rounded bg-[var(--bg)] border border-white/15 text-[11px] text-[#E0E0E0]"
                    />
                  </div>
                ))}
              </div>
            </>
          ) : (
            <textarea
              rows={12}
              value={customHtml}
              onChange={(e) => setCustomHtml(e.target.value)}
              placeholder="<section><h1>Your custom HTML landing page</h1></section>"
              className="w-full px-2.5 py-2 rounded bg-[var(--surface)] border border-white/15 text-[11px] font-mono-tabular text-[#E0E0E0]"
            />
          )}

          <button
            type="submit"
            disabled={saving}
            className="w-full py-2 px-3 rounded-lg bg-[var(--accent-2)] text-white text-xs font-semibold hover:bg-[#00B8D4] hover:text-[#141417] disabled:opacity-50 cursor-pointer"
          >
            {saving
              ? 'Saving...'
              : selectedId
              ? status === 'published'
                ? 'Save & Update Live Page'
                : 'Save Draft Changes'
              : status === 'published'
              ? 'Create & Publish Page'
              : 'Save Draft Page'}
          </button>
        </form>

        {/* Live Responsive Preview */}
        <div className="xl:col-span-7 space-y-2.5 bg-[var(--bg)] border border-white/10 rounded-lg p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#E0E0E0]">
              Live Page Preview {selectedPage ? `· ${selectedPage.livePath}` : ''}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setViewportMode('desktop')}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded border text-[11px] cursor-pointer ${
                  viewportMode === 'desktop'
                    ? 'border-[#00B8D4] bg-[#00B8D4]/15 text-[#00B8D4]'
                    : 'border-white/15 text-[#E0E0E0]/75'
                }`}
              >
                <Monitor className="w-3 h-3" />
                <span>Desktop</span>
              </button>
              <button
                type="button"
                onClick={() => setViewportMode('mobile')}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded border text-[11px] cursor-pointer ${
                  viewportMode === 'mobile'
                    ? 'border-[#00B8D4] bg-[#00B8D4]/15 text-[#00B8D4]'
                    : 'border-white/15 text-[#E0E0E0]/75'
                }`}
              >
                <Smartphone className="w-3 h-3" />
                <span>Mobile</span>
              </button>
              {selectedPage?.status === 'published' && (
                <a
                  href={selectedPage.livePath}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#4ADE80] text-[#141417] text-[11px] font-semibold hover:opacity-90 whitespace-nowrap shrink-0"
                >
                  <ExternalLink className="w-3 h-3" />
                  <span>Launch Page</span>
                </a>
              )}
            </div>
          </div>

          <div className="rounded-lg border border-white/10 bg-[#0b0f17] overflow-hidden flex justify-center">
            <iframe
              title={`Preview of ${name || 'Landing Page'}`}
              sandbox="allow-forms"
              srcDoc={livePreviewHtml}
              className={`bg-white transition-all duration-200 border-0 ${
                viewportMode === 'mobile' ? 'w-[375px] h-[520px]' : 'w-full h-[520px]'
              }`}
            />
          </div>
        </div>
      </div>
    </div>
  );
};
