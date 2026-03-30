"use client";

import { Suspense } from "react";
import { AstrologiaChatView } from "@/components/astrologia/AstrologiaChatView";

export default function AstrologiaPage() {
  return (
    <Suspense fallback={<div className="w-full h-screen bg-[#080E1A]" />}>
      <AstrologiaChatView />
    </Suspense>
  );
}
