import { describe, expect, it } from "vitest";
import { children, decodeXmlText, optionalText, textOf } from "./xml-fields.js";

describe("decodeXmlText", () => {
  it("decodes the predefined entities and character references", () => {
    expect(decodeXmlText("Papel &amp; Cia &lt;b&gt; &quot;x&quot; &apos;y&apos;")).toBe(
      `Papel & Cia <b> "x" 'y'`,
    );
    expect(decodeXmlText("S&#227;o Jos&#xE9;")).toBe("São José");
  });

  it("decodes only once, so double-escaped text stays escaped", () => {
    expect(decodeXmlText("&amp;lt;script&amp;gt;")).toBe("&lt;script&gt;");
  });

  it("leaves unknown entities and out-of-range references alone", () => {
    expect(decodeXmlText("&nbsp; &#x110000; &foo")).toBe("&nbsp; &#x110000; &foo");
  });
});

describe("field helpers", () => {
  it("reads text from plain values and from nodes with attributes", () => {
    expect(textOf("a")).toBe("a");
    expect(textOf({ "#text": "b", "@x": "1" })).toBe("b");
    expect(textOf(3)).toBeUndefined();
  });

  it("treats empty text as missing", () => {
    expect(optionalText({ a: "" }, "a")).toBeUndefined();
    expect(optionalText(undefined, "a")).toBeUndefined();
  });

  it("returns only element children as a list", () => {
    expect(children({ a: [{ x: "1" }, "text"] }, "a")).toEqual([{ x: "1" }]);
    expect(children({ a: { x: "1" } }, "a")).toEqual([{ x: "1" }]);
    expect(children({}, "a")).toEqual([]);
  });
});
