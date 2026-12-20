import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Filters } from "./filters";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("Filters", () => {
  it("marks the active status and reports clicks", () => {
    const onStatus = vi.fn();
    render(<Filters status="blocked" q={undefined} onStatus={onStatus} onSearch={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Bloqueadas" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    fireEvent.click(screen.getByRole("button", { name: "Todas" }));
    expect(onStatus).toHaveBeenCalledWith(undefined);
  });

  it("debounces the search before touching the url", () => {
    const onSearch = vi.fn();
    render(<Filters status={undefined} q={undefined} onStatus={vi.fn()} onSearch={onSearch} />);
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: " metalúrgica " } });
    expect(onSearch).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(300));
    expect(onSearch).toHaveBeenCalledWith("metalúrgica");
  });

  it("jumps to the search box on /", () => {
    render(<Filters status={undefined} q={undefined} onStatus={vi.fn()} onSearch={vi.fn()} />);
    fireEvent.keyDown(window, { key: "/" });
    expect(screen.getByRole("searchbox")).toHaveFocus();
  });
});
