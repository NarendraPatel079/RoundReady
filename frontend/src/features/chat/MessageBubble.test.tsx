import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { MessageBubble } from "@/features/chat/MessageBubble";
import type { MessageRecord } from "@/types/chat";

describe("MessageBubble", () => {
  it("renders markdown reply with copy button and token/temperature metadata", () => {
    const message: MessageRecord = {
      id: "m1",
      chatId: "c1",
      userId: "u1",
      role: "assistant",
      kind: "text",
      content: "Use **AbortController** for cleanup.",
      meta: {
        model: "gemini-3.5-flash-lite",
        temperature: 0.7,
        inputTokens: 20,
        outputTokens: 10,
        promptKey: "roundready-coach",
        promptVersion: "v2",
        promptSource: "local",
      },
      createdAt: new Date().toISOString(),
    };

    render(<MessageBubble message={message} />);

    expect(screen.getByText("AbortController")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Copy" })).toBeInTheDocument();
    expect(screen.getByText("30 tok · temp 0.7 · coach@v2 (local)")).toBeInTheDocument();
  });

  it("renders structured QuestionSetCard and triggers score prefill", () => {
    const onScore = vi.fn();
    const message: MessageRecord = {
      id: "m2",
      chatId: "c1",
      userId: "u1",
      role: "assistant",
      kind: "questions",
      content: "fallback",
      structuredData: {
        topic: "React",
        role: "Frontend Engineer",
        questions: [
          {
            id: 1,
            question: "What causes unnecessary re-renders?",
            focus_area: "Rendering",
            difficulty: "mid",
            hint: "Think about reference equality.",
          },
        ],
      },
      createdAt: new Date().toISOString(),
    };

    render(<MessageBubble message={message} onScoreQuestion={onScore} />);

    expect(screen.getByText("What causes unnecessary re-renders?")).toBeInTheDocument();
    screen.getByRole("button", { name: /Answer & score/i }).click();
    expect(onScore).toHaveBeenCalledWith("What causes unnecessary re-renders?", "React");
  });

  it("renders structured EvaluationCard with score, strengths, and gaps", () => {
    const message: MessageRecord = {
      id: "m3",
      chatId: "c1",
      userId: "u1",
      role: "assistant",
      kind: "evaluation",
      content: "fallback",
      structuredData: {
        score: 8,
        verdict: "Clear and accurate.",
        strengths: ["Explained cleanup"],
        gaps: ["Missed AbortError handling"],
        model_answer: "Pass signal and ignore AbortError.",
        follow_up_question: "How do you stream SSE?",
      },
      createdAt: new Date().toISOString(),
    };

    render(<MessageBubble message={message} />);

    expect(screen.getByText("8 / 10")).toBeInTheDocument();
    expect(screen.getByText("Explained cleanup")).toBeInTheDocument();
    expect(screen.getByText("Missed AbortError handling")).toBeInTheDocument();
  });
});
