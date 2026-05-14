// WhatsApp module TypeScript interfaces

export interface WhatsAppInstance {
  userId: string;
  instanceName: string;
  phoneNumber: string;
  status: "disconnected" | "qr_pending" | "connected" | "banned";
  createdAt: string;
  lastConnected: string;
}

export interface WhatsAppMessage {
  id: string;
  timestamp: string;
  direction: "inbound" | "outbound" | "blocked";
  content: string;
  senderName?: string;
  phone?: string;
  messageType?: string;
  agentId?: string;
  humanOverride?: boolean;
}

export interface WhatsAppGroup {
  jid: string;
  name: string;
  instance: string;
  addedAt: string;
  active: boolean;
  memberCount?: number;
  description?: string;
}

export interface WhatsAppPoll {
  pollId: string;
  question: string;
  options: string[];
  recipients: string[];
  createdBy: string;
  createdAt: string;
  status: "active" | "closed";
  voteCount?: number;
}

export interface PollResult {
  meta: WhatsAppPoll;
  votes: PollVote[];
  totalVotes: number;
  totalRecipients: number;
  results: Record<string, number>;
}

export interface PollVote {
  voter: string;
  selected: string[];
  votedAt: string;
}

export interface ComplianceResult {
  verdict: "APROBADO" | "REQUIERE_AJUSTES" | "RECHAZADO";
  reason: string;
  suggestions: string;
}

export interface AuditEntry {
  timestamp: string;
  userId: string;
  instance: string;
  recipient: string;
  messageType: string;
  messageContent: string;
  complianceVerdict: string;
  complianceReason: string;
  feature: string;
}

export interface CrisisAlert {
  id?: string;
  timestamp: string;
  severity: number;
  sourceGroup: string;
  triggerMessage: string;
  aiAnalysis: string;
  suggestedResponse: string;
  status: "new" | "acknowledged" | "resolved";
  keywords?: string[];
  senderName?: string;
  // Monitor-specific fields (present when from proactive monitor)
  source_type?: "rss" | "trends" | "web_search";
  source_name?: string;
  source_url?: string;
  sentiment?: "positive" | "negative" | "neutral";
  sentiment_score?: number;
  entities?: string[];
  monitor_keywords?: string[];
  monitor_score?: number;
}

export interface MonitorAlert {
  id: string;
  agent_id: string;
  agent_name: string;
  title: string;
  message: string;
  severity: string;
  severity_num?: number;
  category: string;
  timestamp: string;
  read: boolean;
  source_type?: "rss" | "trends" | "web_search";
  source_name?: string;
  source_url?: string;
  sentiment?: "positive" | "negative" | "neutral";
  sentiment_score?: number;
  entities?: string[];
  monitor_keywords?: string[];
  monitor_score?: number;
}

export interface ChatbotConversation {
  phone: string;
  lastMessage: WhatsAppMessage;
  messageCount: number;
  humanOverride?: boolean;
}

export interface MessageTemplate {
  id: string;
  category: string;
  title: string;
  bodyTemplate: string;
  variables: string[];
}

export interface GroupMessage {
  timestamp: string;
  sender: string;
  senderName: string;
  content: string;
  messageId: string;
  type: string;
}

export interface ConnectionState {
  qr?: string;
  state: string;
  phone?: string;
}
