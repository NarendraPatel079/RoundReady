export interface PublicUser {
  id: string;
  email: string;
  name: string;
  createdAt: string;
}

export interface StoredUser extends PublicUser {
  passwordHash: string;
}

export interface ChatRecord {
  id: string;
  userId: string;
  title: string;
  createdAt: string;
  updatedAt: string;
}

export type MessageRole = "user" | "assistant";
export type MessageKind = "text" | "questions" | "evaluation" | "tools" | "plan_proposal";

export interface StudyPlanRecord {
  id: string;
  userId: string;
  weakTopics: string[];
  hoursPerWeek: number;
  weeks: number;
  planData: Record<string, unknown>;
  approvedAt: string;
  updatedAt: string;
}

export interface WeakTopicRecord {
  id: string;
  userId: string;
  topic: string;
  lastScore: number;
  occurrences: number;
  updatedAt: string;
}

export interface AgentPlanData {
  status: "awaiting_approval" | "approved" | "rejected" | "failed";
  threadId: string;
  weakTopics: string[];
  hoursPerWeek: number;
  weeks: number;
  draftPlan: Record<string, unknown> | null;
  attempts: number;
  stepsUsed: number;
  nodeTrace: string[];
  summary: string;
  feedback?: string | null;
  error?: string | null;
}

export interface ToolCallTrace {
  ok: boolean;
  name: string;
  args: Record<string, unknown>;
  result?: Record<string, unknown>;
  error?: string;
}

export interface ToolRunData {
  toolCalls: ToolCallTrace[];
  stepsUsed: number;
}

export interface ToolSpec {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export interface Citation {
  fileId: string;
  fileName: string;
  section: string;
  snippet: string;
  score: number;
}

export interface MessageMeta {
  model: string;
  temperature: number;
  inputTokens: number;
  outputTokens: number;
  estimated?: boolean;
  stopped?: boolean;
  promptKey?: string;
  promptVersion?: string;
  promptSource?: "remote" | "local";
  fallbackUsed?: boolean;
  grounded?: boolean;
}

export interface FileRecord {
  id: string;
  userId: string;
  chatId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  sectionCount: number;
  chunkCount: number;
  createdAt: string;
}

export interface ChunkRecord {
  id?: string;
  userId: string;
  fileId: string;
  chatId: string;
  fileName: string;
  section: string;
  chunkIndex: number;
  text: string;
  embedding: number[];
}

export interface RetrievedChunkMatch {
  fileId: string;
  fileName: string;
  section: string;
  text: string;
  score: number;
}

export interface PromptStatusItem {
  key: string;
  version: string;
  source: "remote" | "local";
  fallback_used: boolean;
  error?: string | null;
  availableLocalVersions: string[];
}

export interface PromptRegistryStatus {
  source: "remote" | "local";
  defaultRef: string;
  cacheTtlSeconds: number;
  tracingEnabled: boolean;
  tracingProject: string | null;
  prompts: PromptStatusItem[];
}

export interface InterviewQuestion {
  id: number;
  question: string;
  focus_area: string;
  difficulty: "junior" | "mid" | "senior";
  hint: string;
}

export interface InterviewQuestionSet {
  topic: string;
  role: string;
  questions: InterviewQuestion[];
}

export interface AnswerEvaluation {
  score: number;
  verdict: string;
  strengths: string[];
  gaps: string[];
  model_answer: string;
  follow_up_question: string;
}

export interface MessageRecord {
  id: string;
  chatId: string;
  userId: string;
  role: MessageRole;
  kind: MessageKind;
  content: string;
  structuredData?: InterviewQuestionSet | AnswerEvaluation | ToolRunData | AgentPlanData;
  meta?: MessageMeta;
  citations?: Citation[];
  grounded?: boolean;
  createdAt: string;
}

export interface UsageSummary {
  usedToday: number;
  limitPerDay: number;
  dateKey: string;
}
