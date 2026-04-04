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

          // Intercept chart-json blocks → render as interactive chart
          if (language === "chart-json") {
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
              const config = JSON.parse(raw);
              if (config?.type && config?.data) {
                return <ChatChart config={config} />;
              }
            } catch {
              // If parsing fails, fall through to code block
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
