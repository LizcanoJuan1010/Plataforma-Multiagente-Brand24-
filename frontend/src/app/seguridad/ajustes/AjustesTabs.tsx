"use client";

import { useState } from "react";
import { Palette, Plug, Server } from "lucide-react";
import { PlatformSettings } from "@/app/seguridad/PlatformSettings";
import { ApiConnections } from "@/components/settings/ApiConnections";
import { McpServers } from "@/components/settings/McpServers";

const TABS = [
  { id: "apariencia", label: "Apariencia", icon: Palette },
  { id: "conexiones", label: "Conexiones API", icon: Plug },
  { id: "mcp", label: "Servidores MCP", icon: Server },
] as const;

type TabId = (typeof TABS)[number]["id"];

export function AjustesTabs() {
  const [active, setActive] = useState<TabId>("apariencia");

  return (
    <div>
      {/* Tab bar — horizontal scroll on mobile */}
      <div className="overflow-x-auto -mx-3 sm:mx-0 px-3 sm:px-0 scrollbar-hide">
        <div className="flex gap-1 p-1 bg-gray-100/80 dark:bg-[#0f1729] rounded-xl mb-6 w-max sm:w-auto">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => setActive(id)}
              className={`inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 sm:py-2.5 rounded-lg text-[11px] sm:text-xs font-bold transition-all whitespace-nowrap ${
                active === id
                  ? "bg-white dark:bg-[#162036] text-campaign-primary dark:text-[#4A7AE5] shadow-sm"
                  : "text-campaign-text-sec hover:text-campaign-dark dark:hover:text-slate-300"
              }`}
            >
              <Icon size={14} />
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Tab content */}
      {active === "apariencia" && (
        <div className="max-w-lg">
          <PlatformSettings />
        </div>
      )}
      {active === "conexiones" && <ApiConnections />}
      {active === "mcp" && <McpServers />}
    </div>
  );
}
