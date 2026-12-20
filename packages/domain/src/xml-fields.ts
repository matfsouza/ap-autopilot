import type { XmlNode } from "./safe-xml.js";

export function isNode(value: unknown): value is XmlNode {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function child(node: XmlNode, name: string): XmlNode | undefined {
  const value = node[name];
  return isNode(value) ? value : undefined;
}

export function children(node: XmlNode, name: string): XmlNode[] {
  const value = node[name];
  if (value === undefined) return [];
  const list = Array.isArray(value) ? value : [value];
  return list.filter(isNode);
}

const NAMED: Readonly<Record<string, string>> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
};

// The parser runs with entity processing off, so the five predefined entities and
// character references are decoded here, in a single pass that cannot recurse.
export function decodeXmlText(value: string): string {
  return value.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,4});/gi, (match, ref: string) => {
    if (ref.startsWith("#")) {
      const code =
        ref[1] === "x" || ref[1] === "X" ? parseInt(ref.slice(2), 16) : Number(ref.slice(1));
      return code <= 0x10ffff ? String.fromCodePoint(code) : match;
    }
    return NAMED[ref] ?? match;
  });
}

export function textOf(value: unknown): string | undefined {
  if (typeof value === "string") return decodeXmlText(value);
  if (isNode(value) && typeof value["#text"] === "string") return decodeXmlText(value["#text"]);
  return undefined;
}

export function optionalText(node: XmlNode | undefined, name: string): string | undefined {
  if (!node) return undefined;
  const value = textOf(node[name]);
  return value === undefined || value === "" ? undefined : value;
}
