import { useCallback, useEffect, useRef, useState, type DragEvent } from "react";
import { Menu, Sparkles, Upload } from "lucide-react";
import { fetchAgentMemory, resumeAgentPlan, startAgentPlan } from "@/api/agentApi";
import {
  createChat,
  deleteChat,
  generateQuestions,
  getChat,
  listChats,
  regenerateLastReply,
  renameChat,
  runChatWithTools,
  scoreAnswer,
  streamChatMessage,
} from "@/api/chatApi";
import { deleteFile, listFiles, uploadFile } from "@/api/fileApi";
import { APP_NAME } from "@/config";
import { ChatSidebar } from "@/features/chat/ChatSidebar";
import { Composer, type CoachingPanelMode } from "@/features/chat/Composer";
import { MessageBubble } from "@/features/chat/MessageBubble";
import { McpPopover } from "@/features/chat/McpPopover";
import { PromptsPopover } from "@/features/chat/PromptsPopover";
import type {
  ChatRecord,
  Citation,
  FileQuota,
  FileRecord,
  MessageRecord,
  PublicUser,
  StudyPlanRecord,
  UsageSummary,
  WeakTopicRecord,
} from "@/types/chat";
import { getErrorMessage } from "@/utils/getErrorMessage";

interface ChatWorkspaceProps {
  token: string;
  user: PublicUser;
  initialUsage: UsageSummary;
  onLogout: () => void;
}

const DEFAULT_FILE_QUOTA: FileQuota = {
  usedFiles: 0,
  maxFilesPerUser: 10,
  maxFileSizeMb: 5,
};

export function ChatWorkspace({
  token,
  user,
  initialUsage,
  onLogout,
}: ChatWorkspaceProps) {
  const [chats, setChats] = useState<ChatRecord[]>([]);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [messages, setMessages] = useState<MessageRecord[]>([]);
  const [files, setFiles] = useState<FileRecord[]>([]);
  const [fileQuota, setFileQuota] = useState<FileQuota>(DEFAULT_FILE_QUOTA);
  const [uploadingFileName, setUploadingFileName] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  const [usage, setUsage] = useState<UsageSummary>(initialUsage);
  const [temperature, setTemperature] = useState(0.7);
  const [isStreaming, setIsStreaming] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [panelMode, setPanelMode] = useState<CoachingPanelMode>(null);
  const [scorePrefill, setScorePrefill] = useState({ question: "", topic: "" });
  const [studyPlan, setStudyPlan] = useState<StudyPlanRecord | null>(null);
  const [weakTopics, setWeakTopics] = useState<WeakTopicRecord[]>([]);

  const streamAbortRef = useRef<AbortController | null>(null);
  const endOfMessagesRef = useRef<HTMLDivElement | null>(null);

  const refreshAgentMemory = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const mem = await fetchAgentMemory(token, signal);
        setStudyPlan(mem.studyPlan);
        setWeakTopics(mem.weakTopics);
      } catch {
        // Memory summary is supplementary; avoid blocking core chat UI.
      }
    },
    [token]
  );

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const [res] = await Promise.all([
          listChats(token, controller.signal),
          refreshAgentMemory(controller.signal),
        ]);
        setChats(res.chats);
        setUsage(res.usage);
        if (res.chats.length > 0) {
          setActiveChatId(res.chats[0].id);
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(getErrorMessage(err, "Could not load chat history"));
        }
      }
    })();
    return () => controller.abort();
  }, [token, refreshAgentMemory]);

  useEffect(() => {
    if (!activeChatId) {
      setMessages([]);
      setFiles([]);
      return;
    }
    const controller = new AbortController();
    void (async () => {
      try {
        const [chatRes, filesRes] = await Promise.all([
          getChat(token, activeChatId, controller.signal),
          listFiles(token, activeChatId, controller.signal),
        ]);
        setMessages(chatRes.messages);
        setFiles(filesRes.files);
        setFileQuota(filesRes.quota);
        setError(null);
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(getErrorMessage(err, "Could not load conversation"));
        }
      }
    })();
    return () => controller.abort();
  }, [token, activeChatId]);

  useEffect(() => {
    endOfMessagesRef.current?.scrollIntoView?.({ behavior: "smooth" });
  }, [messages, isStreaming]);

  useEffect(() => {
    return () => streamAbortRef.current?.abort();
  }, []);

  const ensureActiveChat = useCallback(async (): Promise<string> => {
    if (activeChatId) return activeChatId;
    const created = await createChat(token);
    setChats((prev) => [created.chat, ...prev]);
    setActiveChatId(created.chat.id);
    return created.chat.id;
  }, [activeChatId, token]);

  const handleNewChat = async () => {
    setError(null);
    streamAbortRef.current?.abort();
    setIsStreaming(false);
    try {
      const created = await createChat(token);
      setChats((prev) => [created.chat, ...prev]);
      setActiveChatId(created.chat.id);
      setMessages([]);
      setFiles([]);
    } catch (err) {
      setError(getErrorMessage(err, "Could not create chat"));
    }
  };

  const handleRenameChat = async (chatId: string, title: string) => {
    try {
      const res = await renameChat(token, chatId, title);
      setChats((prev) => prev.map((c) => (c.id === chatId ? res.chat : c)));
    } catch (err) {
      setError(getErrorMessage(err, "Could not rename chat"));
    }
  };

  const handleDeleteChat = async (chatId: string) => {
    try {
      await deleteChat(token, chatId);
      setChats((prev) => {
        const next = prev.filter((c) => c.id !== chatId);
        if (activeChatId === chatId) {
          setActiveChatId(next[0]?.id ?? null);
          setMessages([]);
          setFiles([]);
        }
        return next;
      });
    } catch (err) {
      setError(getErrorMessage(err, "Could not delete chat"));
    }
  };

  const handleUploadFile = async (file: File) => {
    setError(null);
    setUploadingFileName(file.name);
    setUploadProgress(0);
    try {
      const chatId = await ensureActiveChat();
      const res = await uploadFile(token, {
        chatId,
        file,
        onProgress: setUploadProgress,
      });
      setFiles((prev) => [...prev, res.file]);
      setFileQuota(res.quota);
    } catch (err) {
      setError(getErrorMessage(err, "Could not upload file"));
    } finally {
      setUploadingFileName(null);
      setUploadProgress(0);
    }
  };

  const handleDeleteFile = async (fileId: string) => {
    setError(null);
    try {
      const res = await deleteFile(token, fileId);
      setFiles((prev) => prev.filter((f) => f.id !== fileId));
      setFileQuota(res.quota);
    } catch (err) {
      setError(getErrorMessage(err, "Could not delete file"));
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const dropped = e.dataTransfer.files?.[0];
    if (dropped && !uploadingFileName) {
      void handleUploadFile(dropped);
    }
  };

  const runStream = async (
    chatId: string,
    mode: "send" | "regenerate",
    content?: string
  ) => {
    streamAbortRef.current?.abort();
    const controller = new AbortController();
    streamAbortRef.current = controller;
    setError(null);
    setIsStreaming(true);

    const tempAssistantId = `streaming-${Date.now()}`;
    const tempAssistant: MessageRecord = {
      id: tempAssistantId,
      chatId,
      userId: user.id,
      role: "assistant",
      kind: "text",
      content: "",
      createdAt: new Date().toISOString(),
    };

    if (mode === "regenerate") {
      setMessages((prev) => {
        const copy = [...prev];
        if (copy[copy.length - 1]?.role === "assistant") {
          copy.pop();
        }
        return [...copy, tempAssistant];
      });
    } else {
      setMessages((prev) => [...prev, tempAssistant]);
    }

    const handlers = {
      onStart: (data: {
        userMessage: MessageRecord | null;
        updatedTitle: string | null;
        usage: UsageSummary;
        citations?: Citation[];
        grounded?: boolean | null;
      }) => {
        setUsage(data.usage);
        const enrichedTemp: MessageRecord = {
          ...tempAssistant,
          citations: data.citations,
          grounded: typeof data.grounded === "boolean" ? data.grounded : undefined,
        };
        if (data.userMessage) {
          setMessages((prev) => {
            const withoutTemp = prev.filter((m) => m.id !== tempAssistantId);
            return [...withoutTemp, data.userMessage!, enrichedTemp];
          });
        }
        if (data.updatedTitle) {
          setChats((prev) =>
            prev.map((c) => (c.id === chatId ? { ...c, title: data.updatedTitle! } : c))
          );
        }
      },
      onDelta: (delta: string) => {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === tempAssistantId ? { ...m, content: m.content + delta } : m
          )
        );
      },
      onDone: (data: { assistantMessage: MessageRecord | null }) => {
        if (data.assistantMessage) {
          setMessages((prev) =>
            prev.map((m) => (m.id === tempAssistantId ? data.assistantMessage! : m))
          );
        } else {
          setMessages((prev) => prev.filter((m) => m.id !== tempAssistantId));
        }
      },
      onError: (msg: string) => {
        setError(msg);
      },
    };

    try {
      if (mode === "send" && content) {
        await streamChatMessage(token, chatId, { content, temperature }, controller.signal, handlers);
      } else {
        await regenerateLastReply(token, chatId, { temperature }, controller.signal, handlers);
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        setError(getErrorMessage(err, "Failed to stream reply"));
        setMessages((prev) => prev.filter((m) => m.id !== tempAssistantId || m.content.trim()));
      }
    } finally {
      if (streamAbortRef.current === controller) {
        streamAbortRef.current = null;
      }
      setIsStreaming(false);
    }
  };

  const handleSendMessage = async (content: string) => {
    try {
      const chatId = await ensureActiveChat();
      await runStream(chatId, "send", content);
    } catch (err) {
      setError(getErrorMessage(err, "Could not send message"));
    }
  };

  const handleRegenerate = async () => {
    if (!activeChatId || isStreaming) return;
    await runStream(activeChatId, "regenerate");
  };

  const handleGenerateQuestions = async (input: {
    topic: string;
    role: string;
    count: number;
    difficulty: "junior" | "mid" | "senior";
  }) => {
    setIsBusy(true);
    setError(null);
    try {
      const chatId = await ensureActiveChat();
      const res = await generateQuestions(token, chatId, input);
      setMessages((prev) => [...prev, res.userMessage, res.assistantMessage]);
      setUsage(res.usage);
      if (res.updatedTitle) {
        setChats((prev) =>
          prev.map((c) => (c.id === chatId ? { ...c, title: res.updatedTitle! } : c))
        );
      }
    } catch (err) {
      setError(getErrorMessage(err, "Could not generate questions"));
    } finally {
      setIsBusy(false);
    }
  };

  const handleScoreAnswer = async (input: {
    topic: string;
    question: string;
    answer: string;
  }) => {
    setIsBusy(true);
    setError(null);
    try {
      const chatId = await ensureActiveChat();
      const res = await scoreAnswer(token, chatId, input);
      setMessages((prev) => [...prev, res.userMessage, res.assistantMessage]);
      setUsage(res.usage);
      void refreshAgentMemory();
    } catch (err) {
      setError(getErrorMessage(err, "Could not score answer"));
    } finally {
      setIsBusy(false);
    }
  };

  const handleStartAgentPlan = async (input: {
    weakTopics: string[];
    hoursPerWeek: number;
    weeks: number;
  }) => {
    setIsBusy(true);
    setError(null);
    try {
      const chatId = await ensureActiveChat();
      const res = await startAgentPlan(token, chatId, input);
      setMessages((prev) => [...prev, res.userMessage, res.assistantMessage]);
      if (res.updatedTitle) {
        setChats((prev) =>
          prev.map((c) => (c.id === chatId ? { ...c, title: res.updatedTitle! } : c))
        );
      }
    } catch (err) {
      setError(getErrorMessage(err, "Could not draft revision plan"));
    } finally {
      setIsBusy(false);
    }
  };

  const handlePlanDecision = async (
    messageId: string,
    threadId: string,
    decision: "approve" | "reject",
    feedback?: string
  ) => {
    if (!activeChatId) return;
    setIsBusy(true);
    setError(null);
    try {
      const res = await resumeAgentPlan(token, activeChatId, {
        threadId,
        messageId,
        decision,
        feedback,
      });
      if (res.assistantMessage) {
        setMessages((prev) =>
          prev.map((m) => (m.id === messageId ? res.assistantMessage! : m))
        );
      }
      if (res.savedPlan) {
        setStudyPlan(res.savedPlan);
      }
      void refreshAgentMemory();
    } catch (err) {
      setError(getErrorMessage(err, "Could not resume revision plan"));
    } finally {
      setIsBusy(false);
    }
  };

  const handleRunTools = async (message: string) => {
    setIsBusy(true);
    setError(null);
    try {
      const chatId = await ensureActiveChat();
      const res = await runChatWithTools(token, chatId, { message });
      setMessages((prev) => [...prev, res.userMessage, res.assistantMessage]);
      setUsage(res.usage);
      if (res.updatedTitle) {
        setChats((prev) =>
          prev.map((c) => (c.id === chatId ? { ...c, title: res.updatedTitle! } : c))
        );
      }
    } catch (err) {
      setError(getErrorMessage(err, "Could not run coaching tools"));
    } finally {
      setIsBusy(false);
    }
  };

  const lastMessageId = messages[messages.length - 1]?.id;

  return (
    <div
      className="relative flex h-screen overflow-hidden bg-slate-100 text-slate-900 dark:bg-slate-950 dark:text-slate-50"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDragging(false);
      }}
      onDrop={handleDrop}
    >
      {isDragging && (
        <div className="pointer-events-none absolute inset-0 z-50 grid place-items-center bg-blue-600/15 backdrop-blur-[2px]">
          <div className="flex flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-blue-500 bg-white px-8 py-6 text-center shadow-xl dark:bg-slate-900">
            <Upload className="h-8 w-8 text-blue-600 dark:text-blue-400" />
            <p className="text-sm font-bold">Drop your file to attach it to this chat</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              PDF, DOCX, TXT, or MD · max {fileQuota.maxFileSizeMb} MB
            </p>
          </div>
        </div>
      )}

      <ChatSidebar
        user={user}
        usage={usage}
        chats={chats}
        activeChatId={activeChatId}
        studyPlan={studyPlan}
        weakTopics={weakTopics}
        isOpenMobile={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        onNewChat={() => void handleNewChat()}
        onSelectChat={(id) => setActiveChatId(id)}
        onRenameChat={handleRenameChat}
        onDeleteChat={handleDeleteChat}
        onLogout={onLogout}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open chat sidebar"
              className="cursor-pointer rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 md:hidden dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <Menu className="h-5 w-5" />
            </button>
            <h1 className="truncate text-sm font-bold sm:text-base">
              {chats.find((c) => c.id === activeChatId)?.title ?? APP_NAME}
            </h1>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <McpPopover token={token} />
            <PromptsPopover token={token} />
            <span className="hidden rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-600 sm:inline-block dark:bg-slate-800 dark:text-slate-300">
              Free tier · sample data only
            </span>
          </div>
        </header>

        <main
          className="flex-1 overflow-y-auto px-3 py-5 sm:px-5"
          aria-live="polite"
        >
          <div className="mx-auto max-w-3xl space-y-4">
            {messages.length === 0 ? (
              <div className="mt-10 rounded-2xl border border-dashed border-slate-300 bg-white/70 p-6 text-center dark:border-slate-800 dark:bg-slate-900/60">
                <div className="mx-auto mb-3 grid h-11 w-11 place-items-center rounded-2xl bg-blue-100 text-blue-600 dark:bg-blue-950 dark:text-blue-400">
                  <Sparkles className="h-5 w-5" aria-hidden="true" />
                </div>
                <h2 className="text-lg font-bold">Ready for your next round?</h2>
                <p className="mx-auto mt-1 max-w-md text-sm text-slate-600 dark:text-slate-400">
                  Drop study notes or a job description here (PDF, DOCX, TXT, MD), ask a question, or generate and score interview answers.
                </p>
              </div>
            ) : (
              messages.map((msg) => (
                <MessageBubble
                  key={msg.id}
                  message={msg}
                  isStreaming={isStreaming && msg.id.startsWith("streaming-")}
                  canRegenerate={
                    msg.role === "assistant" && msg.kind === "text" && msg.id === lastMessageId
                  }
                  isAgentBusy={isBusy}
                  onRegenerate={() => void handleRegenerate()}
                  onScoreQuestion={(question, topic) => {
                    setScorePrefill({ question, topic });
                    setPanelMode("score");
                  }}
                  onPlanDecision={handlePlanDecision}
                />
              ))
            )}

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
              >
                {error}
              </div>
            )}

            <div ref={endOfMessagesRef} />
          </div>
        </main>

        <Composer
          isStreaming={isStreaming}
          isBusy={isBusy}
          temperature={temperature}
          onTemperatureChange={setTemperature}
          onSendMessage={handleSendMessage}
          onStopStreaming={() => streamAbortRef.current?.abort()}
          onGenerateQuestions={handleGenerateQuestions}
          onScoreAnswer={handleScoreAnswer}
          onRunTools={handleRunTools}
          onStartAgentPlan={handleStartAgentPlan}
          rememberedWeakTopics={weakTopics}
          panelMode={panelMode}
          onPanelModeChange={setPanelMode}
          scorePrefill={scorePrefill}
          files={files}
          fileQuota={fileQuota}
          uploadingFileName={uploadingFileName}
          uploadProgress={uploadProgress}
          onUploadFile={handleUploadFile}
          onDeleteFile={handleDeleteFile}
        />
      </div>
    </div>
  );
}
