"use client";

import { useEffect, useState } from "react";
import { Users, UserPlus, Loader2 } from "lucide-react";
import { WearableMetricCard } from "./WearableMetricCard";
import type { WearableSample } from "@/hooks/useWearableStream";

const API_URL = process.env.NEXT_PUBLIC_PALOMA_OS_URL || "";

interface GroupMember {
  user_id: string;
  email?: string | null;
  shared_metrics: string[];
  latest: Record<string, WearableSample>;
}

interface GroupDoc {
  id: string;
  name: string;
  owner_id: string;
  members: Array<{ user_id: string; email?: string; shared_metrics?: string[] }>;
}

interface DashboardResponse {
  group: GroupDoc;
  members: GroupMember[];
}

interface Props {
  userId: string;
}

export function GroupDashboard({ userId }: Props) {
  const [groups, setGroups] = useState<GroupDoc[]>([]);
  const [active, setActive] = useState<string | null>(null);
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [loading, setLoading] = useState(false);

  const refreshGroups = async () => {
    if (!userId) return;
    const r = await fetch(`${API_URL}/api/salud/groups?user_id=${encodeURIComponent(userId)}`);
    const j = await r.json();
    const items: GroupDoc[] = j?.items || [];
    setGroups(items);
    if (!active && items.length) setActive(items[0].id);
  };

  const loadDashboard = async (gid: string) => {
    setLoading(true);
    try {
      const r = await fetch(`${API_URL}/api/salud/groups/${gid}/dashboard`);
      const j = await r.json();
      setData(j);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { refreshGroups(); }, [userId]);
  useEffect(() => { if (active) loadDashboard(active); }, [active]);

  const createGroup = async () => {
    if (!newName.trim()) return;
    setCreating(true);
    try {
      const r = await fetch(`${API_URL}/api/salud/groups`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ owner_id: userId, name: newName.trim() }),
      });
      const g = await r.json();
      setNewName("");
      await refreshGroups();
      if (g?.id) setActive(g.id);
    } finally {
      setCreating(false);
    }
  };

  const sendInvite = async () => {
    if (!active || !inviteEmail.trim()) return;
    await fetch(`${API_URL}/api/salud/groups/${active}/invite`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: inviteEmail.trim() }),
    });
    setInviteEmail("");
    alert("Invitacion creada. Comparte el token generado con el invitado.");
  };

  return (
    <section className="bg-[#0f1729] border border-[#1e3054] rounded-3xl p-6">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <Users size={18} className="text-emerald-400" />
          <h3 className="text-lg font-bold text-white">Grupos</h3>
        </div>
      </div>

      <div className="flex gap-2 mb-4">
        <input
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder="Nombre del grupo (familia, equipo...)"
          className="flex-1 px-3 py-2 rounded-xl bg-[#162036] border border-[#1e3054] text-sm text-white placeholder:text-slate-500"
        />
        <button
          onClick={createGroup}
          disabled={creating}
          className="px-4 py-2 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-sm font-bold hover:bg-emerald-500/25 disabled:opacity-50"
        >
          Crear
        </button>
      </div>

      {groups.length > 0 && (
        <div className="flex flex-wrap gap-2 mb-4">
          {groups.map((g) => (
            <button
              key={g.id}
              onClick={() => setActive(g.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all ${
                active === g.id
                  ? "bg-emerald-500/20 border-emerald-500/40 text-emerald-300"
                  : "bg-[#162036] border-[#1e3054] text-slate-400 hover:text-white"
              }`}
            >
              {g.name}
            </button>
          ))}
        </div>
      )}

      {active && (
        <div className="flex gap-2 mb-4">
          <input
            value={inviteEmail}
            onChange={(e) => setInviteEmail(e.target.value)}
            placeholder="email@ejemplo.com"
            className="flex-1 px-3 py-2 rounded-xl bg-[#162036] border border-[#1e3054] text-sm text-white placeholder:text-slate-500"
          />
          <button
            onClick={sendInvite}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-sky-500/15 border border-sky-500/40 text-sky-300 text-sm font-bold hover:bg-sky-500/25"
          >
            <UserPlus size={14} /> Invitar
          </button>
        </div>
      )}

      {loading && (
        <div className="flex items-center gap-2 text-slate-400 text-sm">
          <Loader2 size={14} className="animate-spin" /> Cargando dashboard...
        </div>
      )}

      {data?.members && data.members.length > 0 && (
        <div className="space-y-4">
          {data.members.map((m) => (
            <div key={m.user_id} className="border border-[#1e3054] rounded-2xl p-4">
              <p className="text-sm font-bold text-white mb-3">
                {m.email || m.user_id}
                <span className="ml-2 text-[10px] text-slate-500">
                  comparte: {m.shared_metrics.join(", ") || "ninguna"}
                </span>
              </p>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                {m.shared_metrics.map((metric) => (
                  <WearableMetricCard
                    key={metric}
                    metric={metric}
                    sample={m.latest[metric]}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {data && data.members.length === 0 && (
        <p className="text-sm text-slate-500">El grupo aun no tiene miembros con datos compartidos.</p>
      )}
    </section>
  );
}
