import { useActionState, useState } from "react";
import { ShieldAlert, Sparkles } from "lucide-react";
import { login, signup, type AuthResponse } from "@/api/authApi";
import { APP_NAME } from "@/config";
import { getErrorMessage } from "@/utils/getErrorMessage";

interface AuthPageProps {
  onAuthenticated: (auth: AuthResponse) => void;
}

type AuthMode = "login" | "signup";

export function AuthPage({ onAuthenticated }: AuthPageProps) {
  const [mode, setMode] = useState<AuthMode>("login");

  const [error, formAction, isPending] = useActionState(
    async (_prevError: string | null, formData: FormData): Promise<string | null> => {
      const email = String(formData.get("email") ?? "").trim();
      const password = String(formData.get("password") ?? "");
      const name = String(formData.get("name") ?? "").trim();

      try {
        const result =
          mode === "signup"
            ? await signup({ name, email, password })
            : await login({ email, password });
        onAuthenticated(result);
        return null;
      } catch (err) {
        return getErrorMessage(err, "Authentication failed. Please try again.");
      }
    },
    null
  );

  return (
    <main className="grid min-h-screen place-items-center bg-slate-100 p-4 text-slate-900 dark:bg-slate-950 dark:text-slate-50">
      <section className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl shadow-slate-900/5 sm:p-8 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-6 flex items-center gap-3">
          <div className="grid h-10 w-10 place-items-center rounded-xl bg-blue-600 text-white">
            <Sparkles className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-xl font-bold leading-tight">{APP_NAME}</h1>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              AI Interview Coach · Phase 1
            </p>
          </div>
        </div>

        <div
          className="mb-5 grid grid-cols-2 rounded-xl bg-slate-100 p-1 dark:bg-slate-800"
          role="tablist"
          aria-label="Authentication mode"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === "login"}
            onClick={() => setMode("login")}
            className={`cursor-pointer rounded-lg py-2 text-sm font-semibold transition ${
              mode === "login"
                ? "bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-50"
                : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
            }`}
          >
            Sign in
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "signup"}
            onClick={() => setMode("signup")}
            className={`cursor-pointer rounded-lg py-2 text-sm font-semibold transition ${
              mode === "signup"
                ? "bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-50"
                : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
            }`}
          >
            Create account
          </button>
        </div>

        <form action={formAction} className="space-y-4">
          {mode === "signup" && (
            <div>
              <label htmlFor="auth-name" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Name
              </label>
              <input
                id="auth-name"
                name="name"
                type="text"
                required
                minLength={2}
                placeholder="Alex Developer"
                autoComplete="name"
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          )}

          <div>
            <label htmlFor="auth-email" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Email
            </label>
            <input
              id="auth-email"
              name="email"
              type="email"
              required
              placeholder="you@example.com"
              autoComplete="email"
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <div>
            <label htmlFor="auth-password" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Password
            </label>
            <input
              id="auth-password"
              name="password"
              type="password"
              required
              minLength={mode === "signup" ? 8 : 1}
              placeholder={mode === "signup" ? "At least 8 characters" : "Your password"}
              autoComplete={mode === "signup" ? "new-password" : "current-password"}
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          {error && (
            <p
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
            >
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={isPending}
            className="w-full cursor-pointer rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-65 dark:bg-blue-500 dark:hover:bg-blue-400"
          >
            {isPending
              ? mode === "signup"
                ? "Creating account…"
                : "Signing in…"
              : mode === "signup"
                ? "Create account"
                : "Sign in"}
          </button>
        </form>

        <div className="mt-5 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-300">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p>
            Free AI tiers may use prompts to improve models. Practice with sample or anonymised notes only.
          </p>
        </div>
      </section>
    </main>
  );
}
