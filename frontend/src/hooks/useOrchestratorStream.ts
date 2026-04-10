"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { getSSEBaseUrl } from "@/lib/sseUrl";
import { apiUrl } from "@/lib/apiBase";
import type {
  TelemetryEvent,
  OrchestratorStats,
  NeuralDivision,
} from "@/types/neural-center";

const EMPTY_STATS: OrchestratorStats = {
  agent_calls: 0,
  tool_executions: 0,
  compliance_checks: 0,
  alerts_generated: 0,
  tokens_used: 0,
  active_agents: [],
  active_count: 0,
};

export interface UseOrchestratorStreamReturn {
  events: TelemetryEvent[];
  stats: OrchestratorStats;
  divisions: NeuralDivision[];
  connected: boolean;
  activeAgents: Set<string>;
}

export function useOrchestratorStream(): UseOrchestratorStreamReturn {
  const [events, setEvents] = useState<TelemetryEvent[]>([]);
  const [stats, setStats] = useState<OrchestratorStats>(EMPTY_STATS);
  const [divisions, setDivisions] = useState<NeuralDivision[]>([]);
  const [connected, setConnected] = useState(false);
  const [activeAgents, setActiveAgents] = useState<Set<string>>(new Set());

  // rAF batching: accumulate events in a ref, flush once per frame
  const bufferRef = useRef<TelemetryEvent[]>([]);
  const rafRef = useRef<number | null>(null);
  const activeRef = useRef<Set<string>>(new Set());
  // Track activity_id → metadata for enriching completion events
  const activityMapRef = useRef<Map<string, { agent_name?: string; agent_id?: string; action?: string }>>(new Map());

  const flushBuffer = useCallback(() => {
    rafRef.current = null;
    const batch = bufferRef.current;
    if (batch.length === 0) return;
    bufferRef.current = [];

    // Update active agents tracking
    let activeChanged = false;
    for (const evt of batch) {
      if (evt.type === "agent_start" && evt.agent_id) {
        activeRef.current.add(evt.agent_id);
        activeChanged = true;
      } else if (evt.type === "agent_end" && evt.agent_id) {
        activeRef.current.delete(evt.agent_id);
        activeChanged = true;
      } else if (evt.type === "activity_update" && evt.agent_id) {
        if (evt.status === "running") {
          activeRef.current.add(evt.agent_id);
          activeChanged = true;
        } else if (evt.status === "success" || evt.status === "error") {
          activeRef.current.delete(evt.agent_id);
          activeChanged = true;
        }
      }
    }

    setEvents((prev) => [...batch, ...prev].slice(0, 500));

    // Increment local stats
    setStats((prev) => {
      let agentCalls = prev.agent_calls;
      let toolExecs = prev.tool_executions;
      let compChecks = prev.compliance_checks;
      let alertsGen = prev.alerts_generated;
      let tokensUsed = prev.tokens_used;
      for (const evt of batch) {
        if (evt.type === "agent_start") agentCalls++;
        else if (evt.type === "tool_end") toolExecs++;
        else if (evt.type === "compliance_check") compChecks++;
        else if (evt.type === "alert_created" || evt.type === "legal_alert") alertsGen++;
        else if (evt.type === "activity_update") {
          if (evt.status === "running") agentCalls++;
          if (evt.tokens_used) tokensUsed += evt.tokens_used;
        }
      }
      return {
        ...prev,
        agent_calls: agentCalls,
        tool_executions: toolExecs,
        compliance_checks: compChecks,
        alerts_generated: alertsGen,
        tokens_used: tokensUsed,
        active_agents: Array.from(activeRef.current),
        active_count: activeRef.current.size,
      };
    });

    if (activeChanged) {
      setActiveAgents(new Set(activeRef.current));
    }
  }, []);

  // Fetch initial stats + divisions
  useEffect(() => {
    fetch(apiUrl("/api/orchestrator/stats"))
      .then((r) => r.json())
      .then((data) => {
        if (data.stats) setStats(data.stats);
        if (data.divisions) setDivisions(data.divisions);
      })
      .catch(() => {});
  }, []);

  // SSE stream with rAF batching
  useEffect(() => {
    const es = new EventSource(
      `${getSSEBaseUrl()}/api/orchestrator/stream`
    );

    es.addEventListener("telemetry", (e) => {
      try {
        const evt: TelemetryEvent = JSON.parse(e.data);

        // Correlate activity_update events: "running" stores metadata,
        // "success"/"error" enriches from the stored metadata
        if (evt.type === "activity_update" && evt.activity_id) {
          if (evt.status === "running" && evt.agent_name) {
            activityMapRef.current.set(evt.activity_id, {
              agent_name: evt.agent_name,
              agent_id: evt.agent_id,
              action: evt.action,
            });
          } else if (evt.status === "success" || evt.status === "error") {
            const meta = activityMapRef.current.get(evt.activity_id);
            if (meta) {
              if (!evt.agent_name) evt.agent_name = meta.agent_name;
              if (!evt.agent_id) evt.agent_id = meta.agent_id;
              if (!evt.action) evt.action = meta.action;
              activityMapRef.current.delete(evt.activity_id);
            }
          }
        }

        bufferRef.current.push(evt);
        if (rafRef.current === null) {
          rafRef.current = requestAnimationFrame(flushBuffer);
        }
      } catch {
        /* ignore */
      }
    });

    es.onopen = () => setConnected(true);
    es.onerror = () => setConnected(false);

    return () => {
      es.close();
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
      }
    };
  }, [flushBuffer]);

  return { events, stats, divisions, connected, activeAgents };
}
