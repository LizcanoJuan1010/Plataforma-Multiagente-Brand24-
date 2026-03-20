"use client";

interface ThinkingIndicatorProps {
  text: string;
}

export function ThinkingIndicator({ text }: ThinkingIndicatorProps) {
  if (!text) return null;

  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <div className="flex gap-1">
        <span className="w-2 h-2 bg-cyan-400 rounded-full animate-bounce [animation-delay:0ms]" />
        <span className="w-2 h-2 bg-cyan-400 rounded-full animate-bounce [animation-delay:150ms]" />
        <span className="w-2 h-2 bg-cyan-400 rounded-full animate-bounce [animation-delay:300ms]" />
      </div>
      <span className="text-sm text-slate-400 italic">{text}</span>
    </div>
  );
}
