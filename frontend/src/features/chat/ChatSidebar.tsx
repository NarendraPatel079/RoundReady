import { useState } from "react";
import {
  CalendarClock,
  Check,
  LogOut,
  MessageSquare,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { APP_NAME } from "@/config";
import type {
  ChatRecord,
  PublicUser,
  StudyPlanRecord,
  UsageSummary,
  WeakTopicRecord,
} from "@/types/chat";

interface ChatSidebarProps {
  user: PublicUser;
  usage: UsageSummary;
  chats: ChatRecord[];
  activeChatId: string | null;
  studyPlan: StudyPlanRecord | null;
  weakTopics: WeakTopicRecord[];
  isOpenMobile: boolean;
  onCloseMobile: () => void;
  onNewChat: () => void;
  onSelectChat: (chatId: string) => void;
  onRenameChat: (chatId: string, title: string) => Promise<void>;
  onDeleteChat: (chatId: string) => Promise<void>;
  onLogout: () => void;
}

export function ChatSidebar({
  user,
  usage,
  chats,
  activeChatId,
  studyPlan,
  weakTopics,
  isOpenMobile,
  onCloseMobile,
  onNewChat,
  onSelectChat,
  onRenameChat,
  onDeleteChat,
  onLogout,
}: ChatSidebarProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState("");

  const usagePercent = Math.min(
    100,
    usage.limitPerDay > 0 ? Math.round((usage.usedToday / usage.limitPerDay) * 100) : 0
  );

  const commitRename = async (chatId: string) => {
    const trimmed = draftTitle.trim();
    if (trimmed) {
      await onRenameChat(chatId, trimmed);
    }
    setEditingId(null);
  };

  const sidebarBody = (
    <div className="flex h-full flex-col border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center justify-between gap-2 border-b border-slate-200 p-4 dark:border-slate-800">
        <div className="flex items-center gap-2.5">
          <div className="grid h-8 w-8 place-items-center rounded-lg bg-blue-600 text-white">
            <Sparkles className="h-4 w-4" aria-hidden="true" />
          </div>
          <span className="text-sm font-bold tracking-tight">{APP_NAME}</span>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close sidebar"
          className="cursor-pointer rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 md:hidden dark:hover:bg-slate-800"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="p-3">
        <button
          type="button"
          onClick={() => {
            onNewChat();
            onCloseMobile();
          }}
          className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-blue-600 px-3 py-2 text-sm font-semibold text-white transition hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-400"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          New chat
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-2 pb-3" aria-label="Chat history">
        {chats.length === 0 ? (
          <p className="px-3 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
            No conversations yet. Start a new chat to practice.
          </p>
        ) : (
          <ul className="space-y-1">
            {chats.map((chat) => {
              const isActive = chat.id === activeChatId;
              const isEditing = editingId === chat.id;

              return (
                <li key={chat.id}>
                  <div
                    className={`group flex items-center gap-1.5 rounded-xl px-2.5 py-2 text-sm transition ${
                      isActive
                        ? "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300"
                        : "text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                    }`}
                  >
                    <MessageSquare className="h-4 w-4 shrink-0 opacity-70" aria-hidden="true" />
                    {isEditing ? (
                      <div className="flex min-w-0 flex-1 items-center gap-1">
                        <input
                          value={draftTitle}
                          onChange={(e) => setDraftTitle(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") void commitRename(chat.id);
                            if (e.key === "Escape") setEditingId(null);
                          }}
                          autoFocus
                          aria-label="Rename chat"
                          className="min-w-0 flex-1 rounded border border-blue-400 bg-white px-1.5 py-0.5 text-xs text-slate-900 outline-none dark:bg-slate-950 dark:text-slate-50"
                        />
                        <button
                          type="button"
                          onClick={() => void commitRename(chat.id)}
                          aria-label="Save chat title"
                          className="cursor-pointer rounded p-0.5 hover:bg-slate-200 dark:hover:bg-slate-700"
                        >
                          <Check className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            onSelectChat(chat.id);
                            onCloseMobile();
                          }}
                          className="min-w-0 flex-1 cursor-pointer truncate text-left font-medium"
                        >
                          {chat.title}
                        </button>
                        <div className="flex shrink-0 items-center gap-0.5 opacity-100 transition md:opacity-0 md:group-hover:opacity-100">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(chat.id);
                              setDraftTitle(chat.title);
                            }}
                            aria-label={`Rename ${chat.title}`}
                            className="cursor-pointer rounded p-1 text-slate-500 hover:bg-slate-200 hover:text-slate-900 dark:hover:bg-slate-700 dark:hover:text-slate-100"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void onDeleteChat(chat.id)}
                            aria-label={`Delete ${chat.title}`}
                            className="cursor-pointer rounded p-1 text-slate-500 hover:bg-red-100 hover:text-red-700 dark:hover:bg-red-950/60 dark:hover:text-red-300"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </nav>

      <div className="space-y-3 border-t border-slate-200 p-3 dark:border-slate-800">
        <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-[11px] dark:border-slate-800 dark:bg-slate-950">
          <div className="flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-300">
            <CalendarClock className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
            <span>Study Plan &amp; Memory</span>
          </div>
          {studyPlan ? (
            <p className="text-slate-600 dark:text-slate-400">
              Saved:{" "}
              <strong className="text-slate-900 dark:text-slate-100">
                {studyPlan.hoursPerWeek}h/wk × {studyPlan.weeks}w
              </strong>{" "}
              ({studyPlan.weakTopics.join(", ")})
            </p>
          ) : (
            <p className="text-slate-500 dark:text-slate-400">No saved study plan yet.</p>
          )}
          {weakTopics.length > 0 && (
            <div className="flex flex-wrap gap-1 pt-0.5">
              {weakTopics.slice(0, 4).map((w) => (
                <span
                  key={w.id}
                  className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-medium text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                >
                  {w.topic} ({w.lastScore}/10)
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl bg-slate-50 p-2.5 dark:bg-slate-950">
          <div className="mb-1 flex items-center justify-between text-xs">
            <span className="font-medium text-slate-600 dark:text-slate-400">Daily quota</span>
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              {usage.usedToday} / {usage.limitPerDay}
            </span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
            <div
              className={`h-full rounded-full transition-all ${
                usagePercent >= 90 ? "bg-red-500" : "bg-blue-600 dark:bg-blue-400"
              }`}
              style={{ width: `${usagePercent}%` }}
            />
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 px-1">
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
              {user.name}
            </p>
            <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
              {user.email}
            </p>
          </div>
          <button
            type="button"
            onClick={onLogout}
            aria-label="Sign out"
            className="cursor-pointer rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden w-72 shrink-0 md:block">{sidebarBody}</aside>
      {isOpenMobile && (
        <div className="fixed inset-0 z-40 flex md:hidden">
          <div
            className="fixed inset-0 bg-slate-950/50"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-50 h-full w-72 max-w-[85vw]">{sidebarBody}</aside>
        </div>
      )}
    </>
  );
}
