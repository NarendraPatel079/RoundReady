import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CitationsList } from "@/features/chat/CitationsList";

describe("CitationsList", () => {
  it("renders source chips and toggles snippet on click", () => {
    render(
      <CitationsList
        grounded={true}
        citations={[
          {
            fileId: "f1",
            fileName: "notes.pdf",
            section: "Page 2",
            snippet: "Redis stores hot keys in RAM for sub-millisecond reads.",
            score: 0.87,
          },
        ]}
      />
    );

    const chip = screen.getByRole("button", { name: "notes.pdf · Page 2 · 87%" });
    expect(chip).toBeInTheDocument();
    expect(screen.queryByText(/sub-millisecond/)).not.toBeInTheDocument();

    fireEvent.click(chip);
    expect(screen.getByText(/sub-millisecond/)).toBeInTheDocument();
  });

  it("shows not-found banner when grounded is false", () => {
    render(<CitationsList grounded={false} citations={[]} />);
    expect(
      screen.getByText(/Not found in your attached files/i)
    ).toBeInTheDocument();
  });
});
