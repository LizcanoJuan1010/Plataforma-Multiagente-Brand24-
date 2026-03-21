"use client";

import { useState } from "react";
import { UserPlus, Key, Mail, Shield, Loader2, Eye, EyeOff } from "lucide-react";
import { createNewUserAction } from "@/lib/actions";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { createUserSchema } from "@/lib/validations";

export function UserManagementClient() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState("Admin");
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const validation = createUserSchema.safeParse({ email, password, role });
    if (!validation.success) {
      toast.error(validation.error.issues[0]?.message || "Datos invalidos");
      return;
    }

    setLoading(true);

    try {
      const result = await createNewUserAction(email, password, role);
      if (result.success) {
        toast.success("Credencial generada exitosamente");
        setEmail("");
        setPassword("");
        router.refresh();
      } else {
        toast.error(result.error || "Error desconocido al crear usuario");
      }
    } catch (e: any) {
      toast.error(e.message || "Error al conectar con el servidor");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-white/80 dark:bg-[#162036] rounded-[32px] shadow-xl shadow-campaign-primary/5 border border-gray-100 dark:border-[#1e3054] overflow-hidden sticky top-8">
      <div className="p-8 bg-campaign-dark dark:bg-[#0f1729] text-white relative overflow-hidden border-b border-transparent dark:border-[#1e3054]">
        {/* Decorative Grid - CSS pattern */}
        <div className="absolute inset-0 opacity-10" style={{ backgroundImage: 'radial-gradient(circle, rgba(255,255,255,0.15) 1px, transparent 1px)', backgroundSize: '12px 12px' }}></div>

        <div className="relative z-10">
          <h2 className="text-xl font-black tracking-tight flex items-center">
            <UserPlus size={20} className="mr-3 text-campaign-yellow" />
            Nueva Credencial
          </h2>
          <p className="text-[10px] font-black uppercase tracking-[0.2em] text-white/50 mt-1">Alta de operadores territoriales</p>
        </div>
      </div>

      <div className="p-8">
        <form onSubmit={handleSubmit} className="space-y-5">

           <div>
             <label className="block text-[10px] font-black uppercase tracking-[0.2em] text-campaign-text-sec mb-2 ml-1">Correo Institucional</label>
             <div className="relative">
               <Mail size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-300 dark:text-slate-500" />
               <input
                 type="email"
                 value={email}
                 onChange={(e) => setEmail(e.target.value)}
                 className="w-full bg-gray-50 dark:bg-[#0f1729] border border-gray-100 dark:border-[#1e3054] rounded-2xl px-12 py-3.5 text-sm font-bold text-campaign-dark dark:text-foreground focus:bg-white dark:focus:bg-[#162036] focus:ring-2 focus:ring-campaign-primary/20 dark:focus:ring-[#4A7AE5]/20 focus:border-campaign-primary/30 dark:focus:border-[#4A7AE5]/30 transition-all outline-none"
                 placeholder="ejemplo@palomavalencia.com"
                 required
               />
             </div>
           </div>

           <div>
             <label className="block text-[10px] font-black uppercase tracking-[0.2em] text-campaign-text-sec mb-2 ml-1">Contrasena de Acceso</label>
             <div className="relative">
               <Key size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-300 dark:text-slate-500" />
               <input
                 type={showPassword ? "text" : "password"}
                 value={password}
                 onChange={(e) => setPassword(e.target.value)}
                 className="w-full bg-gray-50 dark:bg-[#0f1729] border border-gray-100 dark:border-[#1e3054] rounded-2xl px-12 py-3.5 pr-12 text-sm font-bold text-campaign-dark dark:text-foreground focus:bg-white dark:focus:bg-[#162036] focus:ring-2 focus:ring-campaign-primary/20 dark:focus:ring-[#4A7AE5]/20 focus:border-campaign-primary/30 dark:focus:border-[#4A7AE5]/30 transition-all outline-none tabular-nums"
                 placeholder="••••••••••••"
                 required
               />
               <button
                 type="button"
                 onClick={() => setShowPassword((v) => !v)}
                 className="absolute right-4 top-1/2 -translate-y-1/2 text-gray-300 dark:text-slate-500 hover:text-campaign-primary dark:hover:text-[#4A7AE5] transition-colors"
                 tabIndex={-1}
               >
                 {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
               </button>
             </div>
           </div>

           <div>
             <label className="block text-[10px] font-black uppercase tracking-[0.2em] text-campaign-text-sec mb-2 ml-1">Nivel de Privilegio</label>
             <div className="relative">
               <Shield size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-300 dark:text-slate-500" />
               <select
                 value={role}
                 onChange={(e) => setRole(e.target.value)}
                 className="w-full bg-gray-50 dark:bg-[#0f1729] border border-gray-100 dark:border-[#1e3054] rounded-2xl px-12 py-3.5 text-sm font-black text-campaign-dark dark:text-foreground focus:bg-white dark:focus:bg-[#162036] focus:ring-2 focus:ring-campaign-primary/20 dark:focus:ring-[#4A7AE5]/20 outline-none cursor-pointer appearance-none"
               >
                 <option value="Admin">Administrador General</option>
                 <option value="Jefe_Campana">Jefe de Campana (Full Access)</option>
               </select>
             </div>
           </div>

           <button
             type="submit"
             disabled={loading}
             className="w-full py-4 bg-campaign-primary dark:bg-[#4A7AE5] text-white rounded-[18px] text-xs font-black uppercase tracking-[0.2em] shadow-lg shadow-campaign-primary/20 hover:bg-campaign-dark dark:hover:bg-[#1F3F78] hover:shadow-xl hover:-translate-y-0.5 transition-all active:scale-95 disabled:bg-gray-200 dark:disabled:bg-[#1c2a47] disabled:shadow-none disabled:translate-y-0"
           >
             {loading ? <Loader2 size={18} className="animate-spin mx-auto" /> : "Registrar Operador"}
           </button>
        </form>
      </div>
    </div>
  );
}
