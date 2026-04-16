export type Platform = "twitter" | "instagram" | "facebook" | "tiktok" | "youtube" | "linkedin" | "blog" | "forum" | "news" | "unknown";

export interface SocialComment {
  id: string;
  platform: Platform;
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
  source_type?: "social" | "news";
  news_source?: string;
  entities?: string[];
  // Engagement & relevance metrics
  likes?: number;
  shares?: number;
  views?: number;
  replies_count?: number;
  follower_count?: number;
  engagement_score?: number;
  relevance_score?: number;
  reach_estimate?: number;
  hashtags?: string[];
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

export interface CandidateSentimentPoint {
  date: string;
  entity_id: string;
  label: string;
  positive_pct: number;
  negative_pct: number;
  neutral_pct: number;
  total: number;
}

export interface CandidateSentimentResponse {
  candidates: Record<string, string>;
  timeline: CandidateSentimentPoint[];
}

export interface SocialSettings {
  human_approval_enabled: boolean;
  keywords: string[];
  poll_interval_seconds: number;
  auto_respond_to_positive: boolean;
}

// ---- Brand24-style analytics types ----

export interface MentionsReachPoint {
  date: string;
  mentions: number;
  reach: number;
  engagement: number;
}

export interface OverviewMetrics {
  total_mentions: number;
  mentions_change_pct: number;
  total_reach: number;
  reach_change_pct: number;
  positive_count: number;
  positive_change_pct: number;
  negative_count: number;
  negative_change_pct: number;
  presence_score: number;
  total_engagement: number;
  reactions_count: number;
  social_mentions: number;
  news_mentions: number;
  social_reach: number;
  nonsocial_reach: number;
}

/** Respuesta de /api/social/stats — totals agregados del universo. */
export interface SocialStats {
  total: number;
  positive: number;
  negative: number;
  neutral: number;
  crisis: number;
  by_platform: Record<string, number>;
  by_source_type: Record<string, number>;
  window?: { days: number; hours: number; cutoff: string };
  candidate?: string;
  source?: string;
}

export interface TopInfluencer {
  author: string;
  platform: Platform;
  mention_count: number;
  reach: number;
  follower_count: number;
}

export interface TopInfluencersResponse {
  influencers: TopInfluencer[];
  total: number;
  page: number;
  pages: number;
}

export interface WordCloudItem {
  word: string;
  count: number;
}

export interface HashtagTrend {
  hashtag: string;
  count: number;
}

export interface PresenceScorePoint {
  candidate_id: string;
  date: string;
  score: number;
  components: {
    mention_volume: number;
    reach: number;
    sentiment_ratio: number;
    engagement_rate: number;
    source_diversity: number;
  };
  mentions: number;
  reach: number;
  engagement: number;
}

export interface CollectionStatus {
  last_collection_at: string | null;
  poll_interval_seconds: number;
}

// ---- Influencer Score types ----

export interface InfluencerScore {
  author: string;
  candidate_id: string;
  score: number;
  components: {
    engagement_power: number;
    reach: number;
    mention_frequency: number;
    follower_authority: number;
    platform_diversity: number;
  };
  mention_count: number;
  total_engagement: number;
  total_reach: number;
  follower_count: number;
  platforms: Platform[];
  primary_platform: Platform;
  avg_sentiment: number;
  latest_date: string;
}

export interface InfluencerScoresResponse {
  influencers: InfluencerScore[];
  total: number;
  page: number;
  pages: number;
}

// ---- Candidate Engagement types ----

export interface CandidateEngagementDaily {
  candidate_id: string;
  platform: Platform;
  date: string;
  post_count: number;
  total_likes: number;
  total_shares: number;
  total_comments: number;
  total_views: number;
  avg_engagement_rate: number;
}

export interface CandidateEngagementComparison {
  candidate_id: string;
  total_likes: number;
  total_shares: number;
  total_comments: number;
  total_views: number;
  avg_engagement_rate: number;
  total_posts: number;
}

export interface CandidateEngagementPost {
  candidate_id: string;
  platform: Platform;
  post_id: string;
  post_url: string;
  text: string;
  post_type: string;
  published_at: string;
  metrics: {
    likes: number;
    shares: number;
    comments: number;
    views: number;
    engagement_rate: number;
  };
}

// ---- Media Analysis types ----

export interface MediaCandidateData {
  media_mentions: number;
  share_of_voice: number;
  media_sentiment: { positive: number; negative: number; neutral: number };
  by_source: Record<string, number>;
  label: string;
}

export interface AgendaCorrelation {
  candidate_id: string;
  max_correlation: number;
  lag_hours: number;
  agenda_origin: "media_first" | "social_first" | "simultaneous";
  date?: string;
}

export interface MediaAnalysis {
  date: string;
  candidates: Record<string, MediaCandidateData>;
  agenda_correlations: AgendaCorrelation[];
  total_media_items: number;
}

// ---- Interview Analysis types ----

export interface InterviewAnalysis {
  video_id: string;
  candidate_id: string;
  video_title: string;
  channel: string;
  published_at: string;
  duration: string;
  duration_seconds?: number;
  views: number;
  likes?: number;
  video_url: string;
  transcript_length?: number;
  chunks_analyzed?: number;
  positions: { topic: string; stance: string; quote: string }[];
  promises: { promise: string; context: string; quote: string }[];
  opponent_attacks: { opponent: string; criticism: string; quote: string }[];
  tone: string;
  contradictions: { topic: string; previous_stance: string; current_stance: string; level: string }[];
  summary: { key_points: string[]; target_audience: string; aggressiveness: number };
  analyzed_at: string;
}

export interface CandidatePosition {
  candidate_id: string;
  topic: string;
  current_stance: string;
  history: { stance: string; quote: string; source: { video_id: string; title: string; date: string }; date: string }[];
  created_at: string;
  updated_at: string;
}

// ---- Electoral Nowcasting types ----

export interface NowcastPrediction {
  candidate_id: string;
  candidate_name: string;
  vote_share: number;
  confidence_low: number;
  confidence_high: number;
  signal_strength: number;
  features: Record<string, number>;
}

export interface NowcastResult {
  date: string;
  model_version: string;
  predictions: NowcastPrediction[];
  polling_anchor: { source: string | null; date: string | null; blend_ratio: number };
  computed_at: string;
}
