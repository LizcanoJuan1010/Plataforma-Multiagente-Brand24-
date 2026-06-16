"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import {
  Plus, Star, Trash2, Pencil, Power, Target, Bell, Users, Save,
} from "lucide-react";
import { apiFetch } from "@/lib/apiBase";
import { DetailModal } from "@/components/dashboard/DetailModal";

/* ------------------------------------------------------------------ */
/*  Tipos                                                              */
/* ------------------------------------------------------------------ */

interface Subject {
  slug: string;
  label: string;
  type: string;
  color?: string;
  priority?: number;
  aliases?: string[];
  keywords?: string[];
  search_terms?: string[];
  official_accounts?: Record<string, string>;
  is_primary?: boolean;
  is_comparable?: boolean;
  is_active?: boolean;
}

const TYPES = ["person", "brand", "topic", "institution", "party"];
const TYPE_LABELS: Record<string, string> = {
  person: "Persona", brand: "Marca", topic: "Tema", institution: "Institución", party: "Partido",
};

function csv(arr?: string[]): string {
  return (arr || []).join(", ");
}
function parseCsv(s: string): string[] {
  return s.split(",").map((x) => x.trim()).filter(Boolean);
}

/* ------------------------------------------------------------------ */
/*  Página                                                            */
/* ------------------------------------------------------------------ */

export default function ConfiguracionSujetos() {
  const [tab, setTab] = useState<"subjects" | "objective" | "rules">("subjects");

  return (
    <div className="space-y-6 pb-16 px-2">
      <div>
        <h1 className="text-2xl md:text-3xl font-black tracking-tight text-slate-900 dark:text-white">
          Configuración del monitoreo
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          Define dinámicamente qué sujetos, objetivo y reglas de alerta monitorea la plataforma.
        </p>
      </div>

      <div className="flex items-center gap-1 border-b border-slate-200 dark:border-[#1e3054]">
        {([
          { id: "subjects", label: "Sujetos", icon: Users },
          { id: "objective", label: "Objetivo / Evento", icon: Target },
          { id: "rules", label: "Reglas de alerta", icon: Bell },
        ] as const).map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`flex items-center gap-1.5 px-4 py-2.5 text-sm font-bold border-b-2 -mb-px transition-colors ${
                tab === t.id
                  ? "border-[#4A7AE5] text-[#4A7AE5]"
                  : "border-transparent text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              }`}
            >
              <Icon size={15} /> {t.label}
            </button>
          );
        })}
      </div>

      {tab === "subjects" && <SubjectsTab />}
      {tab === "objective" && <ObjectiveTab />}
      {tab === "rules" && <RulesTab />}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Tab Sujetos                                                       */
/* ------------------------------------------------------------------ */

const BLANK: Subject = {
  slug: "", label: "", type: "person", color: "#4A7AE5", priority: 1,
  aliases: [], keywords: [], search_terms: [], official_accounts: {},
  is_primary: false, is_comparable: true, is_active: true,
};

function SubjectsTab() {
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<Subject | null>(null);
  const [isNew, setIsNew] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await apiFetch("/api/subjects");
      const d = await r.json();
      setSubjects(Array.isArray(d?.subjects) ? d.subjects : []);
    } catch {
      toast.error("No se pudieron cargar los sujetos");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const setPrimary = async (slug: string) => {
    await apiFetch(`/api/subjects/${slug}/primary`, { method: "POST" });
    toast.success("Sujeto principal actualizado");
    load();
  };
  const toggle = async (slug: string, active: boolean) => {
    await apiFetch(`/api/subjects/${slug}/toggle`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ active }),
    });
    load();
  };
  const remove = async (slug: string) => {
    if (!confirm(`¿Archivar el sujeto "${slug}"? (soft-delete, conserva históricos)`)) return;
    await apiFetch(`/api/subjects/${slug}`, { method: "DELETE" });
    toast.success("Sujeto archivado");
    load();
  };

  return (
    <div>
      <div className="flex justify-end mb-3">
        <button
          onClick={() => { setEditing({ ...BLANK }); setIsNew(true); }}
          className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-[#4A7AE5] text-white hover:bg-[#3d68cc] transition-colors"
        >
          <Plus size={14} /> Nuevo sujeto
        </button>
      </div>

      <div className="bg-white dark:bg-[#162036] border border-slate-200 dark:border-[#1e3054] rounded-2xl overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-[10px] font-black uppercase tracking-wider text-slate-400 border-b border-slate-100 dark:border-[#1e3054]">
              <th className="text-left px-4 py-3">Sujeto</th>
              <th className="text-left px-4 py-3 hidden md:table-cell">Tipo</th>
              <th className="text-center px-4 py-3 hidden md:table-cell">Prioridad</th>
              <th className="text-center px-4 py-3">Estado</th>
              <th className="text-right px-4 py-3">Acciones</th>
            </tr>
          </thead>
          <tbody>
            {loading && (
              <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-400">Cargando…</td></tr>
            )}
            {!loading && subjects.length === 0 && (
              <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-400">Sin sujetos. Crea el primero.</td></tr>
            )}
            {subjects.map((s) => (
              <tr key={s.slug} className="border-b border-slate-50 dark:border-[#1e3054]/50 hover:bg-slate-50 dark:hover:bg-white/5">
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2.5">
                    <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: s.color || "#6B7280" }} />
                    <div>
                      <p className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                        {s.label}
                        {s.is_primary && <Star size={12} className="text-[#F2C94C] fill-[#F2C94C]" />}
                      </p>
                      <p className="text-[11px] text-slate-400 font-mono">{s.slug}</p>
                    </div>
                  </div>
                </td>
                <td className="px-4 py-3 hidden md:table-cell text-slate-500">{TYPE_LABELS[s.type] || s.type}</td>
                <td className="px-4 py-3 hidden md:table-cell text-center text-slate-500">{s.priority ?? 1}</td>
                <td className="px-4 py-3 text-center">
                  <span className={`text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full ${s.is_active ? "bg-emerald-500/15 text-emerald-500" : "bg-slate-400/15 text-slate-400"}`}>
                    {s.is_active ? "Activo" : "Inactivo"}
                  </span>
                </td>
                <td className="px-4 py-3">
                  <div className="flex items-center justify-end gap-1">
                    <IconBtn title="Marcar principal" onClick={() => setPrimary(s.slug)}><Star size={14} /></IconBtn>
                    <IconBtn title={s.is_active ? "Desactivar" : "Activar"} onClick={() => toggle(s.slug, !s.is_active)}><Power size={14} /></IconBtn>
                    <IconBtn title="Editar" onClick={() => { setEditing(s); setIsNew(false); }}><Pencil size={14} /></IconBtn>
                    <IconBtn title="Archivar" onClick={() => remove(s.slug)} danger><Trash2 size={14} /></IconBtn>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {editing && (
        <SubjectForm
          subject={editing}
          isNew={isNew}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); load(); }}
        />
      )}
    </div>
  );
}

function IconBtn({ children, onClick, title, danger }: { children: React.ReactNode; onClick: () => void; title: string; danger?: boolean }) {
  return (
    <button
      onClick={onClick}
      title={title}
      className={`p-1.5 rounded-lg transition-colors ${danger ? "text-slate-400 hover:bg-red-500/10 hover:text-red-500" : "text-slate-400 hover:bg-slate-100 dark:hover:bg-white/5 hover:text-[#4A7AE5]"}`}
    >
      {children}
    </button>
  );
}

/* ------------------------------------------------------------------ */
/*  Form de sujeto                                                    */
/* ------------------------------------------------------------------ */

function SubjectForm({ subject, isNew, onClose, onSaved }: { subject: Subject; isNew: boolean; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({
    slug: subject.slug,
    label: subject.label,
    type: subject.type || "person",
    color: subject.color || "#4A7AE5",
    priority: subject.priority ?? 1,
    keywords: csv(subject.keywords),
    search_terms: csv(subject.search_terms),
    aliases: csv(subject.aliases),
    twitter: subject.official_accounts?.twitter || "",
    instagram: subject.official_accounts?.instagram || "",
    facebook_page: subject.official_accounts?.facebook_page || "",
    youtube_channel: subject.official_accounts?.youtube_channel || "",
    is_comparable: subject.is_comparable !== false,
    is_active: subject.is_active !== false,
  });
  const [saving, setSaving] = useState(false);

  const upd = (k: string, v: any) => setF((p) => ({ ...p, [k]: v }));

  const save = async () => {
    if (!f.label.trim()) { toast.error("El nombre es obligatorio"); return; }
    if (isNew && !/^[a-z0-9_]+$/.test(f.slug)) { toast.error("Slug inválido (minúsculas, números, guion_bajo)"); return; }
    setSaving(true);
    const body: any = {
      label: f.label, type: f.type, color: f.color, priority: Number(f.priority),
      keywords: parseCsv(f.keywords), search_terms: parseCsv(f.search_terms), aliases: parseCsv(f.aliases),
      official_accounts: {
        twitter: f.twitter, instagram: f.instagram,
        facebook_page: f.facebook_page, youtube_channel: f.youtube_channel,
      },
      is_comparable: f.is_comparable, is_active: f.is_active,
    };
    try {
      let res: Response;
      if (isNew) {
        res = await apiFetch("/api/subjects", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...body, slug: f.slug }),
        });
      } else {
        res = await apiFetch(`/api/subjects/${subject.slug}`, {
          method: "PUT", headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
      }
      if (!res.ok) {
        const e = await res.json().catch(() => ({}));
        toast.error(e?.error || e?.detail || "Error al guardar");
        return;
      }
      toast.success(isNew ? "Sujeto creado" : "Sujeto actualizado");
      onSaved();
    } catch {
      toast.error("Error de conexión");
    } finally {
      setSaving(false);
    }
  };

  return (
    <DetailModal open onClose={onClose} title={isNew ? "Nuevo sujeto" : `Editar ${subject.label}`} icon={<Users size={18} />} maxWidth="max-w-2xl">
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          {isNew && <Field label="Slug (id único)"><input value={f.slug} onChange={(e) => upd("slug", e.target.value)} placeholder="ivan_cepeda" className={inputCls} /></Field>}
          <Field label="Nombre"><input value={f.label} onChange={(e) => upd("label", e.target.value)} className={inputCls} /></Field>
          <Field label="Tipo">
            <select value={f.type} onChange={(e) => upd("type", e.target.value)} className={inputCls}>
              {TYPES.map((t) => <option key={t} value={t}>{TYPE_LABELS[t]}</option>)}
            </select>
          </Field>
          <Field label="Prioridad (1-5)"><input type="number" min={1} max={5} value={f.priority} onChange={(e) => upd("priority", e.target.value)} className={inputCls} /></Field>
          <Field label="Color"><input type="color" value={f.color} onChange={(e) => upd("color", e.target.value)} className="w-full h-10 rounded-lg bg-transparent border border-slate-200 dark:border-[#1e3054] cursor-pointer" /></Field>
        </div>

        <Field label="Keywords (coma) — de aquí se compila la detección"><textarea value={f.keywords} onChange={(e) => upd("keywords", e.target.value)} rows={2} className={inputCls} placeholder="ivan cepeda, cepeda castro" /></Field>
        <Field label="Términos de búsqueda (coma)"><textarea value={f.search_terms} onChange={(e) => upd("search_terms", e.target.value)} rows={2} className={inputCls} placeholder="Ivan Cepeda, Cepeda presidente" /></Field>
        <Field label="Alias (coma)"><input value={f.aliases} onChange={(e) => upd("aliases", e.target.value)} className={inputCls} /></Field>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Twitter/X"><input value={f.twitter} onChange={(e) => upd("twitter", e.target.value)} className={inputCls} /></Field>
          <Field label="Instagram"><input value={f.instagram} onChange={(e) => upd("instagram", e.target.value)} className={inputCls} /></Field>
          <Field label="Facebook page"><input value={f.facebook_page} onChange={(e) => upd("facebook_page", e.target.value)} className={inputCls} /></Field>
          <Field label="YouTube channel"><input value={f.youtube_channel} onChange={(e) => upd("youtube_channel", e.target.value)} className={inputCls} /></Field>
        </div>

        <div className="flex items-center gap-5">
          <Checkbox label="Comparable" checked={f.is_comparable} onChange={(v) => upd("is_comparable", v)} />
          <Checkbox label="Activo" checked={f.is_active} onChange={(v) => upd("is_active", v)} />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button onClick={onClose} className="px-4 py-2 rounded-xl text-xs font-bold text-slate-500 hover:bg-slate-100 dark:hover:bg-white/5">Cancelar</button>
          <button onClick={save} disabled={saving} className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-[#4A7AE5] text-white hover:bg-[#3d68cc] disabled:opacity-60">
            <Save size={14} /> {saving ? "Guardando…" : "Guardar"}
          </button>
        </div>
      </div>
    </DetailModal>
  );
}

const inputCls = "w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#0e1626] border border-slate-200 dark:border-[#1e3054] text-sm text-slate-900 dark:text-white focus:border-[#4A7AE5] outline-none";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">{label}</span>
      <div className="mt-1">{children}</div>
    </label>
  );
}

function Checkbox({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center gap-2 cursor-pointer">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="w-4 h-4 accent-[#4A7AE5]" />
      <span className="text-xs font-bold text-slate-600 dark:text-slate-300">{label}</span>
    </label>
  );
}

/* ------------------------------------------------------------------ */
/*  Tab Objetivo                                                      */
/* ------------------------------------------------------------------ */

function ObjectiveTab() {
  const [obj, setObj] = useState({ name: "", target_date: "", is_active: true });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const r = await apiFetch("/api/objective");
        const d = await r.json();
        setObj({
          name: d?.name || "", target_date: (d?.target_date || "").slice(0, 10), is_active: d?.is_active !== false,
        });
      } catch { /* noop */ } finally { setLoading(false); }
    })();
  }, []);

  const save = async () => {
    setSaving(true);
    try {
      await apiFetch("/api/objective", {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(obj),
      });
      toast.success("Objetivo guardado");
    } catch { toast.error("Error al guardar"); } finally { setSaving(false); }
  };

  if (loading) return <p className="text-slate-400 text-sm">Cargando…</p>;

  return (
    <div className="max-w-lg bg-white dark:bg-[#162036] border border-slate-200 dark:border-[#1e3054] rounded-2xl p-6 space-y-4">
      <Field label="Nombre del objetivo / evento"><input value={obj.name} onChange={(e) => setObj({ ...obj, name: e.target.value })} className={inputCls} placeholder="Segunda vuelta presidencial" /></Field>
      <Field label="Fecha objetivo"><input type="date" value={obj.target_date} onChange={(e) => setObj({ ...obj, target_date: e.target.value })} className={inputCls} /></Field>
      <Checkbox label="Mostrar contador en el dashboard" checked={obj.is_active} onChange={(v) => setObj({ ...obj, is_active: v })} />
      <div className="flex justify-end">
        <button onClick={save} disabled={saving} className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-[#4A7AE5] text-white hover:bg-[#3d68cc] disabled:opacity-60">
          <Save size={14} /> {saving ? "Guardando…" : "Guardar objetivo"}
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Tab Reglas de alerta                                              */
/* ------------------------------------------------------------------ */

interface AlertRule {
  id?: string;
  name: string;
  subjects: string[];
  topics: string[];
  keywords: string[];
  min_severity: number;
  telegram_chat_id?: string | null;
  is_active: boolean;
}

function RulesTab() {
  const [rules, setRules] = useState<AlertRule[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const r = await apiFetch("/api/alert-rules");
        const d = await r.json();
        setRules(Array.isArray(d?.rules) ? d.rules : []);
      } catch { /* noop */ } finally { setLoading(false); }
    })();
  }, []);

  const updRule = (i: number, patch: Partial<AlertRule>) =>
    setRules((prev) => prev.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));

  const addRule = () =>
    setRules((prev) => [...prev, { name: "Nueva regla", subjects: ["all_active"], topics: [], keywords: [], min_severity: 3, is_active: true }]);

  const removeRule = (i: number) => setRules((prev) => prev.filter((_, idx) => idx !== i));

  const save = async () => {
    setSaving(true);
    try {
      await apiFetch("/api/alert-rules", {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ rules }),
      });
      toast.success("Reglas guardadas");
    } catch { toast.error("Error al guardar"); } finally { setSaving(false); }
  };

  if (loading) return <p className="text-slate-400 text-sm">Cargando…</p>;

  return (
    <div className="space-y-4">
      <p className="text-xs text-slate-500 dark:text-slate-400 max-w-2xl">
        Una alerta se despacha a Telegram si cumple alguna regla activa: severidad ≥ mínima y menciona un sujeto/tema de la
        regla (o <code className="font-mono">all_active</code>) o una keyword. Sin reglas activas se despacha todo.
      </p>

      {rules.map((r, i) => (
        <div key={i} className="bg-white dark:bg-[#162036] border border-slate-200 dark:border-[#1e3054] rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <input value={r.name} onChange={(e) => updRule(i, { name: e.target.value })} className="text-sm font-bold bg-transparent text-slate-900 dark:text-white outline-none flex-1" />
            <Checkbox label="Activa" checked={r.is_active} onChange={(v) => updRule(i, { is_active: v })} />
            <IconBtn title="Eliminar regla" danger onClick={() => removeRule(i)}><Trash2 size={14} /></IconBtn>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <Field label="Sujetos (coma · o all_active)"><input value={csv(r.subjects)} onChange={(e) => updRule(i, { subjects: parseCsv(e.target.value) })} className={inputCls} /></Field>
            <Field label="Temas (coma)"><input value={csv(r.topics)} onChange={(e) => updRule(i, { topics: parseCsv(e.target.value) })} className={inputCls} /></Field>
            <Field label="Keywords (coma)"><input value={csv(r.keywords)} onChange={(e) => updRule(i, { keywords: parseCsv(e.target.value) })} className={inputCls} /></Field>
            <Field label="Severidad mínima (1-5)"><input type="number" min={1} max={5} value={r.min_severity} onChange={(e) => updRule(i, { min_severity: Number(e.target.value) })} className={inputCls} /></Field>
          </div>
        </div>
      ))}

      <div className="flex justify-between">
        <button onClick={addRule} className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border border-slate-200 dark:border-[#1e3054] text-slate-600 dark:text-slate-300 hover:border-[#4A7AE5]/50">
          <Plus size={14} /> Añadir regla
        </button>
        <button onClick={save} disabled={saving} className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-[#4A7AE5] text-white hover:bg-[#3d68cc] disabled:opacity-60">
          <Save size={14} /> {saving ? "Guardando…" : "Guardar reglas"}
        </button>
      </div>
    </div>
  );
}
