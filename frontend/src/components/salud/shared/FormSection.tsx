"use client";

import React, { useState } from "react";
import { ChevronDown, type LucideIcon } from "lucide-react";

interface FormSectionProps {
  title: string;
  description?: string;
  icon?: LucideIcon;
  defaultOpen?: boolean;
  collapsible?: boolean;
  children: React.ReactNode;
}

export default function FormSection({
  title,
  description,
  icon: Icon,
  defaultOpen = true,
  collapsible = true,
  children,
}: FormSectionProps) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/50 overflow-hidden">
      <button
        type="button"
        onClick={() => collapsible && setOpen(!open)}
        className={`flex items-center justify-between w-full px-5 py-4 text-left ${
          collapsible ? "cursor-pointer hover:bg-slate-800/30" : "cursor-default"
        } transition-colors`}
      >
        <div className="flex items-center gap-3">
          {Icon && (
            <div className="flex items-center justify-center w-8 h-8 rounded-lg bg-blue-500/10">
              <Icon size={16} className="text-blue-400" />
            </div>
          )}
          <div>
            <h3 className="text-sm font-semibold text-slate-100">{title}</h3>
            {description && (
              <p className="text-xs text-slate-400 mt-0.5">{description}</p>
            )}
          </div>
        </div>
        {collapsible && (
          <ChevronDown
            size={16}
            className={`text-slate-400 transition-transform duration-200 ${
              open ? "rotate-180" : ""
            }`}
          />
        )}
      </button>
      {open && (
        <div className="px-5 pb-5 pt-1 border-t border-slate-800/50">
          {children}
        </div>
      )}
    </div>
  );
}
