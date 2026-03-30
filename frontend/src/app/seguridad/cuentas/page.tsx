import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { redirect } from "next/navigation";
import AccountsPageClient from "./AccountsPageClient";

export default async function CuentasPage() {
  const session = await getServerSession(authOptions);

  if (!session || session.user.role !== "Jefe_Campana") {
    redirect("/dashboard");
  }

  return <AccountsPageClient />;
}
