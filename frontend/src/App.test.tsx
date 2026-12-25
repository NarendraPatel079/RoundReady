import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "@/App";

afterEach(() => {
  sessionStorage.clear();
  vi.restoreAllMocks();
});

describe("App auth gate", () => {
  it("renders RoundReady login screen when unauthenticated and switches to signup", () => {
    render(<App />);

    expect(screen.getByRole("heading", { name: "RoundReady" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sign in" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: "Create account" }));
    expect(screen.getByLabelText("Name")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Create account" })).toBeInTheDocument();
  });
});
