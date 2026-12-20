import { XMLParser, XMLValidator } from "fast-xml-parser";

export const MAX_XML_BYTES = 2_000_000;

export class UnsafeXmlError extends Error {
  override name = "UnsafeXmlError";
}

export class MalformedXmlError extends Error {
  override name = "MalformedXmlError";
}

// Entity expansion and external entities (XXE, billion laughs) all need a DOCTYPE.
// No NF-e or OFX 2 file needs one, so the whole construct is refused up front.
const FORBIDDEN = /<!DOCTYPE|<!ENTITY/i;

export function assertSafeXml(xml: string): void {
  if (xml.length > MAX_XML_BYTES) {
    throw new UnsafeXmlError(`XML is larger than ${MAX_XML_BYTES} characters`);
  }
  if (FORBIDDEN.test(xml)) {
    throw new UnsafeXmlError("XML with DOCTYPE or ENTITY declarations is not accepted");
  }
}

export type XmlNode = Record<string, unknown>;

export function parseXml(xml: string, arrayPaths: ReadonlySet<string> = new Set()): XmlNode {
  assertSafeXml(xml);
  const validation = XMLValidator.validate(xml);
  if (validation !== true) {
    throw new MalformedXmlError(
      `Malformed XML at line ${validation.err.line}: ${validation.err.msg}`,
    );
  }
  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: "@",
    removeNSPrefix: true,
    parseTagValue: false,
    parseAttributeValue: false,
    trimValues: true,
    processEntities: false,
    ignoreDeclaration: true,
    ignorePiTags: true,
    isArray: (_name, jpath) => arrayPaths.has(String(jpath)),
  });
  const parsed: unknown = parser.parse(xml);
  if (typeof parsed !== "object" || parsed === null) {
    throw new MalformedXmlError("XML has no root element");
  }
  return parsed as XmlNode;
}
