// Condor AI Agent System Types

export interface Division {
  id: string;
  name: string;
  color: string;
  agents: Agent[];
}

export interface Agent {
  id: string;
  name: string;
  description: string;
  color: string;
  has_tools: boolean;
}

export interface SelectedAgent extends Agent {
  divisionName: string;
}

export interface AgentSelectedPayload {
  agent_id: string;
  agent_name: string;
  agent_color: string;
}

export interface PlanPayload {
  agent_id: string;
  agent_name: string;
  agent_color: string;
  agent_emoji: string;
  task: string;
}

export interface AgentActivatedPayload extends PlanPayload {
  step: number;
  total_steps: number;
}

export interface AgentCompletedPayload {
  agent_id: string;
  agent_name: string;
}

export interface AgentStep {
  agent_id: string;
  agent_name: string;
  agent_color: string;
  agent_emoji: string;
  task: string;
  status: "pending" | "active" | "completed";
  tools: ToolExecution[];
  response: string;
  // Documentos .docx generados por el agente durante este paso (descargables).
  generatedFiles?: GeneratedAttachment[];
}

export interface GeneratedAttachment {
  file_id: string;
  filename: string;
  title?: string;
  kind?: string; // "docx" | "tutela"
  size?: number;
  download_url: string;
}

export interface FileAttachment {
  id: string;
  name: string;
  size: number;
  content_type: string;
  char_count?: number;
  page_count?: number | null;
  thumbnail_url?: string | null;
}

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  tools?: ToolExecution[];
  routedAgent?: AgentSelectedPayload;
  agentSteps?: AgentStep[];
  files?: FileAttachment[];
  // §4.1 — id del chat job para feedback. Solo en mensajes assistant emitidos
  // por el orquestador resumable; ausente en mensajes user.
  jobId?: string;
}

export interface ToolExecution {
  name: string;
  label: string;
  args: string;
  status: "running" | "done";
  preview: string;
  chars: number;
  call_id?: string;
  attachment?: GeneratedAttachment;
}

export interface ToolStartPayload {
  name: string;
  label: string;
  args: string;
  index: number;
  call_id?: string;
}

export interface ToolResultPayload {
  name: string;
  label: string;
  preview: string;
  chars: number;
  index: number;
  call_id?: string;
  attachment?: GeneratedAttachment;
}

export interface AgentMemory {
  content: string;
  category: string;
  timestamp: string;
  score?: number;
}
