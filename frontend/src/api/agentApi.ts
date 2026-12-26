import { apiRequest } from "@/api/client";
import type {
  AgentPlanData,
  MessageRecord,
  StudyPlanRecord,
  WeakTopicRecord,
} from "@/types/chat";

export interface AgentMemoryResponse {
  studyPlan: StudyPlanRecord | null;
  weakTopics: WeakTopicRecord[];
}

export interface StartAgentPlanResponse {
  userMessage: MessageRecord;
  assistantMessage: MessageRecord;
  updatedTitle: string | null;
}

export interface ResumeAgentPlanResponse {
  result: AgentPlanData;
  savedPlan: StudyPlanRecord | null;
  assistantMessage: MessageRecord | null;
}

export function fetchAgentMemory(token: string, signal?: AbortSignal) {
  return apiRequest<AgentMemoryResponse>("/api/agent/memory", {
    method: "GET",
    token,
    signal,
  });
}

export function startAgentPlan(
  token: string,
  chatId: string,
  params: { weakTopics: string[]; hoursPerWeek: number; weeks: number }
) {
  return apiRequest<StartAgentPlanResponse>(`/api/chats/${chatId}/agent/plan`, {
    method: "POST",
    token,
    body: JSON.stringify(params),
  });
}

export function resumeAgentPlan(
  token: string,
  chatId: string,
  params: {
    threadId: string;
    messageId?: string;
    decision: "approve" | "reject";
    feedback?: string;
  }
) {
  return apiRequest<ResumeAgentPlanResponse>(`/api/chats/${chatId}/agent/resume`, {
    method: "POST",
    token,
    body: JSON.stringify(params),
  });
}
