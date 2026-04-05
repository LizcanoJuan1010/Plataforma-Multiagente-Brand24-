import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { redirect } from "next/navigation";
import { Settings } from "lucide-react";
import { AjustesTabs } from "./AjustesTabs";

export default async function AjustesPage() {
  const session = await getServerSession(authOptions);

  if (!session || session.user.role !== "Jefe_Campana") {
    redirect("/dashboard");
  }

  return (
    <div className="space-y-6 sm:space-y-8 pb-24 sm:pb-12 font-sans px-3 sm:px-4">
      <div>
        <div className="flex items-center space-x-3 mb-2">
          <div className="p-2 bg-campaign-primary/10 dark:bg-[#4A7AE5]/15 text-campaign-primary dark:text-[#4A7AE5] rounded-lg">
            <Settings size={20} />
          </div>
          <span className="text-[10px] font-black uppercase tracking-[0.3em] text-campaign-primary dark:text-[#4A7AE5]">
            Configuracion
          </span>
        </div>
        <h1 className="text-2xl sm:text-4xl font-black text-campaign-dark dark:text-[#f1f5f9] tracking-tight">
          Ajustes de Plataforma
        </h1>
        <p className="text-xs sm:text-sm text-campaign-text-sec mt-1.5 sm:mt-2 font-medium">
          Preferencias visuales, conexiones API y servidores MCP.
        </p>
      </div>

      <AjustesTabs />
    </div>
  );
}
