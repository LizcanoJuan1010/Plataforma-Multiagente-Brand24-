export interface TelemetryEvent {
  type:
    | "agent_start"
    | "agent_end"
    | "tool_start"
    | "tool_end"
    | "memory_write"
    | "compliance_check"
    | "scheduler_task"
    | "alert_created"
    | "activity_update";
  ts: string;
  agent_id?: string;
  agent_name?: string;
  division?: string;
  tool_name?: string;
  args_preview?: string;
  result_len?: number;
  violations?: number;
  context?: string;
  task_name?: string;
  tokens?: number;
  // activity_update fields
  activity_id?: string;
  action?: string;
  status?: string;
  duration_ms?: number;
  error?: string;
  tokens_used?: number;
}

export interface OrchestratorStats {
  agent_calls: number;
  tool_executions: number;
  compliance_checks: number;
  alerts_generated: number;
  tokens_used: number;
  active_agents: string[];
  active_count: number;
}

export interface NeuralAgent {
  id: string;
  name: string;
  emoji: string;
  color: string;
}

export interface NeuralDivision {
  id: string;
  name: string;
  color: string;
  agent_count: number;
  agents: NeuralAgent[];
}

// Activity Log types
export interface Activity {
  id: string;
  agent_id: string;
  agent_name: string;
  action: string;
  status: "running" | "success" | "error";
  started_at: string;
  completed_at?: string;
  duration_ms?: number;
  metadata?: Record<string, unknown>;
  result?: Record<string, unknown>;
  error?: string;
  tokens_used: number;
}

export interface ActivityStats {
  total_activities: number;
  by_agent: Record<
    string,
    { total: number; success: number; error: number; tokens: number; avg_duration_ms?: number }
  >;
  total_tokens: number;
  avg_duration_ms: number;
  success_rate: number;
}

export interface SchedulerJob {
  id: string;
  name: string;
  next_run: string | null;
}
