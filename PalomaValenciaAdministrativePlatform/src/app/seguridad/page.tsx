import { fetchUsersAction } from "@/lib/actions";
import { Users, ShieldCheck, Mail, UserPlus, Key, Trash2, AlertTriangle } from "lucide-react";
import { UserManagementClient } from "@/app/seguridad/UserManagementClient";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { redirect } from "next/navigation";
import Link from "next/link";

export default async function SeguridadPage() {
  const session = await getServerSession(authOptions);

  if (!session || session.user.role !== 'Jefe_Campana') {
    redirect("/dashboard");
  }

  const users = await fetchUsersAction();

  return (
    <div className="space-y-8 pb-12 font-sans px-4">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:justify-between md:items-end gap-6">
        <div>
          <div className="flex items-center space-x-3 mb-2">
            <div className="p-2 bg-campaign-primary/10 dark:bg-[#4A7AE5]/15 text-campaign-primary dark:text-[#4A7AE5] rounded-lg">
              <ShieldCheck size={20} />
            </div>
            <span className="text-[10px] font-black uppercase tracking-[0.3em] text-campaign-primary dark:text-[#4A7AE5]">Sistemas de Control</span>
          </div>
          <h1 className="text-4xl font-black text-campaign-dark dark:text-[#f1f5f9] tracking-tight">Seguridad y Accesos</h1>
          <p className="text-sm text-campaign-text-sec mt-2 font-medium">Gestión de identidades y permisos para el Admin / Analytics Room. Solo accesible por el Jefe de Campaña.</p>
        </div>
        <Link href="/dashboard" className="px-6 py-3 bg-white dark:bg-[#162036] text-campaign-text dark:text-[#f1f5f9] hover:bg-campaign-primary hover:text-white border border-gray-100 dark:border-[#1e3054] rounded-2xl text-xs font-black uppercase tracking-widest transition-all shadow-sm hover:shadow-md flex items-center">
          Volver al Dashboard
        </Link>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-8">

        {/* Users List Container */}
        <div className="xl:col-span-2 space-y-6">
          <div className="bg-white/80 dark:bg-[#162036] rounded-[32px] shadow-sm border border-gray-100 dark:border-[#1e3054] overflow-hidden">
            <div className="p-8 border-b border-gray-50 dark:border-[#1e3054] flex items-center justify-between">
              <h2 className="text-xl font-black text-campaign-dark dark:text-[#f1f5f9] tracking-tight flex items-center">
                <Users size={20} className="mr-3 text-campaign-primary dark:text-[#4A7AE5]" />
                Usuarios con Acceso
              </h2>
              <span className="text-xs font-black text-campaign-text-sec bg-gray-50 dark:bg-[#0f1729] px-4 py-1.5 rounded-full uppercase tracking-widest border border-gray-100 dark:border-[#1e3054]">
                {users.length} Cuentas Activas
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-gray-50/50 dark:bg-[#0f1729] text-[10px] uppercase tracking-widest text-campaign-text-sec font-black border-b border-gray-50 dark:border-[#1e3054]">
                  <tr>
                    <th className="px-8 py-4">Identificador</th>
                    <th className="px-8 py-4">Correo Electrónico</th>
                    <th className="px-8 py-4">Rol Asignado</th>
                    <th className="px-8 py-4 text-right">Estado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50 dark:divide-[#1e3054]">
                  {users.map(user => (
                    <tr key={user.id} className="hover:bg-gray-50/30 dark:hover:bg-[#1c2a47] transition-colors">
                      <td className="px-8 py-5">
                        <div className="flex items-center">
                          <div className="w-8 h-8 rounded-lg bg-campaign-bg dark:bg-[#0f1729] flex items-center justify-center font-black text-xs text-campaign-primary dark:text-[#4A7AE5] mr-3 shadow-inner">
                            {user.id[0]?.toUpperCase()}
                          </div>
                          <span className="font-bold text-campaign-dark dark:text-[#f1f5f9]">{user.id}</span>
                        </div>
                      </td>
                      <td className="px-8 py-5 font-medium text-campaign-text-sec">
                        <div className="flex items-center">
                          <Mail size={14} className="mr-2 opacity-30" />
                          {user.email}
                        </div>
                      </td>
                      <td className="px-8 py-5">
                        <span className={`px-3 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider border ${user.role === 'Jefe_Campana' ? 'bg-campaign-red/5 dark:bg-[#EF444420] text-campaign-red dark:text-[#F87171] border-campaign-red/10 dark:border-[#EF444440]' : 'bg-campaign-primary/5 dark:bg-[#4A7AE520] text-campaign-primary dark:text-[#4A7AE5] border-campaign-primary/10 dark:border-[#4A7AE540]'
                          }`}>
                          {user.role}
                        </span>
                      </td>
                      <td className="px-8 py-5 text-right">
                        <div className="flex items-center justify-end">
                          <div className="w-1.5 h-1.5 rounded-full bg-green-500 mr-2 shadow-[0_0_8px_rgba(34,197,94,0.5)] animate-pulse"></div>
                          <span className="text-[10px] font-black uppercase tracking-widest text-green-600 dark:text-[#4ADE80]">Activo</span>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Security Warning */}
          <div className="bg-amber-50/50 dark:bg-[#F59E0B15] border border-amber-100 dark:border-[#F59E0B30] rounded-3xl p-6 flex items-start">
            <AlertTriangle size={24} className="text-amber-500 dark:text-[#FBBF24] mr-4 mt-0.5 flex-shrink-0" />
            <div>
              <p className="text-sm font-bold text-amber-800 dark:text-[#FBBF24] leading-relaxed capitalize">Políticas de Seguridad Crítica</p>
              <p className="text-xs text-amber-700/80 dark:text-[#F59E0B]/70 mt-1 font-medium italic">
                Todos los accesos son monitoreados mediante logs de auditoría. La integridad de las contraseñas está garantizada mediante hashing irreversible del lado del servidor. No comparta credenciales fuera del círculo de mando estratégico.
              </p>
            </div>
          </div>
        </div>

        {/* Create User Side Action */}
        <div className="space-y-6">
          <UserManagementClient />
        </div>

      </div>
    </div>
  );
}
