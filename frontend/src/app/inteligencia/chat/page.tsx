"use client";

import { Suspense } from "react";
import dynamic from "next/dynamic";

const IntelChatView = dynamic(
  () => import("@/components/inteligencia/IntelChatView").then((m) => m.IntelChatView),
  { ssr: false }
);

export default function IntelChatPage() {
  return (
    <Suspense fallback={<div className="w-full h-full bg-[#080E1A]" />}>
      <div className="flex flex-col w-full h-full bg-[#080E1A] overflow-hidden">
        <IntelChatView />
      </div>
    </Suspense>
  );
}
