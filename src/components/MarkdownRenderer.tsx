import React, { useState } from "react";
import { Check, Copy } from "lucide-react";

interface MarkdownRendererProps {
  content: string;
}

const CodeBlock: React.FC<{ language: string; code: string }> = ({ language, code }) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // clipboard unavailable
    }
  };

  return (
    <div className="my-3 overflow-hidden rounded-lg border border-white/10 bg-[#08090C]">
      <div className="flex items-center justify-between border-b border-white/10 bg-[#10131A] px-3 py-1.5 text-xs text-[#8E95A4]">
        <span className="font-mono">{language || "code"}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 text-[#D4D8E0] transition-colors hover:text-white whitespace-nowrap shrink-0"
        >
          {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <pre className="spider-scrollbar overflow-x-auto p-3 text-xs leading-relaxed text-[#E6E9EF]">
        <code>{code}</code>
      </pre>
    </div>
  );
};

function renderInline(text: string, keyPrefix: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\(https?:\/\/[^)\s]+\))/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith("**") && token.endsWith("**")) {
      nodes.push(
        <strong key={`${keyPrefix}-b-${idx++}`} className="font-semibold text-white">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith("`") && token.endsWith("`")) {
      nodes.push(
        <code
          key={`${keyPrefix}-c-${idx++}`}
          className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[0.88em] text-[#F1F3F7]"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith("[")) {
      const linkMatch = token.match(/^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/);
      if (linkMatch) {
        nodes.push(
          <a
            key={`${keyPrefix}-a-${idx++}`}
            href={linkMatch[2]}
            target="_blank"
            rel="noopener noreferrer"
            className="underline decoration-white/30 underline-offset-2 transition-colors hover:text-white"
          >
            {linkMatch[1]}
          </a>
        );
      } else {
        nodes.push(token);
      }
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes;
}

export const MarkdownRenderer: React.FC<MarkdownRendererProps> = ({ content }) => {
  const parts = content.split(/```/);

  return (
    <div className="space-y-2 text-[14.5px] leading-relaxed text-[#E6E9EF]">
      {parts.map((part, i) => {
        if (i % 2 === 1) {
          const firstNewline = part.indexOf("\n");
          const language = firstNewline >= 0 ? part.slice(0, firstNewline).trim() : "";
          const code = firstNewline >= 0 ? part.slice(firstNewline + 1).replace(/\n$/, "") : part;
          return <CodeBlock key={`code-${i}`} language={language} code={code} />;
        }

        const lines = part.split("\n");
        const blocks: React.ReactNode[] = [];
        let listItems: string[] = [];

        const flushList = (keyIdx: number) => {
          if (listItems.length === 0) return;
          blocks.push(
            <ul key={`ul-${i}-${keyIdx}`} className="ml-4 list-disc space-y-1 text-[#DCE0E8]">
              {listItems.map((li, liIdx) => (
                <li key={liIdx}>{renderInline(li, `li-${i}-${keyIdx}-${liIdx}`)}</li>
              ))}
            </ul>
          );
          listItems = [];
        };

        lines.forEach((line, lIdx) => {
          const trimmed = line.trim();
          if (!trimmed) {
            flushList(lIdx);
            return;
          }
          if (/^[-*]\s+/.test(trimmed)) {
            listItems.push(trimmed.replace(/^[-*]\s+/, ""));
            return;
          }
          if (/^\d+\.\s+/.test(trimmed)) {
            listItems.push(trimmed.replace(/^\d+\.\s+/, ""));
            return;
          }
          flushList(lIdx);

          if (trimmed.startsWith("### ")) {
            blocks.push(
              <h4 key={`h4-${i}-${lIdx}`} className="pt-1 font-display text-sm font-semibold text-white">
                {renderInline(trimmed.slice(4), `h4-${i}-${lIdx}`)}
              </h4>
            );
          } else if (trimmed.startsWith("## ")) {
            blocks.push(
              <h3 key={`h3-${i}-${lIdx}`} className="pt-2 font-display text-base font-semibold text-white">
                {renderInline(trimmed.slice(3), `h3-${i}-${lIdx}`)}
              </h3>
            );
          } else if (trimmed.startsWith("# ")) {
            blocks.push(
              <h2 key={`h2-${i}-${lIdx}`} className="pt-2 font-display text-lg font-semibold text-white">
                {renderInline(trimmed.slice(2), `h2-${i}-${lIdx}`)}
              </h2>
            );
          } else {
            blocks.push(
              <p key={`p-${i}-${lIdx}`} className="whitespace-pre-wrap">
                {renderInline(line, `p-${i}-${lIdx}`)}
              </p>
            );
          }
        });
        flushList(lines.length);
        return <React.Fragment key={`txt-${i}`}>{blocks}</React.Fragment>;
      })}
    </div>
  );
};
