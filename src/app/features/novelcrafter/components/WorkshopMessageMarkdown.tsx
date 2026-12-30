// /app/features/novelcrafter/components/WorkshopMessageMarkdown.tsx
"use client";

import React from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { SafeMarkdownImage } from "@/app/components/SafeMarkdownImage";
import { sanitizeUrl } from "@/lib/utils/xssProtection";

interface WorkshopMessageMarkdownProps {
  content: string;
}

export const WorkshopMessageMarkdown = React.memo(function WorkshopMessageMarkdown({
  content,
}: WorkshopMessageMarkdownProps) {
  return (
    <div className="space-y-2 text-sm leading-relaxed text-(--text) break-words">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          h1: ({ children }) => (
            <h3 className="text-sm font-semibold text-(--text) pt-1">{children}</h3>
          ),
          h2: ({ children }) => (
            <h4 className="text-sm font-semibold text-(--text) pt-1">{children}</h4>
          ),
          h3: ({ children }) => (
            <h5 className="text-xs font-semibold text-(--text) tracking-wide pt-0.5">{children}</h5>
          ),
          p: ({ children }) => <p className="leading-relaxed">{children}</p>,
          ul: ({ children }) => (
            <ul className="list-disc pl-4 space-y-1 marker:text-(--accent)">{children}</ul>
          ),
          ol: ({ children }) => (
            <ol className="list-decimal pl-4 space-y-1 marker:text-(--muted)">{children}</ol>
          ),
          li: ({ children }) => <li className="leading-relaxed">{children}</li>,
          blockquote: ({ children }) => (
            <blockquote className="rounded-r-lg border-l-2 border-(--accent) bg-(--bg)/70 px-3 py-2 text-(--text) italic">
              {children}
            </blockquote>
          ),
          strong: ({ children }) => (
            <strong className="font-semibold text-(--text)">{children}</strong>
          ),
          code: ({ children }) => (
            <code className="rounded bg-(--bg) border border-(--line) px-1 py-0.5 text-xs font-mono text-(--text)">
              {children}
            </code>
          ),
          table: ({ children }) => (
            <div className="overflow-x-auto rounded-lg border border-(--line)">
              <table className="w-full text-xs text-left border-collapse">{children}</table>
            </div>
          ),
          th: ({ children }) => (
            <th className="border-b border-(--line) bg-(--raised) px-2 py-1 font-semibold text-(--text)">
              {children}
            </th>
          ),
          td: ({ children }) => (
            <td className="border-b border-(--line)/60 px-2 py-1 text-(--muted)">{children}</td>
          ),
          hr: () => <hr className="border-(--line) my-2" />,
          a: ({ href, children }) => (
            <a
              href={sanitizeUrl(href)}
              target="_blank"
              rel="noopener noreferrer"
              className="text-(--accent) hover:underline break-all"
            >
              {children}
            </a>
          ),
          img: SafeMarkdownImage,
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
});
