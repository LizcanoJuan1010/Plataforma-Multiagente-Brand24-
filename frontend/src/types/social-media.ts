export interface SocialComment {
  id: string;
  platform: "twitter" | "instagram" | "facebook" | "tiktok" | "youtube" | "linkedin" | "unknown";
  author: string;
  text: string;
  url: string;
  sentiment: "positive" | "negative" | "neutral";
  sentiment_score: number;
  sentiment_scores: {
    POS: number;
    NEG: number;
    NEU: number;
  };
  is_crisis: boolean;
  keyword: string;
  timestamp: string;
  collected_at: string;
}

export interface PendingResponse {
  id: string;
  original_comment: SocialComment;
  proposed_reply: string;
  alternative_reply: string;
  justification: string;
  risk_level: "low" | "medium" | "high";
  compliance_verdict: string;
  compliance_reason: string;
  status: "pending" | "approved" | "rejected" | "auto_approved";
  created_at: string;
  approved_at?: string;
  rejected_at?: string;
  rejection_reason?: string;
}

export interface SentimentAggregate {
  date: string;
  positive: number;
  negative: number;
  neutral: number;
  total: number;
  positive_pct: number;
  negative_pct: number;
  neutral_pct: number;
  updated_at: string;
}

export interface SocialSettings {
  human_approval_enabled: boolean;
  keywords: string[];
  poll_interval_seconds: number;
  auto_respond_to_positive: boolean;
}
