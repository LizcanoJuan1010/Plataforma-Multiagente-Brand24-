"use client";

import { useState } from "react";

export default function TerritorioPage() {
  const [loaded, setLoaded] = useState(false);

  return (
    <div className="w-full h-screen relative">
      {!loaded && (
        <div className="absolute inset-0 bg-[#080E1A] flex flex-col items-center justify-center z-10 gap-4">
          <div className="w-8 h-8 border-2 border-cyan-400 border-t-transparent rounded-full animate-spin" />
          <p className="text-slate-400 text-sm">Cargando mapa territorial...</p>
          <p className="text-slate-600 text-xs">Esto puede tardar hasta 60 segundos la primera vez</p>
        </div>
      )}
      <iframe
        src="/territorio/embed"
        className="w-full h-full border-0"
        title="Analisis Territorial - Mapa de Puestos"
        onLoad={() => setLoaded(true)}
      />
    </div>
  );
}
