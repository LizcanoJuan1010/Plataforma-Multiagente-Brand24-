"use client";

import dynamic from "next/dynamic";

const NeuralCenterContent = dynamic(
  () => import("./NeuralCenterContent").then((m) => m.NeuralCenterContent),
  {
    ssr: false,
    loading: () => (
      <div className="min-h-screen bg-[#080E1A] flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="h-8 w-8 rounded-full border-2 border-cyan-400 border-t-transparent animate-spin" />
          <span className="text-xs text-slate-500 font-mono">
            Iniciando Centro Neural...
          </span>
        </div>
      </div>
    ),
  }
);

export default function NeuralCenterPage() {
  return <NeuralCenterContent />;
}
