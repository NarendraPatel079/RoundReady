import { useState } from "react";
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  GitBranch,
  XCircle,
} from "lucide-react";
import type { AgentPlanData } from "@/types/chat";

interface WeeklyAllocation {
  topic: string;
  hours: number;
  focus: string;
}

interface WeeklyPlanEntry {
  week: number;
  total_hours: number;
  allocations: WeeklyAllocation[];
}

interface StudyPlanApprovalCardProps {
  data: AgentPlanData;
  isSubmitting?: boolean;
  onDecision?: (decision: "approve" | "reject", feedback?: string) => Promise<void>;
}

const STATUS_BADGE: Record<
  AgentPlanData["status"],
  { label: string; className: string }
> = {
  awaiting_approval: {
    label: "Awaiting your approval",
    className:
      "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300",
  },
  approved: {
    label: "Approved & Saved",
    className:
      "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300",
  },
  rejected: {
    label: "Rejected",
    className:
      "border-slate-300 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300",
  },
  failed: {
    label: "Failed",
    className:
      "border-red-300 bg-red-50 text-red-800 dark:border-red-800 dark:bg-red-950/50 dark:text-red-300",
  },
};

export function StudyPlanApprovalCard({
  data,
  isSubmitting = false,
  onDecision,
}: StudyPlanApprovalCardProps) {
  const [feedback, setFeedback] = useState("");
  const badge = STATUS_BADGE[data.status];
  const canDecide = data.status === "awaiting_approval" && Boolean(onDecision);

  const plan = data.draftPlan as {
    total_hours?: number;
    hours_per_topic?: number;
    weekly_plan?: WeeklyPlanEntry[];
  } | null;

  const weeklyPlan = Array.isArray(plan?.weekly_plan) ? plan.weekly_plan : [];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-slate-100">
          <CalendarClock className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
          Revision Plan Proposal
        </span>
        <span
          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${badge.className}`}
        >
          {data.status === "approved" && <CheckCircle2 className="h-3 w-3" aria-hidden="true" />}
          {data.status === "rejected" && <XCircle className="h-3 w-3" aria-hidden="true" />}
          {data.status === "failed" && <AlertTriangle className="h-3 w-3" aria-hidden="true" />}
          {badge.label}
        </span>
      </div>

      <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-300">
        {data.summary}
      </p>

      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
        <span className="inline-flex items-center gap-1 font-semibold text-slate-500 dark:text-slate-400">
          <GitBranch className="h-3 w-3" aria-hidden="true" />
          Trace ({data.stepsUsed} {data.stepsUsed === 1 ? "step" : "steps"}, {data.attempts}{" "}
          {data.attempts === 1 ? "attempt" : "attempts"}):
        </span>
        {data.nodeTrace.map((node, idx) => (
          <span
            key={`${node}-${idx}`}
            className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[10px] text-slate-700 dark:bg-slate-800 dark:text-slate-300"
          >
            {node}
          </span>
        ))}
      </div>

      {weeklyPlan.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700">
          <table className="w-full min-w-[320px] border-collapse text-left text-xs">
            <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-600 dark:bg-slate-950 dark:text-slate-400">
              <tr>
                <th className="px-3 py-2 font-semibold">Week</th>
                <th className="px-3 py-2 font-semibold">Topic</th>
                <th className="px-3 py-2 font-semibold">Hours</th>
                <th className="px-3 py-2 font-semibold">Focus</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {weeklyPlan.flatMap((entry) =>
                entry.allocations.map((alloc, idx) => (
                  <tr
                    key={`w${entry.week}-${alloc.topic}-${idx}`}
                    className="bg-white dark:bg-slate-900"
                  >
                    <td className="px-3 py-2 font-medium text-slate-900 dark:text-slate-100">
                      Week {entry.week}
                    </td>
                    <td className="px-3 py-2 text-slate-800 dark:text-slate-200">{alloc.topic}</td>
                    <td className="px-3 py-2 font-semibold text-blue-700 dark:text-blue-300">
                      {alloc.hours}h
                    </td>
                    <td className="px-3 py-2 text-slate-600 dark:text-slate-400">{alloc.focus}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
          {typeof plan?.total_hours === "number" && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
              <span>
                Total: <strong className="text-slate-900 dark:text-slate-100">{plan.total_hours} hrs</strong>
              </span>
              <span>
                {data.hoursPerWeek} hrs/week · {data.weeks} {data.weeks === 1 ? "week" : "weeks"}
              </span>
            </div>
          )}
        </div>
      )}

      {data.feedback && (
        <p className="rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-600 dark:bg-slate-950 dark:text-slate-400">
          <strong>Note:</strong> {data.feedback}
        </p>
      )}

      {canDecide && onDecision && (
        <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50/50 p-3 dark:border-amber-900/60 dark:bg-amber-950/20">
          <label
            htmlFor={`plan-feedback-${data.threadId}`}
            className="block text-[11px] font-medium text-slate-700 dark:text-slate-300"
          >
            Optional feedback (stored on decision)
          </label>
          <input
            id={`plan-feedback-${data.threadId}`}
            value={feedback}
            onChange={(e) => setFeedback(e.target.value)}
            placeholder="e.g. Looks realistic, or adjust Redis hours next time"
            disabled={isSubmitting}
            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-950"
          />
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => void onDecision("reject", feedback.trim() || undefined)}
              className="cursor-pointer rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Reject
            </button>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => void onDecision("approve", feedback.trim() || undefined)}
              className="cursor-pointer rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
            >
              {isSubmitting ? "Saving…" : "Approve & Save Plan"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
