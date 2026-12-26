import { useEffect, useState } from "react";
import { Play, Plug } from "lucide-react";
import {
  callMcpTool,
  fetchMcpCapabilities,
  type McpCallResponse,
  type McpCapabilities,
} from "@/api/mcpApi";
import { getErrorMessage } from "@/utils/getErrorMessage";

interface McpPopoverProps {
  token: string;
}

export function McpPopover({ token }: McpPopoverProps) {
  const [open, setOpen] = useState(false);
  const [caps, setCaps] = useState<McpCapabilities | null>(null);
  const [testResult, setTestResult] = useState<McpCallResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [testing, setTesting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    setLoading(true);
    setError(null);

    void (async () => {
      try {
        const res = await fetchMcpCapabilities(token, controller.signal);
        setCaps(res);
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(getErrorMessage(err, "Could not connect to MCP server"));
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    })();

    return () => controller.abort();
  }, [open, token]);

  const handleTestCall = async () => {
    setTesting(true);
    setError(null);
    try {
      const outcome = await callMcpTool(token, {
        name: "score_readiness",
        args: { scores: [6, 7, 8, 9], target_score: 8 },
      });
      setTestResult(outcome);
    } catch (err) {
      setError(getErrorMessage(err, "MCP test call failed"));
    } finally {
      setTesting(false);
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
        <Plug className="h-3 w-3 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
        MCP
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="MCP server capabilities"
          className="absolute right-0 z-30 mt-2 w-80 max-w-[90vw] rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xl dark:border-slate-700 dark:bg-slate-900"
        >
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-xs font-bold text-slate-900 dark:text-slate-100">
                MCP Server {caps ? `(${caps.serverName})` : ""}
              </h2>
              {caps && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Transport: <strong>{caps.transport}</strong> · v{caps.protocolVersion}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => void handleTestCall()}
              disabled={testing || loading}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-emerald-600 px-2 py-1 text-[11px] font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
            >
              <Play className="h-3 w-3" />
              {testing ? "Calling…" : "Test call"}
            </button>
          </div>

          {error && (
            <p className="mb-2 rounded-lg bg-red-50 px-2.5 py-1.5 text-[11px] text-red-700 dark:bg-red-950/40 dark:text-red-300">
              {error}
            </p>
          )}

          {loading && !caps ? (
            <p className="py-3 text-center text-xs text-slate-500">Connecting over stdio…</p>
          ) : (
            <div className="space-y-2.5 text-[11px]">
              <div>
                <p className="mb-1 font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Tools ({caps?.tools.length ?? 0})
                </p>
                <ul className="space-y-1">
                  {caps?.tools.map((t) => (
                    <li
                      key={t.name}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 dark:border-slate-800 dark:bg-slate-950"
                    >
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        {t.name}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              {caps && caps.resources.length > 0 && (
                <div>
                  <p className="mb-1 font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Resources ({caps.resources.length})
                  </p>
                  <ul className="space-y-1">
                    {caps.resources.map((r) => (
                      <li
                        key={r.uri}
                        className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-[10px] text-slate-700 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300"
                      >
                        {r.uri}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {testResult && (
                <div>
                  <p className="mb-1 font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
                    Live MCP Call Result
                  </p>
                  <pre className="max-h-32 overflow-auto rounded-lg bg-slate-900 p-2 text-[10px] text-emerald-200">
                    {JSON.stringify(testResult.result ?? testResult.error, null, 2)}
                  </pre>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
