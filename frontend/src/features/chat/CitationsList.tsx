import { useState } from "react";
import { AlertCircle, BookOpen } from "lucide-react";
import type { Citation } from "@/types/chat";

interface CitationsListProps {
  citations?: Citation[];
  grounded?: boolean;
}

export function CitationsList({ citations = [], grounded }: CitationsListProps) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  if (grounded === false) {
    return (
      <div className="mt-2.5 flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-medium text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-300">
        <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        Not found in your attached files — answered from general knowledge.
      </div>
    );
  }

  if (citations.length === 0) {
    return null;
  }

  return (
    <div className="mt-2.5 space-y-2 border-t border-slate-100 pt-2 dark:border-slate-800">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
          <BookOpen className="h-3 w-3" aria-hidden="true" />
          Sources:
        </span>
        {citations.map((c, idx) => {
          const isOpen = activeIndex === idx;
          return (
            <button
              key={`${c.fileId}-${c.section}-${idx}`}
              type="button"
              onClick={() => setActiveIndex(isOpen ? null : idx)}
              className={`cursor-pointer rounded-full border px-2 py-0.5 text-[11px] font-medium transition ${
                isOpen
                  ? "border-blue-400 bg-blue-50 text-blue-700 dark:border-blue-600 dark:bg-blue-950/60 dark:text-blue-300"
                  : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800"
              }`}
            >
              {c.fileName} · {c.section} · {Math.round(c.score * 100)}%
            </button>
          );
        })}
      </div>

      {activeIndex !== null && citations[activeIndex] && (
        <blockquote className="rounded-xl border border-blue-200 bg-blue-50/50 px-3 py-2 text-[11px] leading-relaxed text-slate-700 dark:border-blue-900/60 dark:bg-blue-950/20 dark:text-slate-300">
          <p className="mb-1 font-semibold text-blue-800 dark:text-blue-300">
            {citations[activeIndex].fileName} — {citations[activeIndex].section}
          </p>
          <p>{citations[activeIndex].snippet}</p>
        </blockquote>
      )}
    </div>
  );
}
