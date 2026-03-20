"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";

function PalomaOSEmbed() {
  const searchParams = useSearchParams();
  const agent = searchParams.get("agent");
  const cacheBust = Date.now();
  const src = agent
    ? `/paloma-os/embed?agent=${agent}&_t=${cacheBust}`
    : `/paloma-os/embed?_t=${cacheBust}`;
  const [backendReady, setBackendReady] = useState<boolean | null>(null);

  useEffect(() => {
    fetch("/api/agents")
      .then((res) => setBackendReady(res.ok))
      .catch(() => setBackendReady(false));
  }, []);

  if (backendReady === null) {
    return (
      <div className="w-full h-screen bg-[#080E1A] flex items-center justify-center">
        <div className="text-center">
          <div className="w-8 h-8 border-2 border-cyan-400 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
          <p className="text-sm text-slate-400">Conectando con PalomaOS...</p>
        </div>
      </div>
    );
  }

  if (!backendReady) {
    return (
      <div className="w-full h-screen bg-[#080E1A] flex items-center justify-center">
        <div className="text-center max-w-md">
          <div className="w-12 h-12 rounded-xl bg-red-500/10 border border-red-500/20 flex items-center justify-center mx-auto mb-4">
            <svg className="w-6 h-6 text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
          </div>
          <p className="text-red-400 font-semibold mb-2">PalomaOS no disponible</p>
          <p className="text-sm text-slate-400 mb-4">
            El servidor de agentes IA no esta respondiendo. Verifica que el servicio este activo.
          </p>
          <button
            onClick={() => window.location.reload()}
            className="text-cyan-400 text-sm hover:underline font-medium"
          >
            Reintentar
          </button>
        </div>
      </div>
    );
  }

  return (
    <iframe
      src={src}
      className="w-full h-screen border-0"
      allow="clipboard-write"
      title="PalomaOS - Agentes IA"
    />
  );
}

export default function PalomaOSPage() {
  return (
    <Suspense fallback={<div className="w-full h-screen bg-[#080E1A]" />}>
      <PalomaOSEmbed />
    </Suspense>
  );
}
