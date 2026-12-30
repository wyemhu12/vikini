// /app/features/chat/components/BubbleMarkdown.tsx
"use client";

import React, { useEffect, useMemo, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeRaw from "rehype-raw";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import dynamic from "next/dynamic";
import SmartCode, { BubbleStreamingContext, extractText } from "./SmartCode";
import { EXTENDED_TAG_NAMES } from "./markdownConfig";
import {
  getCachedRehypeHighlight,
  hasHighlightableCodeBlock,
  loadRehypeHighlight,
  type RehypeHighlightPlugin,
} from "./codeHighlighter";
import { useLanguage } from "../hooks/useLanguage";
import { SafeMarkdownImage } from "@/app/components/SafeMarkdownImage";
import { sanitizeUrl } from "@/lib/utils/xssProtection";

interface MarkdownChildrenProps {
  children?: React.ReactNode;
}
interface MarkdownLinkProps extends MarkdownChildrenProps {
  href?: string;
}
interface CodeProps {
  inline?: boolean;
  className?: string;
  children?: React.ReactNode;
}
interface ReactElementProps {
  className?: string;
  children?: React.ReactNode;
}
interface ChartData {
  type: string;
  chartType?: string;
  title?: string;
  data: Array<Record<string, string | number>>;
  xKey: string;
  yKeys: string[];
  colors?: string[];
}

function ChartLoadingFallback() {
  const { t } = useLanguage();
  return (
    <div className="w-full h-64 flex items-center justify-center bg-(--raised) rounded-xl animate-pulse">
      <span className="text-sm text-(--muted)">{t("loadingChart")}</span>
    </div>
  );
}

const ChartTool = dynamic(() => import("./ChartTool"), {
  loading: () => <ChartLoadingFallback />,
  ssr: false,
});

function ScrollableTableWrapper({ children }: MarkdownChildrenProps) {
  const { t } = useLanguage();
  return (
    <div
      tabIndex={0}
      role="region"
      aria-label={t("markdownTableScrollLabel")}
      className="overflow-x-auto my-4 rounded-lg border border-(--line) bg-(--surface) focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
    >
      <table className="w-full text-left text-sm">{children}</table>
    </div>
  );
}

function parseChart(textContent: string): ChartData | null {
  const start = textContent.indexOf("{");
  const end = textContent.lastIndexOf("}");
  if (start === -1 || end <= start) return null;
  const slice = textContent.slice(start, end + 1);
  if (!slice.includes("chart")) return null;
  try {
    const parsed = JSON.parse(slice) as ChartData;
    if (parsed.type === "chart" && parsed.data && parsed.xKey && parsed.yKeys) return parsed;
  } catch {
    /* Ignore JSON parse errors */
  }
  return null;
}

function CodeRenderer({ inline, className, children }: CodeProps) {
  return (
    <SmartCode inline={inline ?? true} className={className}>
      {children}
    </SmartCode>
  );
}

function PreBlock({ children }: MarkdownChildrenProps) {
  if (React.isValidElement(children)) {
    const childProps = (children.props || {}) as ReactElementProps;
    const className = childProps.className || "";
    // react-markdown v10 passes our custom `code` component as the child type (not "code"),
    // so fenced blocks without a language must be detected via CodeRenderer too.
    if (children.type === "code" || children.type === CodeRenderer || Boolean(className)) {
      if (className.includes("language-json")) {
        const chart = parseChart(extractText(childProps.children));
        if (chart) return <ChartTool {...chart} />;
      }
      return (
        <SmartCode inline={false} className={className}>
          {childProps.children}
        </SmartCode>
      );
    }
  }
  return <pre>{children}</pre>;
}

const mdComponents = {
  code: CodeRenderer,
  pre: PreBlock,
  p: ({ children }: MarkdownChildrenProps) => (
    <p className="mb-4 last:mb-0 leading-[1.7] break-words">{children}</p>
  ),
  h1: ({ children }: MarkdownChildrenProps) => (
    <h2 className="mt-8 mb-4 text-xl md:text-2xl font-bold tracking-tight text-(--text) border-b border-(--line) pb-2">
      {children}
    </h2>
  ),
  h2: ({ children }: MarkdownChildrenProps) => (
    <h3 className="mt-7 mb-3 text-lg md:text-xl font-semibold tracking-tight text-(--text)">
      {children}
    </h3>
  ),
  h3: ({ children }: MarkdownChildrenProps) => (
    <h4 className="mt-6 mb-2 text-base font-semibold text-(--text)">{children}</h4>
  ),
  h4: ({ children }: MarkdownChildrenProps) => (
    <h5 className="mt-5 mb-2 text-sm font-semibold text-(--text)">{children}</h5>
  ),
  h5: ({ children }: MarkdownChildrenProps) => (
    <h6 className="mt-4 mb-1.5 text-sm font-medium text-(--text)">{children}</h6>
  ),
  h6: ({ children }: MarkdownChildrenProps) => (
    <h6 className="mt-4 mb-1.5 text-xs font-medium text-(--muted)">{children}</h6>
  ),
  blockquote: ({ children }: MarkdownChildrenProps) => (
    <blockquote className="border-l-2 border-(--accent)/60 pl-4 py-1 my-4 text-(--muted) italic">
      {children}
    </blockquote>
  ),
  ul: ({ children }: MarkdownChildrenProps) => (
    <ul className="my-4 pl-5 list-disc space-y-1.5 [&_ul]:my-1.5 [&_ol]:my-1.5">{children}</ul>
  ),
  ol: ({ children }: MarkdownChildrenProps) => (
    <ol className="my-4 pl-5 list-decimal space-y-1.5 [&_ul]:my-1.5 [&_ol]:my-1.5">{children}</ol>
  ),
  li: ({ children }: MarkdownChildrenProps) => <li className="leading-[1.7] pl-1">{children}</li>,
  hr: () => <hr className="my-5 border-0 border-t border-(--line)/70" />,
  a: ({ href, children }: MarkdownLinkProps) => (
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
  table: ScrollableTableWrapper,
  thead: ({ children }: MarkdownChildrenProps) => (
    <thead className="bg-(--raised) font-bold text-xs text-(--muted)">{children}</thead>
  ),
  th: ({ children }: MarkdownChildrenProps) => (
    <th className="px-4 py-3 border-b border-(--line) text-(--text) whitespace-nowrap">
      {children}
    </th>
  ),
  td: ({ children }: MarkdownChildrenProps) => (
    <td className="px-4 py-3 border-b border-(--line) text-(--muted) min-w-[80px]">{children}</td>
  ),
};

const SANITIZE_SCHEMA = {
  ...defaultSchema,
  tagNames: [...(defaultSchema.tagNames || []), ...EXTENDED_TAG_NAMES],
};

const REMARK_PLUGINS: React.ComponentProps<typeof ReactMarkdown>["remarkPlugins"] = [remarkGfm];
const REHYPE_PLUGINS_BASE: React.ComponentProps<typeof ReactMarkdown>["rehypePlugins"] = [
  rehypeRaw,
  [rehypeSanitize, SANITIZE_SCHEMA],
];

export interface BubbleMarkdownProps {
  content: string;
  isBot?: boolean;
  isStreaming?: boolean;
  isLastAssistant?: boolean;
  showInlineCursor?: boolean;
  className?: string;
}

export const BubbleMarkdown = React.memo(function BubbleMarkdown({
  content,
  isBot = true,
  isStreaming = false,
  isLastAssistant = false,
  showInlineCursor,
  className = "",
}: BubbleMarkdownProps) {
  const needsHighlight = isBot !== false && !isStreaming && hasHighlightableCodeBlock(content);
  const [highlightPlugin, setHighlightPlugin] = useState<RehypeHighlightPlugin | null>(() =>
    getCachedRehypeHighlight()
  );

  useEffect(() => {
    if (!needsHighlight) return;
    const cached = getCachedRehypeHighlight();
    if (cached) {
      setHighlightPlugin((prev: RehypeHighlightPlugin | null) => (prev === cached ? prev : cached));
      return;
    }
    let cancelled = false;
    void loadRehypeHighlight()
      .then((plugin) => {
        if (!cancelled) {
          // Wrap in updater arrow so React stores the function plugin rather than invoking it
          setHighlightPlugin(() => plugin);
        }
      })
      .catch(() => {
        // Keep plain code rendering on transient chunk load failure (cache reset allows retry)
      });
    return () => {
      cancelled = true;
    };
  }, [needsHighlight]);

  const rehypePlugins = useMemo<React.ComponentProps<typeof ReactMarkdown>["rehypePlugins"]>(
    () =>
      needsHighlight && highlightPlugin
        ? [...REHYPE_PLUGINS_BASE, highlightPlugin]
        : REHYPE_PLUGINS_BASE,
    [highlightPlugin, needsHighlight]
  );

  if (isBot === false) {
    return <span className={`whitespace-pre-wrap wrap-anywhere ${className}`}>{content}</span>;
  }

  const activeStreaming = Boolean(isStreaming && isLastAssistant);
  const inlineCursorActive =
    showInlineCursor !== undefined
      ? Boolean(showInlineCursor && content.trim())
      : Boolean(activeStreaming && content.trim());

  return (
    <BubbleStreamingContext.Provider value={activeStreaming}>
      <div
        className={`chat-markdown-container chat-markdown w-full overflow-hidden text-[0.9375rem] md:text-base leading-[1.7] [&>*:first-child]:mt-0 [&>*:last-child]:mb-0 ${
          inlineCursorActive ? "chat-markdown-streaming" : ""
        } ${className}`}
      >
        <ReactMarkdown
          remarkPlugins={REMARK_PLUGINS}
          rehypePlugins={rehypePlugins}
          components={mdComponents}
        >
          {content}
        </ReactMarkdown>
      </div>
    </BubbleStreamingContext.Provider>
  );
});

export default BubbleMarkdown;
