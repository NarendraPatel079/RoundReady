import { useState } from "react";
import { Check, Copy, RotateCcw } from "lucide-react";
import ReactMarkdown from "react-markdown";
import rehypeHighlight from "rehype-highlight";
import remarkGfm from "remark-gfm";
import { CitationsList } from "@/features/chat/CitationsList";
import { StudyPlanApprovalCard } from "@/features/chat/StudyPlanApprovalCard";
import { ToolCallsCard } from "@/features/chat/ToolCallsCard";
import type {
  AgentPlanData,
  AnswerEvaluation,
  InterviewQuestionSet,
  MessageRecord,
  ToolRunData,
} from "@/types/chat";
import { copyToClipboard } from "@/utils/copyToClipboard";
import { formatTokenLabel } from "@/utils/formatTokenLabel";

interface MessageBubbleProps {
  message: MessageRecord;
  isStreaming?: boolean;
  canRegenerate?: boolean;
  isAgentBusy?: boolean;
  onRegenerate?: () => void;
  onScoreQuestion?: (question: string, topic: string) => void;
  onPlanDecision?: (
    messageId: string,
    threadId: string,
    decision: "approve" | "reject",
    feedback?: string
  ) => Promise<void>;
}

function QuestionSetCard({
  data,
  onScoreQuestion,
}: {
  data: InterviewQuestionSet;
  onScoreQuestion?: (question: string, topic: string) => void;
}) {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-full bg-blue-100 px-2.5 py-0.5 text-xs font-semibold text-blue-800 dark:bg-blue-950 dark:text-blue-300">
          {data.topic}
        </span>
        <span className="text-xs text-slate-500 dark:text-slate-400">{data.role}</span>
      </div>
      {data.questions.map((q) => (
        <div
          key={q.id}
          className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-700 dark:bg-slate-950"
        >
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-blue-600 dark:text-blue-400">
              Q{q.id} · {q.focus_area}
            </span>
            <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[11px] font-medium capitalize text-slate-700 dark:bg-slate-800 dark:text-slate-300">
              {q.difficulty}
            </span>
          </div>
          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
            {q.question}
          </p>
          <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400">
            <strong className="font-semibold">Hint:</strong> {q.hint}
          </p>
          {onScoreQuestion && (
            <button
              type="button"
              onClick={() => onScoreQuestion(q.question, data.topic)}
              className="mt-2.5 cursor-pointer rounded-lg border border-blue-200 bg-white px-2.5 py-1 text-xs font-semibold text-blue-700 transition hover:bg-blue-50 dark:border-blue-900 dark:bg-slate-900 dark:text-blue-300 dark:hover:bg-blue-950/60"
            >
              Answer &amp; score this question
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

function EvaluationCard({ data }: { data: AnswerEvaluation }) {
  const scoreColor =
    data.score >= 8
      ? "bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300"
      : data.score >= 5
        ? "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
        : "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300";

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <span className={`rounded-full px-3 py-1 text-sm font-bold ${scoreColor}`}>
          {data.score} / 10
        </span>
        <p className="text-sm font-medium text-slate-900 dark:text-slate-100">{data.verdict}</p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-green-200 bg-green-50/70 p-3 dark:border-green-900/60 dark:bg-green-950/20">
          <h4 className="mb-1.5 text-xs font-bold uppercase tracking-wide text-green-800 dark:text-green-300">
            Strengths
          </h4>
          <ul className="list-disc space-y-1 pl-4 text-xs text-slate-800 dark:text-slate-200">
            {data.strengths.map((s, idx) => (
              <li key={idx}>{s}</li>
            ))}
          </ul>
        </div>

        <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 dark:border-amber-900/60 dark:bg-amber-950/20">
          <h4 className="mb-1.5 text-xs font-bold uppercase tracking-wide text-amber-800 dark:text-amber-300">
            Gaps
          </h4>
          <ul className="list-disc space-y-1 pl-4 text-xs text-slate-800 dark:text-slate-200">
            {data.gaps.map((g, idx) => (
              <li key={idx}>{g}</li>
            ))}
          </ul>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-950">
        <h4 className="mb-1 text-xs font-bold uppercase tracking-wide text-slate-600 dark:text-slate-400">
          Model Answer
        </h4>
        <p className="text-xs leading-relaxed text-slate-800 dark:text-slate-200">
          {data.model_answer}
        </p>
      </div>

      <p className="text-xs text-blue-700 dark:text-blue-300">
        <strong>Follow-up:</strong> {data.follow_up_question}
      </p>
    </div>
  );
}

export function MessageBubble({
  message,
  isStreaming = false,
  canRegenerate = false,
  isAgentBusy = false,
  onRegenerate,
  onScoreQuestion,
  onPlanDecision,
}: MessageBubbleProps) {
  const [copied, setCopied] = useState(false);
  const isUser = message.role === "user";

  const handleCopy = async () => {
    const ok = await copyToClipboard(message.content);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    }
  };

  return (
    <article
      className={`flex ${isUser ? "justify-end" : "justify-start"}`}
      aria-label={isUser ? "Your message" : "Coach reply"}
    >
      <div
        className={`max-w-[92%] rounded-2xl px-4 py-3 sm:max-w-[82%] ${
          isUser
            ? "bg-blue-600 text-white dark:bg-blue-500"
            : "border border-slate-200 bg-white text-slate-900 shadow-sm dark:border-slate-800 dark:bg-slate-900 dark:text-slate-50"
        }`}
      >
        {message.kind === "questions" && message.structuredData ? (
          <QuestionSetCard
            data={message.structuredData as InterviewQuestionSet}
            onScoreQuestion={onScoreQuestion}
          />
        ) : message.kind === "evaluation" && message.structuredData ? (
          <EvaluationCard data={message.structuredData as AnswerEvaluation} />
        ) : message.kind === "tools" && message.structuredData ? (
          <ToolCallsCard
            data={message.structuredData as ToolRunData}
            replyMarkdown={message.content}
          />
        ) : message.kind === "plan_proposal" && message.structuredData ? (
          <StudyPlanApprovalCard
            data={message.structuredData as AgentPlanData}
            isSubmitting={isAgentBusy}
            onDecision={
              onPlanDecision
                ? (decision, feedback) =>
                    onPlanDecision(
                      message.id,
                      (message.structuredData as AgentPlanData).threadId,
                      decision,
                      feedback
                    )
                : undefined
            }
          />
        ) : (
          <div
            className={`prose prose-sm max-w-none break-words ${
              isUser ? "prose-invert" : "dark:prose-invert"
            }`}
          >
            <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeHighlight]}>
              {message.content || (isStreaming ? "…" : "")}
            </ReactMarkdown>
          </div>
        )}

        {!isUser && !isStreaming && (
          <>
            <CitationsList citations={message.citations} grounded={message.grounded} />
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 dark:border-slate-800">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void handleCopy()}
                className="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-slate-600 transition hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
              >
                {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                {copied ? "Copied" : "Copy"}
              </button>
              {canRegenerate && onRegenerate && (
                <button
                  type="button"
                  onClick={onRegenerate}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-slate-600 transition hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                >
                  <RotateCcw className="h-3 w-3" />
                  Regenerate
                </button>
              )}
            </div>
            {message.meta && (
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                {formatTokenLabel(message.meta)}
              </span>
            )}
            </div>
          </>
        )}
      </div>
    </article>
  );
}
