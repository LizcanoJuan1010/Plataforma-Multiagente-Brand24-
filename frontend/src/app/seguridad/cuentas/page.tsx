import { getSession } from "@/lib/serverAuth";
import { redirect } from "next/navigation";
import AccountsPageClient from "./AccountsPageClient";

export default async function CuentasPage() {
  const session = await getSession();

  if (!session || session.user.role !== "Jefe_Campana") {
    redirect("/dashboard");
  }

  return <AccountsPageClient />;
}
