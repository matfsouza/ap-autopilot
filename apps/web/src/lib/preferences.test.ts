import { afterEach, describe, expect, it } from "vitest";
import {
  DEFAULT_PREFERENCES,
  getPreferences,
  parsePreferences,
  setPreferences,
  STORAGE_KEY,
} from "./preferences";

describe("parsePreferences", () => {
  it("falls back to the defaults when nothing is stored", () => {
    expect(parsePreferences(null, null)).toEqual(DEFAULT_PREFERENCES);
  });

  it("ignores corrupt JSON and unknown values", () => {
    expect(parsePreferences("{not json", null)).toEqual(DEFAULT_PREFERENCES);
    expect(
      parsePreferences(JSON.stringify({ theme: "sepia", textSize: 99, reduceMotion: "yes" }), null),
    ).toEqual(DEFAULT_PREFERENCES);
    expect(parsePreferences("[1,2]", null)).toEqual(DEFAULT_PREFERENCES);
  });

  it("keeps a theme saved by the old toggle", () => {
    expect(parsePreferences(null, "dark").theme).toBe("dark");
  });

  it("reads every recognised setting", () => {
    const stored = {
      theme: "light",
      textSize: "larger",
      reduceMotion: true,
      moreContrast: true,
      underlineLinks: true,
    };
    expect(parsePreferences(JSON.stringify(stored), "dark")).toEqual(stored);
  });
});

describe("setPreferences", () => {
  afterEach(() => setPreferences(DEFAULT_PREFERENCES));

  it("applies the settings to <html> and saves them", () => {
    setPreferences({ theme: "dark", textSize: "large", reduceMotion: true, moreContrast: true });
    const root = document.documentElement;
    expect(root.dataset.theme).toBe("dark");
    expect(root.dataset.text).toBe("large");
    expect(root.dataset.motion).toBe("reduce");
    expect(root.dataset.contrast).toBe("more");
    expect(root.hasAttribute("data-underline")).toBe(false);
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}")).toMatchObject({
      theme: "dark",
      textSize: "large",
    });
    expect(getPreferences().reduceMotion).toBe(true);
  });

  it("removes the attributes when a setting goes back to default", () => {
    setPreferences({ textSize: "larger", underlineLinks: true });
    setPreferences({ textSize: "normal", underlineLinks: false });
    const root = document.documentElement;
    expect(root.hasAttribute("data-text")).toBe(false);
    expect(root.hasAttribute("data-underline")).toBe(false);
  });
});
