"use client";

import React, { useState, useRef, useCallback } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeHighlight from "rehype-highlight";
import { Check, Copy } from "lucide-react";
import { ChatChart } from "./ChatChart";
import "highlight.js/styles/github-dark-dimmed.css";

// ─── Code Block with copy button + language label ───

function CodeBlock({
  children,
  language,
}: {
  children: React.ReactNode;
  language: string;
}) {
  const preRef = useRef<HTMLPreElement>(null);
  const [copied, setCopied] = useState(false);

  const handleCopy = useCallback(async () => {
    const text = preRef.current?.textContent || "";
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }, []);

  return (
    <div className="relative group my-3 rounded-lg overflow-hidden border border-[#1e3054]">
      {/* Header bar with language + copy */}
      <div className="flex items-center justify-between px-3 py-1.5 bg-[#0a1628] border-b border-[#1e3054]">
        <span className="text-[10px] font-mono text-slate-500 uppercase tracking-wider">
          {language || "code"}
        </span>
        <button
          onClick={handleCopy}
          className="flex items-center gap-1 px-2 py-0.5 rounded text-[10px] text-slate-500 hover:text-white hover:bg-white/10 transition-all"
        >
          {copied ? (
            <>
              <Check size={10} className="text-green-400" />
              <span className="text-green-400">Copiado</span>
            </>
          ) : (
            <>
              <Copy size={10} />
              <span>Copiar</span>
            </>
          )}
        </button>
      </div>
      <pre
        ref={preRef}
        className="!m-0 !rounded-none !border-0 bg-[#080E1A] p-4 overflow-x-auto text-[13px] leading-relaxed"
      >
        {children}
      </pre>
    </div>
  );
}

// ─── Markdown Renderer ───

interface MarkdownRendererProps {
  children: string;
  accentColor?: "cyan" | "purple";
}

export function MarkdownRenderer({
  children,
  accentColor = "cyan",
}: MarkdownRendererProps) {
  const isCyan = accentColor === "cyan";

  const inlineCodeClass = isCyan
    ? "text-cyan-300 bg-cyan-500/10"
    : "text-purple-300 bg-purple-500/10";

  const linkClass = isCyan
    ? "text-cyan-400 hover:text-cyan-300"
    : "text-purple-400 hover:text-purple-300";

  const checkboxAccent = isCyan ? "accent-cyan-500" : "accent-purple-500";

  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      rehypePlugins={[[rehypeHighlight, { ignoreMissing: true }]]}
      skipHtml
      components={{
        // ── Code blocks (with chart-json detection) ──
        pre: ({ children: preChildren }) => {
          let language = "";
          React.Children.forEach(preChildren, (child) => {
            if (React.isValidElement(child)) {
              const cn = (child.props as Record<string, unknown>).className;
              if (typeof cn === "string") {
                const m = cn.match(/language-(\w+(?:-\w+)*)/);
                if (m) language = m[1];
              }
            }
          });

          // Intercept chart-json OR json blocks con forma de chart → render as interactive chart
          if (language === "chart-json" || language === "json" || language === "") {
            try {
              // Extract raw text from the code children
              let raw = "";
              React.Children.forEach(preChildren, (child) => {
                if (React.isValidElement(child)) {
                  const extractText = (node: React.ReactNode): string => {
                    if (typeof node === "string") return node;
                    if (Array.isArray(node)) return node.map(extractText).join("");
                    if (React.isValidElement(node))
                      return extractText((node.props as Record<string, unknown>).children as React.ReactNode);
                    return "";
                  };
                  raw = extractText((child.props as Record<string, unknown>).children as React.ReactNode);
                }
              });
              const parsed = JSON.parse(raw);

              // Caso A: formato Chart.js nativo {type, data, options}
              if (parsed?.type && parsed?.data) {
                return <ChatChart config={parsed} />;
              }

              // Caso B: LLM escribió args de la tool ({chart_type, title, labels, datasets})
              // → convertir a formato Chart.js antes de renderizar.
              if (parsed?.chart_type && Array.isArray(parsed?.labels) && Array.isArray(parsed?.datasets)) {
                const palette = ["#3B82F6", "#10B981", "#F59E0B", "#8B5CF6", "#EF4444",
                                 "#38BDF8", "#F43F5E", "#A855F7", "#14B8A6", "#FB923C"];
                const type = parsed.chart_type;
                const datasets = (parsed.datasets as Array<{label?: string; data?: number[]}>).map((ds, i) => {
                  const color = palette[i % palette.length];
                  const dataArr = Array.isArray(ds.data) ? ds.data : [];
                  const base: Record<string, unknown> = {
                    label: typeof ds.label === "string" ? ds.label : `Serie ${i + 1}`,
                    data: dataArr,
                  };
                  if (type === "line") {
                    base.borderColor = color;
                    base.backgroundColor = color + "1A";
                    base.fill = true;
                    base.tension = 0.3;
                  } else if (type === "bar") {
                    base.backgroundColor = color + "33";
                    base.borderColor = color;
                    base.borderWidth = 1;
                  } else if (type === "pie" || type === "doughnut" || type === "polarArea") {
                    base.backgroundColor = dataArr.map((_, j) => palette[j % palette.length] + "99");
                    base.borderColor = dataArr.map((_, j) => palette[j % palette.length]);
                    base.borderWidth = 1;
                  } else if (type === "radar") {
                    base.borderColor = color;
                    base.backgroundColor = color + "1A";
                    base.pointBackgroundColor = color;
                  }
                  return base;
                });
                const config = {
                  type,
                  data: { labels: parsed.labels, datasets },
                  options: {
                    plugins: {
                      title: { display: !!parsed.title, text: parsed.title || "" },
                      legend: { position: "top" },
                    },
                    ...(type === "line" || type === "bar"
                      ? { scales: { y: { beginAtZero: true } } }
                      : {}),
                  },
                  // eslint-disable-next-line @typescript-eslint/no-explicit-any
                } as any;
                return <ChatChart config={config} />;
              }
            } catch {
              // Si no es JSON válido, fall-through al code block
            }
          }

          return <CodeBlock language={language}>{preChildren}</CodeBlock>;
        },

        // ── Inline code vs block code ──
        code: ({ className, children: codeChildren }) => {
          const isBlock = /hljs|language-/.test(className || "");
          if (isBlock) {
            return (
              <code className={className} style={{ background: "transparent" }}>
                {codeChildren}
              </code>
            );
          }
          return (
            <code
              className={`${inlineCodeClass} px-1.5 py-0.5 rounded text-[13px] font-mono`}
            >
              {codeChildren}
            </code>
          );
        },

        // ── Tables ──
        table: ({ children: tableChildren }) => (
          <div className="overflow-x-auto -mx-1 my-4 rounded-lg border border-[#1e3054]">
            <table className="min-w-full border-collapse text-sm">
              {tableChildren}
            </table>
          </div>
        ),

        thead: ({ children: theadChildren }) => (
          <thead className="border-b-2 border-[#1e3054]">{theadChildren}</thead>
        ),

        th: ({ children: thChildren }) => (
          <th className="bg-white/[0.04] font-semibold text-left px-3.5 py-2.5 whitespace-nowrap text-xs uppercase tracking-wide text-slate-300">
            {thChildren}
          </th>
        ),

        td: ({ children: tdChildren }) => (
          <td className="px-3.5 py-2 border-b border-white/[0.05] text-sm text-slate-300">
            {tdChildren}
          </td>
        ),

        // ── Blockquotes as callouts ──
        blockquote: ({ children: bqChildren }) => (
          <blockquote className="border-l-[3px] border-amber-500/60 bg-amber-500/[0.05] rounded-r-lg px-4 py-3 my-4 not-italic text-slate-300">
            {bqChildren}
          </blockquote>
        ),

        // ── Links (open in new tab) ──
        a: ({ href, children: linkChildren }) => (
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="text-blue-400 underline decoration-blue-400/30 underline-offset-2 hover:decoration-blue-400/80 transition-colors"
          >
            {linkChildren}
          </a>
        ),

        // ── Task list checkboxes ──
        input: ({ type, checked }) => {
          if (type === "checkbox") {
            return (
              <input
                type="checkbox"
                checked={checked}
                readOnly
                className={`mr-1.5 rounded border-slate-600 ${checkboxAccent}`}
              />
            );
          }
          return <input type={type} checked={checked} readOnly />;
        },
      }}
    >
      {children}
    </ReactMarkdown>
  );
}
