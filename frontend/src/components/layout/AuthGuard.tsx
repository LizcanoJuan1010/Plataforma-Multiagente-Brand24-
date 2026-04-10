"use client";

import { useAuth } from "@/contexts/AuthContext";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";

const PUBLIC_PATHS = new Set(["/login", "/paloma-os/embed"]);

export function AuthGuard({ children }: { children: React.ReactNode }) {
  const { status } = useAuth();
  const pathname = usePathname();
  const router = useRouter();

  const isPublic = PUBLIC_PATHS.has(pathname);

  useEffect(() => {
    if (status === "unauthenticated" && !isPublic) {
      router.replace("/login");
    }
  }, [status, isPublic, router]);

  // While loading, show nothing (avoids flash of content)
  if (status === "loading" && !isPublic) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-campaign-bg dark:bg-background">
        <div className="animate-spin h-8 w-8 border-4 border-campaign-primary border-t-transparent rounded-full" />
      </div>
    );
  }

  // Not authenticated and not on a public page — wait for redirect
  if (status === "unauthenticated" && !isPublic) {
    return null;
  }

  return <>{children}</>;
}
