import React, { useState } from "react";
import { ExternalLink, Globe, Loader2, Search } from "lucide-react";
import type { CitationSource, ReactorState, SpiderSettings } from "../types/spider";
import { MarkdownRenderer } from "./MarkdownRenderer";

interface ResearchEntry {
  id: string;
  query: string;
  url?: string;
  summary: string;
  sources: CitationSource[];
  timestamp: number;
}

interface ResearchPanelProps {
  settings: SpiderSettings;
  online: boolean;
  accentHex: string;
  onReactorState: (state: ReactorState) => void;
}

export const ResearchPanel: React.FC<ResearchPanelProps> = ({
  settings,
  online,
  accentHex,
  onReactorState,
}) => {
  const [query, setQuery] = useState("");
  const [focusUrl, setFocusUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [entries, setEntries] = useState<ResearchEntry[]>([]);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim() || loading) return;
    if (!settings.allowInternetAccess) {
      setError("Internet access is disabled in Privacy & Permissions settings.");
      return;
    }
    if (!online) {
      setError("You are currently offline. Web research requires an active connection.");
      return;
    }

    setLoading(true);
    setError(null);
    onReactorState("thinking");

    try {
      const res = await fetch("/api/research", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: query.trim(),
          url: focusUrl.trim() || undefined,
          model: settings.model,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Research request failed.");

      setEntries((prev) => [
        {
          id: crypto.randomUUID(),
          query: query.trim(),
          url: focusUrl.trim() || undefined,
          summary: String(data.summary || ""),
          sources: Array.isArray(data.sources) ? data.sources : [],
          timestamp: Date.now(),
        },
        ...prev,
      ]);
      setQuery("");
      setFocusUrl("");
      onReactorState("listening");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to run web research.");
      onReactorState("error");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="spider-fade-in flex h-full flex-col gap-5 overflow-y-auto spider-scrollbar p-6">
      <div className="border-b border-white/10 pb-4">
        <h2 className="font-display text-2xl font-semibold tracking-wide text-white">
          Web Research
        </h2>
        <p className="mt-1 text-sm text-[#8E95A4]">
          Live Google Search grounding with verified source references and optional webpage analysis.
        </p>
      </div>

      <form onSubmit={handleSearch} className="spider-panel space-y-3 rounded-xl p-4">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-[#5D6472]" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Ask SPIDER to research any topic, documentation, release, or comparison..."
            className="w-full rounded-lg border border-white/10 bg-[#08090C] py-2.5 pl-10 pr-4 text-sm text-white placeholder-[#5D6472] focus:border-white/30 focus:outline-none"
          />
        </div>
        <div className="flex flex-col gap-3 sm:flex-row">
          <input
            type="url"
            value={focusUrl}
            onChange={(e) => setFocusUrl(e.target.value)}
            placeholder="Optional reference URL to analyze (https://...)"
            className="flex-1 rounded-lg border border-white/10 bg-[#08090C] px-3.5 py-2 text-xs text-white placeholder-[#5D6472] focus:border-white/30 focus:outline-none"
          />
          <button
            type="submit"
            disabled={loading || !query.trim()}
            className="inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold text-white transition-opacity disabled:opacity-45 whitespace-nowrap shrink-0"
            style={{ backgroundColor: accentHex }}
          >
            {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Globe className="h-3.5 w-3.5" />}
            {loading ? "Researching..." : "Run Research"}
          </button>
        </div>
        {error && <p className="text-xs text-red-400">{error}</p>}
      </form>

      {entries.length === 0 ? (
        <div className="rounded-xl border border-white/8 bg-[#0D0F14] p-8 text-center text-sm text-[#8E95A4]">
          Search results and cited sources will appear here with direct links to original pages.
        </div>
      ) : (
        <div className="space-y-4">
          {entries.map((entry) => (
            <article key={entry.id} className="spider-panel rounded-xl p-5">
              <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2 border-b border-white/8 pb-2.5">
                <h3 className="font-display text-base font-semibold text-white">{entry.query}</h3>
                <span className="text-xs text-[#5D6472] tabular-nums">
                  {new Date(entry.timestamp).toLocaleTimeString()}
                </span>
              </div>
              <MarkdownRenderer content={entry.summary} />

              {entry.sources.length > 0 && (
                <div className="mt-4 border-t border-white/8 pt-3">
                  <p className="mb-2 text-xs font-medium text-[#8E95A4]">Verified Sources</p>
                  <div className="flex flex-wrap gap-x-4 gap-y-2">
                    {entry.sources.map((src, idx) => (
                      <a
                        key={`${entry.id}-${idx}`}
                        href={src.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs text-[#C7CCD6] underline decoration-white/20 underline-offset-2 transition-colors hover:text-white"
                      >
                        <ExternalLink className="h-3 w-3 shrink-0" />
                        <span className="max-w-xs truncate">{src.title}</span>
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
};
