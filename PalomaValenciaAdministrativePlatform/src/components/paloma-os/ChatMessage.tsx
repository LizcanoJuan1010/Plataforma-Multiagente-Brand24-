"use client";

import ReactMarkdown from "react-markdown";
import type { ChatMessage as ChatMessageType } from "@/types/paloma-os";
import { ToolPipeline } from "./ToolPipeline";

interface ChatMessageProps {
  message: ChatMessageType;
  isLast?: boolean;
  isStreaming?: boolean;
}

export function ChatMessage({ message, isLast, isStreaming }: ChatMessageProps) {
  const showCursor = isLast && isStreaming;

  if (message.role === "user") {
    return (
      <div className="flex justify-end">
        <div className="max-w-[80%] px-4 py-3 rounded-2xl bg-cyan-500/10 border border-cyan-500/20">
          <p className="text-sm text-white whitespace-pre-wrap">{message.content}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex justify-start">
      <div className="max-w-[85%] min-w-0">
        {message.tools && message.tools.length > 0 && (
          <ToolPipeline tools={message.tools} />
        )}
        {message.content ? (
          <div className="px-4 py-3 rounded-2xl bg-[#0f1729] border border-[#1e3054] transition-all duration-150">
            <div className="text-sm text-white prose prose-invert prose-sm max-w-none prose-p:my-1 prose-headings:my-2 prose-ul:my-1 prose-ol:my-1 prose-li:my-0.5 prose-pre:bg-[#080E1A] prose-pre:border prose-pre:border-[#1e3054] prose-code:text-cyan-300">
              <ReactMarkdown>{message.content}</ReactMarkdown>
              {showCursor && <TypingCursor />}
            </div>
          </div>
        ) : showCursor ? (
          <div className="px-4 py-3 rounded-2xl bg-[#0f1729] border border-[#1e3054]">
            <TypingCursor />
          </div>
        ) : null}
      </div>
    </div>
  );
}

function TypingCursor() {
  return (
    <span className="inline-flex items-center ml-1 align-middle">
      <span
        className="inline-block w-[3px] h-[18px] rounded-full bg-cyan-400"
        style={{
          animation: "typing-blink 0.8s ease-in-out infinite",
        }}
      />
      <style jsx>{`
        @keyframes typing-blink {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.15; }
        }
      `}</style>
    </span>
  );
}
