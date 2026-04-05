"use client";

import { useState, useMemo } from "react";
import {
  Users,
  UserPlus,
  Mail,
  Key,
  Shield,
  Loader2,
  Eye,
  EyeOff,
  Search,
  MoreVertical,
  Trash2,
  Edit3,
  Power,
  X,
  AlertTriangle,
  Check,
  ChevronDown,
} from "lucide-react";
import { createNewUserAction } from "@/lib/actions";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { createUserSchema } from "@/lib/validations";

interface User {
  id: string;
  email: string;
  role: string;
}

interface Props {
  initialUsers: User[];
}

const ROLE_COLORS: Record<string, { bg: string; text: string; label: string }> = {
  Jefe_Campana: { bg: "bg-rose-500/15", text: "text-rose-400", label: "Jefe de Campana" },
  Admin: { bg: "bg-blue-500/15", text: "text-blue-400", label: "Administrador" },
};

export function SecurityDashboard({ initialUsers }: Props) {
  const router = useRouter();
  const [users, setUsers] = useState(initialUsers);
  const [search, setSearch] = useState("");
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [activeMenu, setActiveMenu] = useState<string | null>(null);

  // Create form
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState("Admin");
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  // Edit modal
  const [editUser, setEditUser] = useState<User | null>(null);
  const [editRole, setEditRole] = useState("");

  const filtered = useMemo(() => {
    if (!search) return users;
    const q = search.toLowerCase();
    return users.filter(
      (u) => u.id.toLowerCase().includes(q) || u.email.toLowerCase().includes(q) || u.role.toLowerCase().includes(q)
    );
  }, [users, search]);

  const handleCreate = async (e: React.FormEvent) => {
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
        toast.success("Usuario creado exitosamente");
        setEmail("");
        setPassword("");
        setShowCreateForm(false);
        router.refresh();
        // Optimistic update
        setUsers((prev) => [...prev, { id: email.split("@")[0], email, role }]);
      } else {
        toast.error(result.error || "Error al crear usuario");
      }
    } catch (err: any) {
      toast.error(err.message || "Error de conexion");
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = (user: User) => {
    if (!confirm(`¿Eliminar a ${user.id}? Esta accion no se puede deshacer.`)) return;
    toast.info("Eliminacion requiere acceso directo a la hoja de datos. Contacta al administrador del sistema.");
  };

  const getInitials = (name: string) => {
    return name.substring(0, 2).toUpperCase();
  };

  const roleInfo = (r: string) => ROLE_COLORS[r] || { bg: "bg-slate-500/15", text: "text-slate-400", label: r };

  return (
    <div className="space-y-4">
      {/* Stats row */}
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        <div className="rounded-xl bg-slate-900/50 border border-slate-800 p-3 text-center">
          <p className="text-lg sm:text-2xl font-black text-slate-100">{users.length}</p>
          <p className="text-[9px] sm:text-[10px] text-slate-500 font-semibold uppercase tracking-wider">Usuarios</p>
        </div>
        <div className="rounded-xl bg-slate-900/50 border border-slate-800 p-3 text-center">
          <p className="text-lg sm:text-2xl font-black text-emerald-400">{users.length}</p>
          <p className="text-[9px] sm:text-[10px] text-slate-500 font-semibold uppercase tracking-wider">Activos</p>
        </div>
        <div className="rounded-xl bg-slate-900/50 border border-slate-800 p-3 text-center">
          <p className="text-lg sm:text-2xl font-black text-blue-400">
            {users.filter((u) => u.role === "Jefe_Campana").length}
          </p>
          <p className="text-[9px] sm:text-[10px] text-slate-500 font-semibold uppercase tracking-wider">Jefes</p>
        </div>
      </div>

      {/* Actions bar */}
      <div className="flex items-center gap-2">
        <div className="flex-1 relative">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            placeholder="Buscar usuario..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full bg-slate-950 border border-slate-700 rounded-lg pl-9 pr-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500 transition-colors"
          />
        </div>
        <button
          onClick={() => setShowCreateForm((v) => !v)}
          className="shrink-0 flex items-center gap-1.5 px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition-colors"
        >
          <UserPlus size={14} />
          <span className="hidden sm:inline">Nuevo</span>
        </button>
      </div>

      {/* Create form (collapsible) */}
      {showCreateForm && (
        <div className="rounded-xl border border-blue-500/30 bg-blue-500/5 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-blue-400 flex items-center gap-2">
              <UserPlus size={16} />
              Nueva Credencial
            </h3>
            <button onClick={() => setShowCreateForm(false)} className="text-slate-500 hover:text-white">
              <X size={16} />
            </button>
          </div>
          <form onSubmit={handleCreate} className="space-y-3">
            <div className="relative">
              <Mail size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg pl-9 pr-3 py-2.5 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500"
                placeholder="correo@ejemplo.com"
                required
              />
            </div>
            <div className="relative">
              <Key size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
              <input
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg pl-9 pr-10 py-2.5 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500"
                placeholder="Contrasena"
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-white"
                tabIndex={-1}
              >
                {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
            </div>
            <div className="relative">
              <Shield size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
              <select
                value={role}
                onChange={(e) => setRole(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg pl-9 pr-3 py-2.5 text-sm text-slate-100 focus:outline-none focus:border-blue-500 appearance-none"
              >
                <option value="Admin">Administrador</option>
                <option value="Jefe_Campana">Jefe de Campana</option>
              </select>
              <ChevronDown size={12} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white rounded-lg text-xs font-bold uppercase tracking-wider transition-colors"
            >
              {loading ? <Loader2 size={16} className="animate-spin mx-auto" /> : "Registrar Usuario"}
            </button>
          </form>
        </div>
      )}

      {/* Users list — vCards */}
      <div className="space-y-2">
        {filtered.length === 0 ? (
          <div className="text-center py-10">
            <Users size={32} className="mx-auto text-slate-600 mb-3" />
            <p className="text-sm text-slate-500">No se encontraron usuarios</p>
          </div>
        ) : (
          filtered.map((user) => {
            const ri = roleInfo(user.role);
            return (
              <div
                key={`${user.id}-${user.email}`}
                className="rounded-xl border border-slate-800 bg-slate-900/50 p-3 sm:p-4 hover:border-slate-700 transition-colors"
              >
                <div className="flex items-center gap-3">
                  {/* Avatar */}
                  <div className="shrink-0 w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-gradient-to-br from-blue-500/20 to-purple-500/20 border border-blue-500/30 flex items-center justify-center text-xs font-black text-blue-400">
                    {getInitials(user.id)}
                  </div>

                  {/* Info */}
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-bold text-slate-100 truncate">{user.id}</p>
                    <p className="text-[11px] text-slate-400 truncate flex items-center gap-1">
                      <Mail size={10} className="shrink-0 opacity-50" />
                      {user.email}
                    </p>
                  </div>

                  {/* Status + Actions */}
                  <div className="flex items-center gap-2 shrink-0">
                    <span className={`hidden sm:inline-flex text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full ${ri.bg} ${ri.text}`}>
                      {ri.label}
                    </span>
                    <div className="flex items-center gap-1">
                      <div className="w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.5)]" />
                    </div>

                    {/* Menu button */}
                    <div className="relative">
                      <button
                        onClick={() => setActiveMenu(activeMenu === user.email ? null : user.email)}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-white hover:bg-slate-800 transition-colors"
                      >
                        <MoreVertical size={14} />
                      </button>

                      {activeMenu === user.email && (
                        <>
                          <div className="fixed inset-0 z-40" onClick={() => setActiveMenu(null)} />
                          <div className="absolute right-0 top-full mt-1 z-50 w-44 bg-slate-800 border border-slate-700 rounded-xl shadow-xl py-1 overflow-hidden">
                            <button
                              onClick={() => {
                                setEditUser(user);
                                setEditRole(user.role);
                                setActiveMenu(null);
                              }}
                              className="w-full flex items-center gap-2 px-3 py-2 text-xs text-slate-300 hover:bg-slate-700 hover:text-white transition-colors"
                            >
                              <Edit3 size={12} />
                              Cambiar rol
                            </button>
                            <button
                              onClick={() => {
                                setActiveMenu(null);
                                toast.info("Funcion de desactivar disponible proximamente");
                              }}
                              className="w-full flex items-center gap-2 px-3 py-2 text-xs text-amber-400 hover:bg-slate-700 transition-colors"
                            >
                              <Power size={12} />
                              Desactivar
                            </button>
                            <button
                              onClick={() => {
                                setActiveMenu(null);
                                handleDelete(user);
                              }}
                              className="w-full flex items-center gap-2 px-3 py-2 text-xs text-rose-400 hover:bg-slate-700 transition-colors"
                            >
                              <Trash2 size={12} />
                              Eliminar
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {/* Mobile role badge */}
                <div className="sm:hidden mt-2 flex items-center gap-2">
                  <span className={`text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full ${ri.bg} ${ri.text}`}>
                    {ri.label}
                  </span>
                  <span className="text-[9px] text-emerald-400 font-semibold">Activo</span>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Security warning */}
      <div className="rounded-xl bg-amber-500/5 border border-amber-500/20 p-3 sm:p-4 flex items-start gap-3">
        <AlertTriangle size={18} className="text-amber-400 shrink-0 mt-0.5" />
        <div>
          <p className="text-xs font-bold text-amber-400">Politicas de Seguridad</p>
          <p className="text-[10px] sm:text-xs text-amber-400/60 mt-0.5">
            Todos los accesos son monitoreados. Las contrasenas estan protegidas con hashing irreversible. No comparta credenciales.
          </p>
        </div>
      </div>

      {/* Edit role modal */}
      {editUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm" onClick={() => setEditUser(null)}>
          <div
            className="bg-slate-900 border border-slate-700 rounded-2xl p-5 w-full max-w-sm space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-100">Cambiar Rol</h3>
              <button onClick={() => setEditUser(null)} className="text-slate-500 hover:text-white">
                <X size={16} />
              </button>
            </div>
            <p className="text-xs text-slate-400">
              Usuario: <span className="text-slate-200 font-semibold">{editUser.id}</span>
            </p>
            <div className="space-y-2">
              {[
                { value: "Admin", label: "Administrador" },
                { value: "Jefe_Campana", label: "Jefe de Campana" },
              ].map((opt) => (
                <button
                  key={opt.value}
                  onClick={() => setEditRole(opt.value)}
                  className={`w-full flex items-center justify-between px-4 py-3 rounded-xl border text-sm font-semibold transition-all ${
                    editRole === opt.value
                      ? "border-blue-500 bg-blue-500/10 text-blue-400"
                      : "border-slate-700 text-slate-400 hover:border-slate-600"
                  }`}
                >
                  {opt.label}
                  {editRole === opt.value && <Check size={16} />}
                </button>
              ))}
            </div>
            <button
              onClick={() => {
                toast.info("Cambio de rol requiere acceso directo al sistema. Proximamente disponible.");
                setEditUser(null);
              }}
              className="w-full py-2.5 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-bold transition-colors"
            >
              Guardar Cambios
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
