import React, { useEffect, useState } from 'react';
import { AlertCircle, Database, Search, Trash2 } from 'lucide-react';
import { TranslationBundle } from '../../i18n/translations';
import { apiRequest } from '../../lib/api';

interface MemoryRecord {
  id: string;
  content: string;
  scope: 'private' | 'shared';
  created_at: string;
}

interface MemoryViewProps {
  token: string;
  t: TranslationBundle['memory'];
}

export const MemoryView: React.FC<MemoryViewProps> = ({ token, t }) => {
  const [memories, setMemories] = useState<MemoryRecord[]>([]);
  const [content, setContent] = useState('');
  const [scope, setScope] = useState<'private' | 'shared'>('private');
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadMemories = async () => {
    setError(null);
    try {
      const list = await apiRequest<MemoryRecord[]>('/memory', token);
      setMemories(Array.isArray(list) ? list : []);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  useEffect(() => {
    loadMemories();
  }, [token]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!content.trim()) return;
    setSaving(true);
    setError(null);
    try {
      await apiRequest('/memory', token, {
        method: 'POST',
        body: JSON.stringify({ content: content.trim(), scope }),
      });
      setContent('');
      setQuery('');
      await loadMemories();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) {
      await loadMemories();
      return;
    }
    setSearching(true);
    setError(null);
    try {
      const results = await apiRequest<MemoryRecord[]>(
        `/memory/search?q=${encodeURIComponent(query.trim())}`,
        token
      );
      setMemories(Array.isArray(results) ? results : []);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSearching(false);
    }
  };

  const handleDelete = async (id: string) => {
    setError(null);
    try {
      await apiRequest(`/memory/${id}`, token, { method: 'DELETE' });
      setMemories((prev) => prev.filter((item) => item.id !== id));
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-white/10 pb-5">
        <h1 className="font-display text-2xl font-bold text-[#E0E0E0]">{t.title}</h1>
        <p className="text-sm text-[#B39DDB] mt-1">{t.subtitle}</p>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-[#8A003C] bg-[#8A003C]/20 p-3 text-xs text-[#FF80AB]"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleSave}
          className="lg:col-span-5 bg-[#232327] border border-white/10 rounded-xl p-6 space-y-4"
        >
          <div>
            <label className="block text-xs text-[#B39DDB] mb-1.5">
              {t.contentLabel}
            </label>
            <textarea
              rows={5}
              required
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder={t.contentPlaceholder}
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#1A1A1D] border border-white/15 text-sm text-[#E0E0E0] placeholder:text-[#E0E0E0]/40 focus:outline-none focus:border-[#00B8D4] resize-y"
            />
          </div>

          <div>
            <label className="block text-xs text-[#B39DDB] mb-1.5">
              {t.scopeLabel}
            </label>
            <select
              value={scope}
              onChange={(e) => setScope(e.target.value as 'private' | 'shared')}
              className="w-full px-3 py-2 min-h-[42px] rounded-lg bg-[#1A1A1D] border border-white/15 text-sm text-[#E0E0E0] focus:outline-none focus:border-[#00B8D4]"
            >
              <option value="private">{t.scopePrivate}</option>
              <option value="shared">{t.scopeShared}</option>
            </select>
          </div>

          <button
            type="submit"
            disabled={saving || !content.trim()}
            className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[42px] rounded-lg bg-[#8A003C] text-white text-sm font-medium hover:bg-[#00B8D4] hover:text-[#1A1A1D] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Database className="w-4 h-4" aria-hidden="true" />
            <span>{saving ? t.savingBtn : t.saveBtn}</span>
          </button>
        </form>

        <div className="lg:col-span-7 space-y-4">
          <form onSubmit={handleSearch} className="flex flex-wrap gap-2">
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.searchPlaceholder}
              className="flex-1 min-w-[200px] px-3.5 py-2.5 min-h-[42px] rounded-lg bg-[#232327] border border-white/15 text-sm text-[#E0E0E0] placeholder:text-[#E0E0E0]/40 focus:outline-none focus:border-[#00B8D4]"
            />
            <button
              type="submit"
              disabled={searching}
              className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[42px] rounded-lg bg-[#00B8D4] text-[#1A1A1D] text-xs font-semibold hover:bg-[#B39DDB] transition-colors cursor-pointer whitespace-nowrap"
            >
              <Search className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t.searchBtn}</span>
            </button>
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  loadMemories();
                }}
                className="px-3.5 py-2 min-h-[42px] rounded-lg border border-white/15 bg-[#232327] text-xs text-[#E0E0E0] hover:border-[#00B8D4] transition-colors cursor-pointer whitespace-nowrap"
              >
                {t.clearSearchBtn}
              </button>
            )}
          </form>

          {memories.length === 0 ? (
            <div className="bg-[#232327] border border-white/10 rounded-xl p-8 text-center text-sm text-[#E0E0E0]/65">
              {t.emptyState}
            </div>
          ) : (
            <div className="space-y-3">
              {memories.map((item) => (
                <article
                  key={item.id}
                  className="bg-[#232327] border border-white/10 rounded-xl p-5 flex items-start justify-between gap-4"
                >
                  <div className="space-y-2 min-w-0">
                    <div className="flex items-center gap-2 text-xs text-[#B39DDB]">
                      <span className="text-[#00B8D4]">
                        {item.scope === 'shared' ? t.scopeShared : t.scopePrivate}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular text-[#E0E0E0]/55">
                        {new Date(item.created_at).toLocaleString()}
                      </span>
                    </div>
                    <p className="text-sm text-[#E0E0E0] whitespace-pre-wrap break-words leading-relaxed">
                      {item.content}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleDelete(item.id)}
                    aria-label={t.deleteBtn}
                    className="p-2 rounded-lg border border-white/10 bg-[#1A1A1D] text-[#E0E0E0]/70 hover:text-[#FF80AB] hover:border-[#8A003C] transition-colors shrink-0 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                </article>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
