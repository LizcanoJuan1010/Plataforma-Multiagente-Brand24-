import { fetchUsersAction } from "@/lib/actions";
import { ShieldCheck } from "lucide-react";
import { SecurityDashboard } from "@/app/seguridad/SecurityDashboard";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { redirect } from "next/navigation";

export default async function SeguridadPage() {
  const session = await getServerSession(authOptions);

  if (!session || session.user.role !== "Jefe_Campana") {
    redirect("/dashboard");
  }

  const users = await fetchUsersAction();

  return (
    <div className="space-y-6 pb-8 font-sans px-2 sm:px-4">
      {/* Header */}
      <div>
        <div className="flex items-center gap-2 mb-2">
          <div className="p-2 bg-blue-500/10 text-blue-400 rounded-lg">
            <ShieldCheck size={18} />
          </div>
          <span className="text-[10px] font-black uppercase tracking-[0.2em] text-blue-400">
            Sistemas de Control
          </span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-black text-slate-100 tracking-tight">
          Seguridad y Accesos
        </h1>
        <p className="text-xs sm:text-sm text-slate-400 mt-1">
          Gestion de identidades y permisos. Solo accesible por el Jefe de Campana.
        </p>
      </div>

      <SecurityDashboard initialUsers={users} />
    </div>
  );
}
