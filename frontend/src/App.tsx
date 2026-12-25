import { useEffect, useState } from "react";
import { fetchMe, logout, type AuthResponse } from "@/api/authApi";
import { getStoredToken, setStoredToken } from "@/api/client";
import { APP_NAME } from "@/config";
import { AuthPage } from "@/features/auth/AuthPage";
import { ChatWorkspace } from "@/features/chat/ChatWorkspace";
import type { PublicUser, UsageSummary } from "@/types/chat";

type SessionState =
  | { kind: "checking" }
  | { kind: "unauthenticated" }
  | { kind: "authenticated"; token: string; user: PublicUser; usage: UsageSummary };

export function App() {
  const [session, setSession] = useState<SessionState>(() =>
    getStoredToken() ? { kind: "checking" } : { kind: "unauthenticated" }
  );

  useEffect(() => {
    const token = getStoredToken();
    if (!token) return;

    const controller = new AbortController();
    void (async () => {
      try {
        const res = await fetchMe(token, controller.signal);
        setSession({
          kind: "authenticated",
          token,
          user: res.user,
          usage: res.usage,
        });
      } catch {
        if (!controller.signal.aborted) {
          setStoredToken(null);
          setSession({ kind: "unauthenticated" });
        }
      }
    })();
    return () => controller.abort();
  }, []);

  const handleAuthenticated = (auth: AuthResponse) => {
    setStoredToken(auth.token);
    setSession({
      kind: "authenticated",
      token: auth.token,
      user: auth.user,
      usage: auth.usage,
    });
  };

  const handleLogout = () => {
    if (session.kind === "authenticated") {
      void logout(session.token).catch(() => {});
    }
    setStoredToken(null);
    setSession({ kind: "unauthenticated" });
  };

  if (session.kind === "checking") {
    return (
      <main className="grid min-h-screen place-items-center bg-slate-100 text-slate-700 dark:bg-slate-950 dark:text-slate-300">
        <p className="text-sm font-medium">Loading {APP_NAME}…</p>
      </main>
    );
  }

  if (session.kind === "unauthenticated") {
    return <AuthPage onAuthenticated={handleAuthenticated} />;
  }

  return (
    <ChatWorkspace
      token={session.token}
      user={session.user}
      initialUsage={session.usage}
      onLogout={handleLogout}
    />
  );
}
