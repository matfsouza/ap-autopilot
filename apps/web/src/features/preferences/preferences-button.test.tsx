import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { DEFAULT_PREFERENCES, setPreferences } from "@/lib/preferences";
import { PreferencesButton } from "./preferences-button";

describe("PreferencesButton", () => {
  afterEach(() => act(() => setPreferences(DEFAULT_PREFERENCES)));

  it("opens a dialog, changes the text size and closes on Escape", async () => {
    const user = userEvent.setup();
    render(<PreferencesButton placement="below" />);
    const trigger = screen.getByRole("button", { name: "Acessibilidade e aparência" });

    await user.click(trigger);
    const dialog = await screen.findByRole("dialog", { name: "Acessibilidade e aparência" });
    expect(trigger).toHaveAttribute("aria-expanded", "true");

    await user.click(screen.getByRole("radio", { name: "Maior" }));
    expect(document.documentElement.dataset.text).toBe("larger");

    await user.click(screen.getByRole("switch", { name: /Reduzir movimento/ }));
    expect(document.documentElement.dataset.motion).toBe("reduce");

    await user.keyboard("{Escape}");
    expect(dialog).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });
});
