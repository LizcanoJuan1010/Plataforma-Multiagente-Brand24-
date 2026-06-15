"use client";

import { useState, useRef, useCallback, useEffect } from "react";
import type {
  ChatMessage,
  AgentStep,
  ToolExecution,
  ToolStartPayload,
  ToolResultPayload,
  PlanPayload,
  AgentActivatedPayload,
  AgentCompletedPayload,
  FileAttachment,
} from "@/types/paloma-os";
// Generic filter interface — supports both ChatPlusMenu and profile-based filters
interface GenericFilters {
  agentDivisions?: string[];
  knowledgeBases?: string[];
  roles?: string[];
  ragCategories?: string[];
  generation?: string[];
}

interface SendOptions {
  thinking?: boolean;
}
import { getSSEBaseUrl } from "@/lib/sseUrl";
import { apiUrl, getAuthHeaders } from "@/lib/apiBase";

interface UseOrchestratorChatOptions {
  historyLimit?: number;
  endpoint?: string;
  userId?: string;
}

export interface ThinkingState {
  message: string;
  type: "classifying" | "tool_calling" | "generating" | "general";
  round?: number;
  maxRounds?: number;
}

// Feature flag: RESUMABLE_CHAT. Cuando es true y el backend tiene Redis,
// el chat sobrevive a tab switches, navegación entre módulos y móvil en background.
// Cuando es false, usa el flujo legacy (EventSource directo con history en URL).
const RESUMABLE_ENABLED =
  typeof process !== "undefined" &&
  process.env.NEXT_PUBLIC_RESUMABLE_CHAT === "true";

// Storage key prefix para persistir {job_id, last_event_id} en localStorage.
// Clave por userId para soportar multi-usuario en el mismo browser.
function jobStorageKey(userId: string | undefined): string {
  return `paloma_chat_job_${userId || "default"}`;
}

type PersistedJob = {
  job_id: string;
  last_event_id: string;
  started_at: number;
};

function loadPersistedJob(userId: string | undefined): PersistedJob | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(jobStorageKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PersistedJob;
    // Expirar entradas > 1h para no reabrir streams de ayer.
    if (Date.now() - parsed.started_at > 60 * 60 * 1000) {
      window.localStorage.removeItem(jobStorageKey(userId));
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function savePersistedJob(userId: string | undefined, data: PersistedJob): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(jobStorageKey(userId), JSON.stringify(data));
  } catch {
    /* quota or disabled */
  }
}

function clearPersistedJob(userId: string | undefined): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(jobStorageKey(userId));
  } catch {
    /* ignore */
  }
}

export function useOrchestratorChat({ historyLimit = 20, endpoint = "/api/chat/orchestrator/stream", userId }: UseOrchestratorChatOptions = {}) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isStreaming, setIsStreaming] = useState(false);
  const [thinkingText, setThinkingText] = useState("");
  const [thinkingState, setThinkingState] = useState<ThinkingState | null>(null);
  const [agentSteps, setAgentSteps] = useState<AgentStep[]>([]);
  const [activeStepIndex, setActiveStepIndex] = useState(-1);
  const [orchestrationStartTime, setOrchestrationStartTime] = useState<number | null>(null);

  const messagesRef = useRef<ChatMessage[]>([]);
  const stepsRef = useRef<AgentStep[]>([]);
  const activeIdxRef = useRef(-1);
  const rafRef = useRef<number | null>(null);
  const eventSourceRef = useRef<EventSource | null>(null);
  const thinkingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tokenLoggedRef = useRef(false);

  // Resumable-chat state: id del job activo, último event id visto (para dedup
  // y para reconectar con Last-Event-ID), y el último contador de token para UI.
  const activeJobRef = useRef<string | null>(null);
  const lastEventIdRef = useRef<string>("0");
  const tokenCountRef = useRef(0);

  const clearThinking = useCallback(() => {
    setThinkingText("");
    setThinkingState(null);
    if (thinkingTimeoutRef.current) {
      clearTimeout(thinkingTimeoutRef.current);
      thinkingTimeoutRef.current = null;
    }
  }, []);

  const flushState = useCallback(() => {
    const steps = [...stepsRef.current];
    setAgentSteps(steps);
    setActiveStepIndex(activeIdxRef.current);

    // Update last assistant message with current steps
    const msgs = [...messagesRef.current];
    const last = msgs[msgs.length - 1];
    if (last && last.role === "assistant") {
      const combinedContent = steps
        .filter((s) => s.response)
        .map((s) => s.response)
        .join("\n\n");
      msgs[msgs.length - 1] = {
        ...last,
        content: combinedContent,
        agentSteps: steps,
      };
      messagesRef.current = msgs;
      setMessages(msgs);
    }
    rafRef.current = null;
  }, []);

  const scheduleFlush = useCallback(() => {
    if (!rafRef.current) {
      rafRef.current = requestAnimationFrame(() => {
        flushState();
        rafRef.current = null;
      });
    }
  }, [flushState]);

  const updateActiveStep = useCallback(
    (updater: (step: AgentStep) => AgentStep) => {
      const idx = activeIdxRef.current;
      if (idx < 0 || idx >= stepsRef.current.length) return;
      const steps = [...stepsRef.current];
      steps[idx] = updater(steps[idx]);
      stepsRef.current = steps;
      scheduleFlush();
    },
    [scheduleFlush]
  );

  // ------------------------------------------------------------------------
  // Listener binding: mismo conjunto de eventos tanto para legacy como resumable.
  // El único añadido en resumable es guardar `e.lastEventId` en lastEventIdRef.
  // ------------------------------------------------------------------------
  const bindStreamEvents = useCallback(
    (es: EventSource, opts: { resumable: boolean }) => {
      const trackId = (e: MessageEvent) => {
        if (opts.resumable && e.lastEventId) {
          lastEventIdRef.current = e.lastEventId;
          if (activeJobRef.current) {
            savePersistedJob(userId, {
              job_id: activeJobRef.current,
              last_event_id: e.lastEventId,
              started_at: Date.now(),
            });
          }
        }
      };

      es.onopen = () => {
        console.log("[SSE] Connection opened");
      };

      es.addEventListener("thinking", (e) => {
        trackId(e as MessageEvent);
        const raw = (e as MessageEvent).data;
        let message = raw;
        let type: ThinkingState["type"] = "general";
        let round: number | undefined;
        let maxRounds: number | undefined;

        try {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed.message === "string") {
            message = parsed.message;
            type = parsed.type || "general";
            round = parsed.round;
            maxRounds = parsed.max_rounds;
          }
        } catch {
          /* legacy plain text */
        }

        setThinkingText(message);
        setThinkingState({ message, type, round, maxRounds });

        if (thinkingTimeoutRef.current) clearTimeout(thinkingTimeoutRef.current);
        thinkingTimeoutRef.current = setTimeout(() => {
          setThinkingText("");
          setThinkingState(null);
        }, 30000);
      });

      es.addEventListener("plan", (e) => {
        trackId(e as MessageEvent);
        const planData: PlanPayload[] = JSON.parse((e as MessageEvent).data);
        const steps: AgentStep[] = planData.map((p) => ({
          agent_id: p.agent_id,
          agent_name: p.agent_name,
          agent_color: p.agent_color,
          agent_emoji: p.agent_emoji,
          task: p.task,
          status: "pending",
          tools: [],
          response: "",
        }));
        stepsRef.current = steps;
        setAgentSteps(steps);
        setOrchestrationStartTime(Date.now());
        clearThinking();
        flushState();
      });

      es.addEventListener("agent_activated", (e) => {
        trackId(e as MessageEvent);
        const data: AgentActivatedPayload = JSON.parse((e as MessageEvent).data);
        const idx = stepsRef.current.findIndex(
          (s) => s.agent_id === data.agent_id && s.status === "pending"
        );
        if (idx >= 0) {
          const steps = [...stepsRef.current];
          steps[idx] = { ...steps[idx], status: "active" };
          stepsRef.current = steps;
          activeIdxRef.current = idx;
          setAgentSteps(steps);
          setActiveStepIndex(idx);
          flushState();
        }
        clearThinking();
      });

      es.addEventListener("tool_start", (e) => {
        trackId(e as MessageEvent);
        const data: ToolStartPayload = JSON.parse((e as MessageEvent).data);
        const tool: ToolExecution = {
          name: data.name,
          label: data.label,
          args: data.args,
          status: "running",
          preview: "",
          chars: 0,
          call_id: data.call_id,
        };
        updateActiveStep((step) => ({
          ...step,
          tools: [...step.tools, tool],
        }));
        clearThinking();
      });

      es.addEventListener("tool_result", (e) => {
        trackId(e as MessageEvent);
        const data: ToolResultPayload = JSON.parse((e as MessageEvent).data);
        updateActiveStep((step) => ({
          ...step,
          tools: step.tools.map((t) =>
            (data.call_id && t.call_id === data.call_id) ||
            (!data.call_id && t.name === data.name && t.status === "running")
              ? {
                  ...t,
                  status: "done" as const,
                  preview: data.preview,
                  chars: data.chars,
                  attachment: data.attachment,
                }
              : t
          ),
          // Documento .docx generado → acumular en el paso para mostrar el chip
          // de descarga (dedup por file_id).
          generatedFiles: data.attachment
            ? [
                ...(step.generatedFiles ?? []).filter(
                  (f) => f.file_id !== data.attachment!.file_id
                ),
                data.attachment,
              ]
            : step.generatedFiles,
        }));
      });

      es.addEventListener("token", (e) => {
        trackId(e as MessageEvent);
        const token = (e as MessageEvent).data;
        tokenCountRef.current++;
        const idx = activeIdxRef.current;
        if (idx >= 0 && idx < stepsRef.current.length) {
          const steps = [...stepsRef.current];
          steps[idx] = {
            ...steps[idx],
            response: steps[idx].response + token,
          };
          stepsRef.current = steps;
        }
        clearThinking();
        if (tokenCountRef.current % 3 === 0 || tokenCountRef.current <= 5) {
          flushState();
        } else {
          scheduleFlush();
        }
      });

      es.addEventListener("agent_completed", (e) => {
        trackId(e as MessageEvent);
        const data: AgentCompletedPayload = JSON.parse((e as MessageEvent).data);
        const idx = stepsRef.current.findIndex(
          (s) => s.agent_id === data.agent_id && s.status === "active"
        );
        if (idx >= 0) {
          const steps = [...stepsRef.current];
          steps[idx] = { ...steps[idx], status: "completed" };
          stepsRef.current = steps;
          scheduleFlush();
        }
      });

      es.addEventListener("quality_refined", (e) => {
        trackId(e as MessageEvent);
        const improved = (e as MessageEvent).data;
        const idx = activeIdxRef.current;
        if (idx >= 0 && idx < stepsRef.current.length) {
          const steps = [...stepsRef.current];
          steps[idx] = {
            ...steps[idx],
            response: improved,
          };
          stepsRef.current = steps;
        }
        scheduleFlush();
      });

      const finalize = () => {
        es.close();
        eventSourceRef.current = null;
        if (rafRef.current) {
          cancelAnimationFrame(rafRef.current);
          rafRef.current = null;
        }
        const steps = stepsRef.current.map((s) =>
          s.status === "active" ? { ...s, status: "completed" as const } : s
        );
        stepsRef.current = steps;
        flushState();
        setIsStreaming(false);
        clearThinking();
        if (opts.resumable) {
          clearPersistedJob(userId);
          activeJobRef.current = null;
          lastEventIdRef.current = "0";
        }
      };

      es.addEventListener("done", (e) => {
        trackId(e as MessageEvent);
        finalize();
      });
      // Errores emitidos por el runner (no son fallos de red — son de negocio).
      es.addEventListener("error", (e) => {
        // Distinguir: si es un MessageEvent con data tenía un error semántico
        // del runner; si es un Event genérico es fallo de red.
        if ((e as MessageEvent).data !== undefined) {
          trackId(e as MessageEvent);
          const errMsg = (e as MessageEvent).data || "error";
          if (stepsRef.current.length === 0) {
            stepsRef.current = [
              {
                agent_id: "error",
                agent_name: "Error",
                agent_color: "#EF4444",
                agent_emoji: "\u26A0\uFE0F",
                task: "",
                status: "completed",
                tools: [],
                response: `Error: ${errMsg}`,
              },
            ];
          }
          finalize();
        }
      });

      es.onerror = () => {
        // Red caída. En resumable NO hacemos finalize() — dejamos que el browser
        // reintente (EventSource auto-reconnect con Last-Event-ID). Si sigue roto
        // después de un rato, el visibilitychange handler lo manejará.
        if (!opts.resumable) {
          es.close();
          eventSourceRef.current = null;
          if (rafRef.current) {
            cancelAnimationFrame(rafRef.current);
            rafRef.current = null;
          }
          if (stepsRef.current.length === 0) {
            stepsRef.current = [
              {
                agent_id: "error",
                agent_name: "Error",
                agent_color: "#EF4444",
                agent_emoji: "\u26A0\uFE0F",
                task: "",
                status: "completed",
                tools: [],
                response:
                  "Error: no se pudo conectar con el orquestador. Verifica tu configuracion.",
              },
            ];
          }
          flushState();
          setIsStreaming(false);
          clearThinking();
        }
      };
    },
    [userId, clearThinking, flushState, scheduleFlush, updateActiveStep]
  );

  // Abrir un EventSource hacia un job existente (usado al reconectar).
  const openJobStream = useCallback(
    (jobId: string, lastEventId: string) => {
      const qs = new URLSearchParams();
      if (lastEventId && lastEventId !== "0") qs.set("last_event_id", lastEventId);
      const url = `${getSSEBaseUrl()}/api/chat/orchestrator/jobs/${encodeURIComponent(jobId)}/stream${
        qs.toString() ? `?${qs}` : ""
      }`;
      const es = new EventSource(url);
      eventSourceRef.current = es;
      bindStreamEvents(es, { resumable: true });
    },
    [bindStreamEvents]
  );

  const sendMessage = useCallback(
    async (text: string, fileIds: string[] = [], fileAttachments: FileAttachment[] = [], filters?: GenericFilters, options?: SendOptions) => {
      if (!text.trim() || isStreaming) return;

      if (eventSourceRef.current) {
        eventSourceRef.current.close();
        eventSourceRef.current = null;
      }

      const userMsg: ChatMessage = {
        role: "user",
        content: text,
        files: fileAttachments.length > 0 ? fileAttachments : undefined,
      };
      const assistantMsg: ChatMessage = {
        role: "assistant",
        content: "",
        agentSteps: [],
      };
      const newMessages = [...messagesRef.current, userMsg, assistantMsg];
      messagesRef.current = newMessages;
      stepsRef.current = [];
      activeIdxRef.current = -1;
      setMessages(newMessages);
      setIsStreaming(true);
      setThinkingText("Analizando tu mensaje...");
      setThinkingState({ message: "Analizando tu mensaje...", type: "classifying" });
      setAgentSteps([]);
      setActiveStepIndex(-1);
      setOrchestrationStartTime(null);
      tokenLoggedRef.current = false;
      tokenCountRef.current = 0;
      lastEventIdRef.current = "0";

      // Truncar history siguiendo las mismas reglas que el legacy — aplica a ambos
      // flujos porque el backend corta history en tokens de todos modos.
      const MAX_HISTORY_CHARS = 4000;
      const rawHistory = messagesRef.current
        .slice(0, -2)
        .slice(-historyLimit)
        .map((m) => ({ role: m.role, content: m.content || "" }));

      let totalChars = 0;
      const history: { role: string; content: string }[] = [];
      for (let i = rawHistory.length - 1; i >= 0; i--) {
        const msg = rawHistory[i];
        const len = msg.content.length;
        if (totalChars + len > MAX_HISTORY_CHARS) {
          const remaining = MAX_HISTORY_CHARS - totalChars;
          if (remaining > 200) {
            history.unshift({ role: msg.role, content: msg.content.slice(0, remaining) + "..." });
          }
          break;
        }
        history.unshift(msg);
        totalChars += len;
      }

      // --------------------------------------------------------------------
      // RESUMABLE PATH: POST /jobs → open /jobs/:id/stream
      // --------------------------------------------------------------------
      if (RESUMABLE_ENABLED) {
        try {
          const body = {
            message: text,
            history,
            file_ids: fileIds,
            user_id: userId || "default",
            agent_divisions: filters?.agentDivisions || null,
            kb_filter: filters?.knowledgeBases || null,
            roles_context: filters?.roles || null,
            rag_categories: filters?.ragCategories || null,
            generation_caps: filters?.generation || null,
            thinking: options?.thinking === true,
          };
          const res = await fetch(apiUrl("/api/chat/orchestrator/jobs"), {
            method: "POST",
            headers: { "Content-Type": "application/json", ...getAuthHeaders() },
            body: JSON.stringify(body),
          });
          if (!res.ok) {
            throw new Error(`POST /jobs falló: ${res.status}`);
          }
          const { job_id } = (await res.json()) as { job_id: string };
          activeJobRef.current = job_id;
          // §4.1 — Anotar jobId en el último assistant placeholder para que
          // los botones de feedback aparezcan referenciando el job correcto.
          {
            const ms = [...messagesRef.current];
            const lastIdx = ms.length - 1;
            if (lastIdx >= 0 && ms[lastIdx].role === "assistant") {
              ms[lastIdx] = { ...ms[lastIdx], jobId: job_id };
              messagesRef.current = ms;
              setMessages(ms);
            }
          }
          savePersistedJob(userId, {
            job_id,
            last_event_id: "0",
            started_at: Date.now(),
          });
          openJobStream(job_id, "0");
          return;
        } catch (err) {
          console.error("[resumable-chat] POST /jobs failed, falling back to legacy:", err);
          // Fall-through al flujo legacy si el endpoint nuevo falla (ej. sin Redis).
        }
      }

      // --------------------------------------------------------------------
      // LEGACY PATH: EventSource directo con todos los params en URL
      // --------------------------------------------------------------------
      const params = new URLSearchParams({
        message: text,
        history: JSON.stringify(history),
      });
      if (userId) {
        params.set("user_id", userId);
      }
      if (fileIds.length > 0) {
        params.set("file_ids", JSON.stringify(fileIds));
      }
      params.set("tz", Intl.DateTimeFormat().resolvedOptions().timeZone);
      if (filters) {
        if (filters.agentDivisions?.length) params.set("agent_divisions", JSON.stringify(filters.agentDivisions));
        if (filters.knowledgeBases?.length) params.set("kb_filter", JSON.stringify(filters.knowledgeBases));
        if (filters.roles?.length) params.set("roles_context", JSON.stringify(filters.roles));
        if (filters.ragCategories?.length) params.set("rag_categories", JSON.stringify(filters.ragCategories));
        if (filters.generation?.length) params.set("generation_caps", JSON.stringify(filters.generation));
      }
      if (options?.thinking) {
        params.set("thinking", "true");
      }

      // Si el endpoint ya trae query params (ej: "?pin_agent=urania"), los unimos
      // con "&". Sin esto, dos "?" en la URL hacen que FastAPI rechace con 422.
      const sep = endpoint.includes("?") ? "&" : "?";
      const es = new EventSource(`${getSSEBaseUrl()}${endpoint}${sep}${params}`);
      eventSourceRef.current = es;

      // Geolocation en background (no bloquea el streaming)
      if ("geolocation" in navigator) {
        navigator.geolocation.getCurrentPosition(
          () => { /* se usará en el próximo mensaje */ },
          () => { /* denied */ },
          { timeout: 3000, maximumAge: 300000 }
        );
      }

      bindStreamEvents(es, { resumable: false });
    },
    [isStreaming, historyLimit, endpoint, userId, bindStreamEvents, openJobStream]
  );

  const clearMessages = useCallback(() => {
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
      eventSourceRef.current = null;
    }
    messagesRef.current = [];
    stepsRef.current = [];
    activeIdxRef.current = -1;
    setMessages([]);
    setIsStreaming(false);
    setThinkingText("");
    setThinkingState(null);
    setAgentSteps([]);
    setActiveStepIndex(-1);
    setOrchestrationStartTime(null);
    if (thinkingTimeoutRef.current) {
      clearTimeout(thinkingTimeoutRef.current);
      thinkingTimeoutRef.current = null;
    }
    if (RESUMABLE_ENABLED) {
      clearPersistedJob(userId);
      activeJobRef.current = null;
      lastEventIdRef.current = "0";
    }
  }, [userId]);

  const setMessagesExternal = useCallback((msgs: ChatMessage[]) => {
    messagesRef.current = msgs;
    setMessages(msgs);
    const lastAssistant = [...msgs].reverse().find((m) => m.role === "assistant");
    if (lastAssistant?.agentSteps) {
      stepsRef.current = lastAssistant.agentSteps;
      setAgentSteps(lastAssistant.agentSteps);
    }
  }, []);

  // ------------------------------------------------------------------------
  // Auto-resume al montar el hook: si hay job persistido en localStorage,
  // preguntar al backend por status. Si corriendo → reabrir stream. Si done →
  // cargar final_text. Si error/timeout → limpiar.
  // ------------------------------------------------------------------------
  useEffect(() => {
    if (!RESUMABLE_ENABLED) return;
    const persisted = loadPersistedJob(userId);
    if (!persisted) return;

    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(
          apiUrl(`/api/chat/orchestrator/jobs/${encodeURIComponent(persisted.job_id)}`),
          { headers: getAuthHeaders() }
        );
        if (cancelled) return;
        if (!res.ok) {
          clearPersistedJob(userId);
          return;
        }
        const data = (await res.json()) as {
          job_id: string;
          status: string;
          final_text?: string | null;
          error?: string | null;
        };
        if (data.status === "running" || data.status === "pending") {
          // Reconectar al stream. IMPORTANTE: en auto-resume (hook recién
          // montado, no tenemos state en memoria) pedimos replay completo
          // desde "0" para recibir los eventos plan/agent_activated que
          // construyen el árbol de steps. En visibilitychange (sí tenemos
          // state) sí usamos el last_event_id.
          activeJobRef.current = persisted.job_id;
          lastEventIdRef.current = "0";
          tokenCountRef.current = 0;
          stepsRef.current = [];
          activeIdxRef.current = -1;
          setIsStreaming(true);
          // Insertar un assistant placeholder si no hay uno activo.
          const msgs = messagesRef.current;
          const last = msgs[msgs.length - 1];
          if (!last || last.role !== "assistant") {
            const ph: ChatMessage = { role: "assistant", content: "", agentSteps: [] };
            messagesRef.current = [...msgs, ph];
            setMessages(messagesRef.current);
          }
          openJobStream(persisted.job_id, "0");
        } else if (data.status === "done" && data.final_text) {
          // Ya terminó mientras estábamos afuera — injectar el texto final.
          const msgs = messagesRef.current;
          const last = msgs[msgs.length - 1];
          if (last && last.role === "assistant") {
            msgs[msgs.length - 1] = { ...last, content: data.final_text };
          } else {
            msgs.push({ role: "assistant", content: data.final_text, agentSteps: [] });
          }
          messagesRef.current = [...msgs];
          setMessages(messagesRef.current);
          clearPersistedJob(userId);
        } else {
          // error/timeout/cancelled/unknown → limpiar.
          clearPersistedJob(userId);
        }
      } catch {
        clearPersistedJob(userId);
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  // ------------------------------------------------------------------------
  // Page Visibility: al volver de background, si hay job activo pero el stream
  // está cerrado (iOS Safari suspende EventSource), reabrir con Last-Event-ID.
  // ------------------------------------------------------------------------
  useEffect(() => {
    if (!RESUMABLE_ENABLED) return;
    if (typeof document === "undefined") return;

    const onVisibilityChange = () => {
      if (document.visibilityState !== "visible") return;
      const jobId = activeJobRef.current;
      if (!jobId) return;
      const es = eventSourceRef.current;
      // readyState: 0=CONNECTING, 1=OPEN, 2=CLOSED
      if (es && es.readyState === 1) return;
      // Stream roto o cerrado por el browser al backgroundearse → reabrir.
      if (es) {
        try { es.close(); } catch { /* ignore */ }
      }
      openJobStream(jobId, lastEventIdRef.current || "0");
    };

    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => document.removeEventListener("visibilitychange", onVisibilityChange);
  }, [openJobStream]);

  return {
    messages,
    isStreaming,
    thinkingText,
    thinkingState,
    agentSteps,
    activeStepIndex,
    orchestrationStartTime,
    sendMessage,
    clearMessages,
    setMessages: setMessagesExternal,
  };
}
