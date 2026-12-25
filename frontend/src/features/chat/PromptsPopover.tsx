import { useEffect, useState } from "react";
import { GitBranch, RefreshCw } from "lucide-react";
import { fetchPromptStatus, refreshPromptCache } from "@/api/promptApi";
import type { PromptRegistryStatus } from "@/types/chat";
import { getErrorMessage } from "@/utils/getErrorMessage";

interface PromptsPopoverProps {
  token: string;
}

export function PromptsPopover({ token }: PromptsPopoverProps) {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<PromptRegistryStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    setLoading(true);
    setError(null);

    void (async () => {
      try {
        const res = await fetchPromptStatus(token, controller.signal);
        setStatus(res);
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(getErrorMessage(err, "Could not load prompt registry status"));
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    })();

    return () => controller.abort();
  }, [open, token]);

  const handleRefresh = async () => {
    setLoading(true);
    setError(null);
    try {
      const refreshed = await refreshPromptCache(token);
      setStatus((prev) =>
        prev ? { ...prev, prompts: refreshed.prompts } : null
      );
      if (!status) {
        setStatus(await fetchPromptStatus(token));
      }
    } catch (err) {
      setError(getErrorMessage(err, "Could not refresh prompt cache"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
      >
        <GitBranch className="h-3 w-3 text-blue-600 dark:text-blue-400" aria-hidden="true" />
        Prompts
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Prompt registry status"
          className="absolute right-0 z-30 mt-2 w-80 max-w-[90vw] rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xl dark:border-slate-700 dark:bg-slate-900"
        >
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-xs font-bold text-slate-900 dark:text-slate-100">
                Prompt Registry
              </h2>
              {status && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Mode: <strong>{status.source}</strong> · Tracing:{" "}
                  <strong>{status.tracingEnabled ? "on" : "off"}</strong>
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => void handleRefresh()}
              disabled={loading}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 transition hover:bg-slate-100 disabled:opacity-60 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <RefreshCw className={`h-3 w-3 ${loading ? "animate-spin" : ""}`} />
              Refresh
            </button>
          </div>

          {error && (
            <p className="mb-2 rounded-lg bg-red-50 px-2.5 py-1.5 text-[11px] text-red-700 dark:bg-red-950/40 dark:text-red-300">
              {error}
            </p>
          )}

          {loading && !status ? (
            <p className="py-3 text-center text-xs text-slate-500">Loading…</p>
          ) : (
            <ul className="space-y-2">
              {status?.prompts.map((item) => (
                <li
                  key={item.key}
                  className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-[11px] dark:border-slate-800 dark:bg-slate-950"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-semibold text-slate-900 dark:text-slate-100">
                      {item.key.replace(/^roundready-/, "")}
                    </span>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 font-semibold ${
                        item.fallback_used
                          ? "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
                          : item.source === "remote"
                            ? "bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300"
                            : "bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                      }`}
                    >
                      {item.version} · {item.fallback_used ? "fallback" : item.source}
                    </span>
                  </div>
                  <p className="mt-1 text-slate-500 dark:text-slate-400">
                    Local versions: {item.availableLocalVersions.join(", ")}
                  </p>
                  {item.fallback_used && item.error && (
                    <p className="mt-1 truncate text-amber-700 dark:text-amber-300" title={item.error}>
                      Fallback reason: {item.error}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
