import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ToolCallsCard } from "@/features/chat/ToolCallsCard";

describe("ToolCallsCard", () => {
  it("shows tool badges, toggles validated args/result, and renders reply", () => {
    render(
      <ToolCallsCard
        replyMarkdown="Your total study time is **12 hours**."
        data={{
          stepsUsed: 2,
          toolCalls: [
            {
              ok: true,
              name: "calculate_study_schedule",
              args: { weak_topics: ["Redis"], hours_per_week: 6, weeks: 2 },
              result: { total_hours: 12 },
            },
          ],
        }}
      />
    );

    expect(screen.getByText("12 hours")).toBeInTheDocument();
    const chip = screen.getByRole("button", { name: "calculate_study_schedule" });
    expect(screen.queryByText(/Validated Args/)).not.toBeInTheDocument();

    fireEvent.click(chip);
    expect(screen.getByText(/Validated Args/)).toBeInTheDocument();
    expect(screen.getByText(/"total_hours": 12/)).toBeInTheDocument();
  });

  it("renders validation error when tool call failed", () => {
    render(
      <ToolCallsCard
        replyMarkdown="Please provide a positive hour count."
        data={{
          stepsUsed: 2,
          toolCalls: [
            {
              ok: false,
              name: "calculate_study_schedule",
              args: { hours_per_week: -5 },
              error: "Validation failed — hours_per_week: Input should be greater than or equal to 0.5",
            },
          ],
        }}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "calculate_study_schedule" }));
    expect(screen.getByText(/Validation failed/)).toBeInTheDocument();
  });
});
