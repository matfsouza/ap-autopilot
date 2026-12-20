import { describe, expect, it } from "vitest";
import { MAX_XML_BYTES, MalformedXmlError, UnsafeXmlError, parseXml } from "./safe-xml.js";

describe("parseXml", () => {
  it("keeps every value as text so leading zeros survive", () => {
    expect(parseXml("<a><serie>001</serie><v>10.50</v></a>")).toEqual({
      a: { serie: "001", v: "10.50" },
    });
  });

  it("drops namespace prefixes and keeps attributes with an @ prefix", () => {
    expect(parseXml('<ns:a xmlns:ns="urn:x" Id="7"><ns:b>1</ns:b></ns:a>')).toEqual({
      a: { "@Id": "7", b: "1" },
    });
  });

  it("forces the configured paths to arrays", () => {
    const parsed = parseXml("<a><b>1</b></a>", new Set(["a.b"]));
    expect(parsed).toEqual({ a: { b: ["1"] } });
  });

  it("refuses an external entity (XXE)", () => {
    const xxe = `<?xml version="1.0"?>
<!DOCTYPE foo [<!ENTITY xxe SYSTEM "file:///etc/passwd">]>
<a>&xxe;</a>`;
    expect(() => parseXml(xxe)).toThrow(UnsafeXmlError);
  });

  it("refuses the billion laughs payload", () => {
    const bomb = `<!DOCTYPE lolz [<!ENTITY lol "lol"><!ENTITY lol2 "&lol;&lol;&lol;">]><a>&lol2;</a>`;
    expect(() => parseXml(bomb)).toThrow(UnsafeXmlError);
  });

  it("refuses a lowercase doctype too", () => {
    expect(() => parseXml("<!doctype a><a/>")).toThrow(UnsafeXmlError);
  });

  it("does not expand predefined entities into markup", () => {
    expect(parseXml("<a>&lt;b&gt;</a>")).toEqual({ a: "&lt;b&gt;" });
  });

  it("refuses documents above the size limit", () => {
    expect(() => parseXml(`<a>${"x".repeat(MAX_XML_BYTES)}</a>`)).toThrow(UnsafeXmlError);
  });

  it.each(["<a><b></a>", "<a>", "not xml at all", "<a></a><b></b>"])(
    "reports malformed XML %j",
    (xml) => {
      expect(() => parseXml(xml)).toThrow(MalformedXmlError);
    },
  );

  it("reports an empty document", () => {
    expect(() => parseXml("")).toThrow(MalformedXmlError);
  });
});
