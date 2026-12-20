import { describe, expect, it } from "vitest";
import { sniffDocument } from "./sniff.js";

describe("sniffDocument", () => {
  it.each([
    ["pdf", Buffer.from("%PDF-1.7\n...")],
    ["png", Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0])],
    ["jpeg", Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10])],
    ["xml", Buffer.from('<?xml version="1.0"?><nfeProc/>')],
    ["xml", Buffer.from("\uFEFF  \n<nfeProc versao='4.00'/>")],
  ])("recognises %s from its bytes", (kind, data) => {
    expect(sniffDocument(data)).toBe(kind);
  });

  it.each([
    ["an executable", Buffer.from("MZ\x90\x00")],
    ["html pretending to be a pdf", Buffer.from("<html><body>%PDF-</body></html>")],
    ["an empty file", Buffer.alloc(0)],
    ["a zip", Buffer.from("PK\x03\x04")],
  ])("rejects %s", (_name, data) => {
    expect(sniffDocument(data)).toBeNull();
  });
});
