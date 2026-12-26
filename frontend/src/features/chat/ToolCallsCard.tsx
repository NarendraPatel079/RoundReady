import { useState } from "react";
import { AlertTriangle, CheckCircle2, Wrench } from "lucide-react";
import ReactMarkdown from "react-markdown";
import rehypeHighlight from "rehype-highlight";
import remarkGfm from "remark-gfm";
import type { ToolRunData } from "@/types/chat";

interface ToolCallsCardProps {
  data: ToolRunData;
  replyMarkdown: string;
}

export function ToolCallsCard({ data, replyMarkdown }: ToolCallsCardProps) {
  const [expandedIndex, setExpandedIndex] = useState<number | null>(null);

  return (
    <div className="space-y-3">
      {data.toolCalls.length > 0 && (
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              <Wrench className="h-3 w-3" aria-hidden="true" />
              Tools ({data.stepsUsed} {data.stepsUsed === 1 ? "step" : "steps"}):
            </span>
            {data.toolCalls.map((call, idx) => {
              const isOpen = expandedIndex === idx;
              return (
                <button
                  key={`${call.name}-${idx}`}
                  type="button"
                  onClick={() => setExpandedIndex(isOpen ? null : idx)}
                  className={`inline-flex cursor-pointer items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition ${
                    call.ok
                      ? "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300"
                      : "border-red-200 bg-red-50 text-red-800 hover:bg-red-100 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300"
                  }`}
                >
                  {call.ok ? (
                    <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                  ) : (
                    <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                  )}
                  {call.name}
                </button>
              );
            })}
          </div>

          {expandedIndex !== null && data.toolCalls[expandedIndex] && (
            <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-[11px] dark:border-slate-700 dark:bg-slate-950">
              <div>
                <p className="mb-1 font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Validated Args
                </p>
                <pre className="overflow-x-auto rounded-lg bg-slate-900 p-2 text-slate-100">
                  {JSON.stringify(data.toolCalls[expandedIndex].args, null, 2)}
                </pre>
              </div>
              {data.toolCalls[expandedIndex].ok ? (
                <div>
                  <p className="mb-1 font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Tool Output
                  </p>
                  <pre className="overflow-x-auto rounded-lg bg-slate-900 p-2 text-emerald-200">
                    {JSON.stringify(data.toolCalls[expandedIndex].result, null, 2)}
                  </pre>
                </div>
              ) : (
                <p className="font-medium text-red-700 dark:text-red-300">
                  {data.toolCalls[expandedIndex].error}
                </p>
              )}
            </div>
          )}
        </div>
      )}

      <div className="prose prose-sm max-w-none break-words dark:prose-invert">
        <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeHighlight]}>
          {replyMarkdown}
        </ReactMarkdown>
      </div>
    </div>
  );
}
