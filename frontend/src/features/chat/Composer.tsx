import { useRef, useState, type FormEvent } from "react";
import {
  Award,
  CalendarClock,
  HelpCircle,
  Paperclip,
  Send,
  SlidersHorizontal,
  Square,
  Wrench,
  X,
} from "lucide-react";
import { FileAttachmentsBar } from "@/features/chat/FileAttachmentsBar";
import type { FileQuota, FileRecord, WeakTopicRecord } from "@/types/chat";

export type CoachingPanelMode =
  | null
  | "questions"
  | "score"
  | "tools"
  | "plan";

interface ComposerProps {
  isStreaming: boolean;
  isBusy: boolean;
  temperature: number;
  onTemperatureChange: (value: number) => void;
  onSendMessage: (content: string) => Promise<void>;
  onStopStreaming: () => void;
  onGenerateQuestions: (input: {
    topic: string;
    role: string;
    count: number;
    difficulty: "junior" | "mid" | "senior";
  }) => Promise<void>;
  onScoreAnswer: (input: {
    topic: string;
    question: string;
    answer: string;
  }) => Promise<void>;
  onRunTools: (message: string) => Promise<void>;
  onStartAgentPlan: (input: {
    weakTopics: string[];
    hoursPerWeek: number;
    weeks: number;
  }) => Promise<void>;
  rememberedWeakTopics: WeakTopicRecord[];
  panelMode: CoachingPanelMode;
  onPanelModeChange: (mode: CoachingPanelMode) => void;
  scorePrefill: { question: string; topic: string };
  files: FileRecord[];
  fileQuota: FileQuota;
  uploadingFileName: string | null;
  uploadProgress: number;
  onUploadFile: (file: File) => Promise<void>;
  onDeleteFile: (fileId: string) => Promise<void>;
}

export function Composer({
  isStreaming,
  isBusy,
  temperature,
  onTemperatureChange,
  onSendMessage,
  onStopStreaming,
  onGenerateQuestions,
  onScoreAnswer,
  onRunTools,
  onStartAgentPlan,
  rememberedWeakTopics,
  panelMode,
  onPanelModeChange,
  scorePrefill,
  files,
  fileQuota,
  uploadingFileName,
  uploadProgress,
  onUploadFile,
  onDeleteFile,
}: ComposerProps) {
  const [text, setText] = useState("");
  const [showSettings, setShowSettings] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [qTopic, setQTopic] = useState("React Hooks");
  const [qRole, setQRole] = useState("Senior Frontend Engineer");
  const [qCount, setQCount] = useState(3);
  const [qDifficulty, setQDifficulty] = useState<"junior" | "mid" | "senior">("mid");

  const [sTopic, setSTopic] = useState(scorePrefill.topic || "React");
  const [sQuestion, setSQuestion] = useState(scorePrefill.question);
  const [sAnswer, setSAnswer] = useState("");
  const [toolPrompt, setToolPrompt] = useState(
    "Plan my revision for React Hooks and Redis with 6 hours per week for 2 weeks."
  );
  const [planTopicsInput, setPlanTopicsInput] = useState("");
  const [planHours, setPlanHours] = useState(6);
  const [planWeeks, setPlanWeeks] = useState(2);

  const openPlanPanel = () => {
    if (!planTopicsInput.trim() && rememberedWeakTopics.length > 0) {
      setPlanTopicsInput(rememberedWeakTopics.map((w) => w.topic).join(", "));
    }
    onPanelModeChange(panelMode === "plan" ? null : "plan");
  };

  const openScorePanel = () => {
    if (scorePrefill.question) {
      setSQuestion(scorePrefill.question);
      setSTopic(scorePrefill.topic || "General");
    }
    onPanelModeChange(panelMode === "score" ? null : "score");
  };

  const handleSubmitMessage = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || isStreaming || isBusy) return;
    setText("");
    await onSendMessage(trimmed);
  };

  const handleSubmitQuestions = async (e: FormEvent) => {
    e.preventDefault();
    if (!qTopic.trim() || isBusy || isStreaming) return;
    await onGenerateQuestions({
      topic: qTopic.trim(),
      role: qRole.trim() || "Full-Stack Software Engineer",
      count: qCount,
      difficulty: qDifficulty,
    });
    onPanelModeChange(null);
  };

  const handleSubmitScore = async (e: FormEvent) => {
    e.preventDefault();
    if (!sQuestion.trim() || !sAnswer.trim() || isBusy || isStreaming) return;
    await onScoreAnswer({
      topic: sTopic.trim() || "General",
      question: sQuestion.trim(),
      answer: sAnswer.trim(),
    });
    setSAnswer("");
    onPanelModeChange(null);
  };

  const handleSubmitTools = async (e: FormEvent) => {
    e.preventDefault();
    if (!toolPrompt.trim() || isBusy || isStreaming) return;
    await onRunTools(toolPrompt.trim());
    onPanelModeChange(null);
  };

  const handleSubmitPlan = async (e: FormEvent) => {
    e.preventDefault();
    const topics = planTopicsInput
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);
    if (topics.length === 0 || isBusy || isStreaming) return;
    await onStartAgentPlan({
      weakTopics: topics,
      hoursPerWeek: planHours,
      weeks: planWeeks,
    });
    onPanelModeChange(null);
  };

  const displayedQuestion = sQuestion || scorePrefill.question;
  const displayedTopic = sTopic || scorePrefill.topic;

  return (
    <div className="border-t border-slate-200 bg-white px-3 py-3 sm:px-5 dark:border-slate-800 dark:bg-slate-900">
      <div className="mx-auto max-w-3xl space-y-2.5">
        <FileAttachmentsBar
          files={files}
          quota={fileQuota}
          uploadingFileName={uploadingFileName}
          uploadProgress={uploadProgress}
          onDeleteFile={onDeleteFile}
        />
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.docx,.txt,.md"
            className="hidden"
            onChange={(e) => {
              const selected = e.target.files?.[0];
              if (selected) void onUploadFile(selected);
              e.target.value = "";
            }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={Boolean(uploadingFileName)}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-slate-200 px-3 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-100 disabled:opacity-60 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <Paperclip className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
            Attach file
          </button>
          <button
            type="button"
            onClick={() => onPanelModeChange(panelMode === "questions" ? null : "questions")}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-slate-200 px-3 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <HelpCircle className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
            Generate questions
          </button>
          <button
            type="button"
            onClick={openScorePanel}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-slate-200 px-3 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <Award className="h-3.5 w-3.5 text-green-600 dark:text-green-400" />
            Score an answer
          </button>
          <button
            type="button"
            onClick={() => onPanelModeChange(panelMode === "tools" ? null : "tools")}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-slate-200 px-3 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <Wrench className="h-3.5 w-3.5 text-purple-600 dark:text-purple-400" />
            Use tools
          </button>
          <button
            type="button"
            onClick={openPlanPanel}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-slate-200 px-3 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <CalendarClock className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
            Plan revision
          </button>
          <button
            type="button"
            onClick={() => setShowSettings((prev) => !prev)}
            className="ml-auto inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-slate-200 px-3 py-1 text-xs font-medium text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Temp {temperature.toFixed(1)}
          </button>
        </div>

        {showSettings && (
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-950">
            <label htmlFor="temp-slider" className="font-semibold text-slate-700 dark:text-slate-300">
              Temperature: {temperature.toFixed(1)}
            </label>
            <input
              id="temp-slider"
              type="range"
              min="0"
              max="1.5"
              step="0.1"
              value={temperature}
              onChange={(e) => onTemperatureChange(Number(e.target.value))}
              className="flex-1 accent-blue-600"
            />
            <span className="text-slate-500 dark:text-slate-400">
              Low = focused · High = creative
            </span>
          </div>
        )}

        {panelMode === "questions" && (
          <form
            onSubmit={(e) => void handleSubmitQuestions(e)}
            className="space-y-2.5 rounded-xl border border-blue-200 bg-blue-50/50 p-3 dark:border-blue-900/60 dark:bg-blue-950/20"
          >
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-blue-800 dark:text-blue-300">
                Generate Structured Interview Questions
              </p>
              <button
                type="button"
                onClick={() => onPanelModeChange(null)}
                aria-label="Close questions form"
                className="cursor-pointer rounded p-0.5 text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <input
                value={qTopic}
                onChange={(e) => setQTopic(e.target.value)}
                placeholder="Topic (e.g. React Hooks, REST APIs)"
                required
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <input
                value={qRole}
                onChange={(e) => setQRole(e.target.value)}
                placeholder="Target role"
                required
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={qDifficulty}
                onChange={(e) => setQDifficulty(e.target.value as "junior" | "mid" | "senior")}
                aria-label="Difficulty"
                className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="junior">Junior</option>
                <option value="mid">Mid-level</option>
                <option value="senior">Senior</option>
              </select>
              <select
                value={qCount}
                onChange={(e) => setQCount(Number(e.target.value))}
                aria-label="Question count"
                className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value={2}>2 questions</option>
                <option value={3}>3 questions</option>
                <option value={5}>5 questions</option>
              </select>
              <button
                type="submit"
                disabled={isBusy || isStreaming}
                className="ml-auto cursor-pointer rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
              >
                {isBusy ? "Generating…" : "Generate"}
              </button>
            </div>
          </form>
        )}

        {panelMode === "score" && (
          <form
            onSubmit={(e) => void handleSubmitScore(e)}
            className="space-y-2.5 rounded-xl border border-green-200 bg-green-50/50 p-3 dark:border-green-900/60 dark:bg-green-950/20"
          >
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-green-800 dark:text-green-300">
                Score Your Answer (Structured JSON Evaluation)
              </p>
              <button
                type="button"
                onClick={() => onPanelModeChange(null)}
                aria-label="Close scoring form"
                className="cursor-pointer rounded p-0.5 text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <input
              value={displayedTopic}
              onChange={(e) => setSTopic(e.target.value)}
              placeholder="Topic (e.g. Node.js Event Loop)"
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <input
              value={displayedQuestion}
              onChange={(e) => setSQuestion(e.target.value)}
              placeholder="Interview question"
              required
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <textarea
              value={sAnswer}
              onChange={(e) => setSAnswer(e.target.value)}
              placeholder="Write your answer here…"
              rows={3}
              required
              className="w-full resize-none rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={isBusy || isStreaming}
                className="cursor-pointer rounded-lg bg-green-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-green-700 disabled:opacity-60"
              >
                {isBusy ? "Scoring…" : "Score answer"}
              </button>
            </div>
          </form>
        )}

        {panelMode === "tools" && (
          <form
            onSubmit={(e) => void handleSubmitTools(e)}
            className="space-y-2.5 rounded-xl border border-purple-200 bg-purple-50/50 p-3 dark:border-purple-900/60 dark:bg-purple-950/20"
          >
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-purple-800 dark:text-purple-300">
                LangChain Custom Tools (Validated Calling)
              </p>
              <button
                type="button"
                onClick={() => onPanelModeChange(null)}
                aria-label="Close tools form"
                className="cursor-pointer rounded p-0.5 text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {[
                {
                  label: "Study schedule",
                  prompt: "Plan my revision for React Hooks and Redis with 6 hours per week for 2 weeks.",
                },
                {
                  label: "Readiness score",
                  prompt: "My mock interview scores are 6, 7, 5, 8 and my target score is 8. Am I ready?",
                },
                {
                  label: "Prep checklist",
                  prompt: "Generate a senior interview checklist for a Full-Stack Engineer on RAG Architecture.",
                },
              ].map((sample) => (
                <button
                  key={sample.label}
                  type="button"
                  onClick={() => setToolPrompt(sample.prompt)}
                  className="cursor-pointer rounded-full border border-purple-200 bg-white px-2.5 py-0.5 text-[11px] font-medium text-purple-700 hover:bg-purple-100 dark:border-purple-800 dark:bg-slate-900 dark:text-purple-300"
                >
                  {sample.label}
                </button>
              ))}
            </div>
            <textarea
              value={toolPrompt}
              onChange={(e) => setToolPrompt(e.target.value)}
              rows={2}
              required
              className="w-full resize-none rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={isBusy || isStreaming}
                className="cursor-pointer rounded-lg bg-purple-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-purple-700 disabled:opacity-60"
              >
                {isBusy ? "Running tools…" : "Run with tools"}
              </button>
            </div>
          </form>
        )}

        {panelMode === "plan" && (
          <form
            onSubmit={(e) => void handleSubmitPlan(e)}
            className="space-y-2.5 rounded-xl border border-amber-200 bg-amber-50/50 p-3 dark:border-amber-900/60 dark:bg-amber-950/20"
          >
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-amber-800 dark:text-amber-300">
                LangGraph Revision Planner (Pauses for Approval)
              </p>
              <button
                type="button"
                onClick={() => onPanelModeChange(null)}
                aria-label="Close revision planner form"
                className="cursor-pointer rounded p-0.5 text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div>
              <label
                htmlFor="plan-topics-input"
                className="mb-1 block text-[11px] font-medium text-slate-700 dark:text-slate-300"
              >
                Weak topics (comma-separated — remembered weak topics are auto-merged)
              </label>
              <input
                id="plan-topics-input"
                value={planTopicsInput}
                onChange={(e) => setPlanTopicsInput(e.target.value)}
                placeholder="e.g. React Hooks, Redis, System Design"
                required
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <label className="flex items-center gap-1.5">
                <span className="text-slate-700 dark:text-slate-300">Hrs/week</span>
                <input
                  type="number"
                  min={0.5}
                  max={40}
                  step={0.5}
                  value={planHours}
                  onChange={(e) => setPlanHours(Number(e.target.value))}
                  className="w-20 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </label>
              <label className="flex items-center gap-1.5">
                <span className="text-slate-700 dark:text-slate-300">Weeks</span>
                <input
                  type="number"
                  min={1}
                  max={12}
                  step={1}
                  value={planWeeks}
                  onChange={(e) => setPlanWeeks(Number(e.target.value))}
                  className="w-16 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </label>
              <button
                type="submit"
                disabled={isBusy || isStreaming}
                className="ml-auto cursor-pointer rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-60"
              >
                {isBusy ? "Drafting…" : "Draft plan"}
              </button>
            </div>
          </form>
        )}

        <form onSubmit={(e) => void handleSubmitMessage(e)} className="flex items-end gap-2">
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void handleSubmitMessage(e);
              }
            }}
            rows={1}
            placeholder="Ask your interview coach anything… (Enter to send, Shift+Enter for newline)"
            aria-label="Message input"
            className="max-h-36 flex-1 resize-none rounded-2xl border border-slate-300 bg-slate-50 px-4 py-2.5 text-sm outline-none transition focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-950 dark:focus:bg-slate-950"
          />
          {isStreaming ? (
            <button
              type="button"
              onClick={onStopStreaming}
              aria-label="Stop generating"
              className="inline-flex h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-2xl bg-red-600 px-4 text-sm font-semibold text-white transition hover:bg-red-700"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
              Stop
            </button>
          ) : (
            <button
              type="submit"
              disabled={!text.trim() || isBusy}
              aria-label="Send message"
              className="inline-flex h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-2xl bg-blue-600 px-4 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-blue-500 dark:hover:bg-blue-400"
            >
              <Send className="h-4 w-4" />
              <span className="hidden sm:inline">Send</span>
            </button>
          )}
        </form>
      </div>
    </div>
  );
}
