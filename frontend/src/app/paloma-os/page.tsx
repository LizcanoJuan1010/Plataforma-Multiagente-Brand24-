"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { OrchestratorChatView } from "@/components/paloma-os/OrchestratorChatView";

function PalomaOSApp() {
  const searchParams = useSearchParams();
  const messageParam = searchParams.get("message");

  return (
    <div className="flex w-full h-full bg-[#080E1A] overflow-hidden">
      <OrchestratorChatView initialMessage={messageParam || undefined} />
    </div>
  );
}

export default function PalomaOSPage() {
  return (
    <Suspense fallback={<div className="w-full h-full bg-[#080E1A]" />}>
      <PalomaOSApp />
    </Suspense>
  );
}
