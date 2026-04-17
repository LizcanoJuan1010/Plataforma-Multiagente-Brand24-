"use client";

import { ReactNode, useEffect } from "react";
import { X } from "lucide-react";

interface DetailModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  icon?: ReactNode;
  children: ReactNode;
  maxWidth?: string;
}

export function DetailModal({
  open, onClose, title, subtitle, icon, children, maxWidth = "max-w-3xl",
}: DetailModalProps) {
  useEffect(() => {
    if (!open) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handleEsc);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", handleEsc);
      document.body.style.overflow = "";
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className={`bg-[#0f1729] rounded-2xl border border-[#1e3054] w-full ${maxWidth} max-h-[85vh] flex flex-col overflow-hidden`}>
        {/* Header */}
        <div className="flex items-start justify-between p-5 border-b border-[#1e3054]">
          <div className="flex items-center gap-3">
            {icon && <div className="p-2 rounded-xl bg-[#4A7AE5]/10 border border-[#4A7AE5]/20 text-[#4A7AE5]">{icon}</div>}
            <div>
              <h3 className="text-base font-black text-white">{title}</h3>
              {subtitle && <p className="text-[10px] uppercase tracking-wider font-bold text-slate-500 mt-0.5">{subtitle}</p>}
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-white/10 text-slate-400 transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto flex-1 min-h-0">{children}</div>
      </div>
    </div>
  );
}
