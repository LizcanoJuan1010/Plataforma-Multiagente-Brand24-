// PalomaOS Agent System Types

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

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  tools?: ToolExecution[];
}

export interface ToolExecution {
  name: string;
  label: string;
  args: string;
  status: "running" | "done";
  preview: string;
  chars: number;
}

export interface ToolStartPayload {
  name: string;
  label: string;
  args: string;
  index: number;
}

export interface ToolResultPayload {
  name: string;
  label: string;
  preview: string;
  chars: number;
  index: number;
}

export interface AgentMemory {
  content: string;
  category: string;
  timestamp: string;
  score?: number;
}
