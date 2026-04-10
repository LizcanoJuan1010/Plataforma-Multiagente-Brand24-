"use client";

import { useState, useEffect, useMemo } from "react";
import { Eye, Users, Clock, Link2, Radio, MessageSquare, Search } from "lucide-react";
import { getMonitoredGroupsAction, joinGroupAction } from "@/lib/whatsappActions";
import { useSession } from "next-auth/react";
import { toast } from "sonner";
import { apiUrl } from "@/lib/apiBase";

interface GroupInfo {
  id: string;
  subject: string;
  size: number;
  creation: number;
  owner: string;
  desc?: string;
}

interface GroupMessage {
  timestamp: string;
  sender: string;
  senderName: string;
  content: string;
}

export default function MonitoreoPage() {
  const { data: session } = useSession();
  const isJefe = session?.user?.role === "Jefe_Campana";
  const [groups, setGroups] = useState<GroupInfo[]>([]);
  const [selectedGroup, setSelectedGroup] = useState<GroupInfo | null>(null);
  const [inviteLink, setInviteLink] = useState("");
  const [joining, setJoining] = useState(false);
  const [messages, setMessages] = useState<GroupMessage[]>([]);
  const [searchQuery, setSearchQuery] = useState("");

  useEffect(() => {
    loadGroups();
  }, []);

  useEffect(() => {
    if (!selectedGroup) return;
    loadGroupMessages(selectedGroup.id);
    const interval = setInterval(() => loadGroupMessages(selectedGroup.id), 15000);
    return () => clearInterval(interval);
  }, [selectedGroup]);

  const loadGroups = async () => {
    const data = await getMonitoredGroupsAction();
    if (Array.isArray(data)) {
      setGroups((data as Record<string, unknown>[]).map((g) => ({
        id: String(g.id || g.jid || ""),
        subject: String(g.subject || g.name || ""),
        size: Number(g.size || 0),
        creation: Number(g.creation || 0),
        owner: String(g.owner || ""),
        desc: String(g.desc || g.description || ""),
      })));
    }
  };

  const loadGroupMessages = async (groupJid: string) => {
    try {
      const res = await fetch(apiUrl(`/api/whatsapp/monitor/${encodeURIComponent(groupJid)}`));
      if (res.ok) {
        const data = await res.json();
        const msgArray = Array.isArray(data) ? data : Array.isArray(data.messages) ? data.messages : [];
        setMessages((msgArray as Record<string, unknown>[]).map((m) => ({
          timestamp: String(m.timestamp || ""),
          sender: String(m.sender || ""),
          senderName: String(m.sender_name || m.senderName || ""),
          content: String(m.content || ""),
        })));
      }
    } catch {
      // ignore
    }
  };

  const handleJoinGroup = async () => {
    if (!inviteLink.trim() || joining) return;
    setJoining(true);
    try {
      await joinGroupAction(inviteLink.trim());
      toast.success("Unido al grupo exitosamente");
      setInviteLink("");
      loadGroups();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Error uniendose al grupo");
    } finally {
      setJoining(false);
    }
  };

  const filteredGroups = useMemo(() => {
    if (!searchQuery) return groups;
    const q = searchQuery.toLowerCase();
    return groups.filter(g => g.subject.toLowerCase().includes(q));
  }, [groups, searchQuery]);

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div>
        <h1 className="text-xl font-black text-campaign-text dark:text-white flex items-center gap-2">
          <Eye size={20} className="text-campaign-primary dark:text-[#4A7AE5]" />
          Monitoreo de Grupos
        </h1>
        <p className="text-xs text-campaign-text-sec dark:text-slate-400 mt-1">
          Seguimiento de grupos politicos en WhatsApp
        </p>
      </div>

      {/* Join Group (Jefe only) */}
      {isJefe && (
        <div className="bg-white dark:bg-[#162036] rounded-3xl border border-gray-100 dark:border-[#1e3054] p-5">
          <h3 className="text-xs font-black uppercase tracking-[0.25em] text-campaign-text-sec/60 dark:text-slate-500 flex items-center mb-4">
            <span className="w-8 h-[2px] bg-campaign-primary dark:bg-[#4A7AE5] mr-3 rounded-full"></span>
            Unirse a Grupo
          </h3>
          <div className="flex gap-3">
            <div className="relative flex-1">
              <Link2 size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-campaign-text-sec/50" />
              <input
                type="text"
                value={inviteLink}
                onChange={(e) => setInviteLink(e.target.value)}
                placeholder="Link de invitacion (ej: https://chat.whatsapp.com/ABC123)"
                className="w-full pl-10 pr-4 py-3 bg-gray-50/50 dark:bg-[#0f1729] border border-gray-200 dark:border-[#1e3054] rounded-2xl text-sm text-campaign-text dark:text-white placeholder-campaign-text-sec/50 dark:placeholder-slate-500 focus:ring-4 focus:ring-campaign-primary/10 dark:focus:ring-[#4A7AE5]/20 transition-all"
              />
            </div>
            <button
              onClick={handleJoinGroup}
              disabled={joining || !inviteLink.trim()}
              className="px-6 py-3 bg-campaign-primary dark:bg-[#4A7AE5] text-white rounded-2xl text-sm font-bold hover:opacity-90 transition-opacity disabled:opacity-50"
            >
              {joining ? "Uniendo..." : "Unirse"}
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        {/* Groups list */}
        <div className="lg:col-span-2 bg-white dark:bg-[#162036] rounded-3xl border border-gray-100 dark:border-[#1e3054] overflow-hidden">
          <div className="p-4 border-b border-gray-100 dark:border-[#1e3054] space-y-3">
            <h3 className="text-xs font-black uppercase tracking-[0.25em] text-campaign-text-sec/60 dark:text-slate-500">
              Grupos ({groups.length})
            </h3>
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-campaign-text-sec/50" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar grupo..."
                className="w-full pl-9 pr-4 py-2 bg-gray-50/50 dark:bg-[#0f1729] border border-gray-200 dark:border-[#1e3054] rounded-xl text-xs text-campaign-text dark:text-white placeholder-campaign-text-sec/50 dark:placeholder-slate-500"
              />
            </div>
          </div>
          <div className="max-h-[500px] overflow-y-auto divide-y divide-gray-50 dark:divide-[#1e3054]">
            {filteredGroups.length === 0 ? (
              <div className="p-8 text-center">
                <Users size={32} className="mx-auto text-campaign-text-sec/30 mb-3" />
                <p className="text-sm text-campaign-text-sec dark:text-slate-400">Sin grupos</p>
                <p className="text-xs text-campaign-text-sec/50 dark:text-slate-500 mt-1">
                  {isJefe ? "Usa el link de invitacion para unirte" : "No hay grupos monitoreados"}
                </p>
              </div>
            ) : filteredGroups.map((group) => (
              <button
                key={group.id}
                onClick={() => setSelectedGroup(group)}
                className={`w-full text-left p-4 hover:bg-gray-50 dark:hover:bg-[#1c2a47] transition-colors ${
                  selectedGroup?.id === group.id ? "bg-gray-50 dark:bg-[#1c2a47]" : ""
                }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="text-sm font-bold text-campaign-text dark:text-white line-clamp-1">{group.subject}</span>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-campaign-primary/10 text-campaign-primary dark:text-[#4A7AE5] font-bold flex items-center gap-1 shrink-0 ml-2">
                    <Users size={10} />
                    {group.size}
                  </span>
                </div>
                {group.desc && (
                  <p className="text-xs text-campaign-text-sec dark:text-slate-400 line-clamp-1">{group.desc}</p>
                )}
              </button>
            ))}
          </div>
        </div>

        {/* Group Detail */}
        <div className="lg:col-span-3 bg-white dark:bg-[#162036] rounded-3xl border border-gray-100 dark:border-[#1e3054] overflow-hidden flex flex-col">
          {selectedGroup ? (
            <>
              <div className="p-4 border-b border-gray-100 dark:border-[#1e3054] flex items-center justify-between">
                <div>
                  <h3 className="font-bold text-campaign-text dark:text-white">{selectedGroup.subject}</h3>
                  <p className="text-xs text-campaign-text-sec dark:text-slate-400 flex items-center gap-2 mt-0.5">
                    <Users size={10} /> {selectedGroup.size} miembros
                    <span className="text-campaign-text-sec/30">|</span>
                    <Clock size={10} /> Creado {selectedGroup.creation ? new Date(selectedGroup.creation * 1000).toLocaleDateString("es-CO") : "—"}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-green-50 dark:bg-green-900/20 text-green-600 dark:text-green-400 text-xs font-bold">
                  <Radio size={10} className="animate-pulse" />
                  Monitoreando
                </div>
              </div>

              {/* Message Stream */}
              <div className="flex-1 p-4 space-y-3 max-h-[450px] overflow-y-auto">
                {messages.length === 0 ? (
                  <div className="flex items-center justify-center h-full min-h-[200px]">
                    <div className="text-center">
                      <MessageSquare size={32} className="mx-auto text-campaign-text-sec/20 mb-3" />
                      <p className="text-sm text-campaign-text-sec dark:text-slate-400">Sin mensajes recientes</p>
                      <p className="text-xs text-campaign-text-sec/50 dark:text-slate-500 mt-1">
                        Los mensajes del grupo apareceran aqui
                      </p>
                    </div>
                  </div>
                ) : messages.map((msg, i) => (
                  <div key={i} className="bg-gray-50 dark:bg-[#0f1729] border border-gray-100 dark:border-[#1e3054] rounded-2xl px-4 py-3">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs font-bold text-campaign-primary dark:text-[#4A7AE5]">
                        {msg.senderName || msg.sender}
                      </span>
                      <span className="text-[10px] text-campaign-text-sec/50 flex items-center gap-1">
                        <Clock size={10} />
                        {msg.timestamp ? new Date(msg.timestamp).toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" }) : ""}
                      </span>
                    </div>
                    <p className="text-sm text-campaign-text dark:text-white">{msg.content}</p>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="flex items-center justify-center h-full min-h-[400px]">
              <div className="text-center">
                <Eye size={48} className="mx-auto text-campaign-text-sec/20 mb-4" />
                <p className="text-campaign-text-sec dark:text-slate-400 font-bold">Selecciona un grupo</p>
                <p className="text-xs text-campaign-text-sec/50 dark:text-slate-500 mt-1">para ver la actividad en tiempo real</p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
