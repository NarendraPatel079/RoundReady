import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { StudyPlanApprovalCard } from "@/features/chat/StudyPlanApprovalCard";
import type { AgentPlanData } from "@/types/chat";

const basePlan: AgentPlanData = {
  status: "awaiting_approval",
  threadId: "thread-1",
  weakTopics: ["React Hooks", "Redis"],
  hoursPerWeek: 6,
  weeks: 2,
  draftPlan: {
    total_hours: 12,
    hours_per_topic: 6,
    weekly_plan: [
      {
        week: 1,
        total_hours: 6,
        allocations: [
          { topic: "React Hooks", hours: 3, focus: "Core concepts & examples" },
          { topic: "Redis", hours: 3, focus: "Core concepts & examples" },
        ],
      },
    ],
  },
  attempts: 1,
  stepsUsed: 2,
  nodeTrace: ["validate_and_analyze", "draft_plan", "human_approval (paused)"],
  summary: "Draft revision plan is ready — please approve or reject before saving.",
};

describe("StudyPlanApprovalCard", () => {
  it("renders weekly table, node trace, and triggers approve/reject decisions", () => {
    const onDecision = vi.fn(async () => {});
    render(<StudyPlanApprovalCard data={basePlan} onDecision={onDecision} />);

    expect(screen.getByText("Awaiting your approval")).toBeInTheDocument();
    expect(screen.getByText("human_approval (paused)")).toBeInTheDocument();
    expect(screen.getByText("React Hooks")).toBeInTheDocument();
    expect(screen.getByText("12 hrs")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/optional feedback/i), {
      target: { value: "Looks great" },
    });
    fireEvent.click(screen.getByRole("button", { name: /approve & save plan/i }));
    expect(onDecision).toHaveBeenCalledWith("approve", "Looks great");
  });

  it("hides action buttons once approved or rejected", () => {
    render(
      <StudyPlanApprovalCard
        data={{ ...basePlan, status: "approved", feedback: "Approved!" }}
        onDecision={vi.fn(async () => {})}
      />
    );

    expect(screen.getByText("Approved & Saved")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /approve & save plan/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /reject/i })).not.toBeInTheDocument();
  });
});
