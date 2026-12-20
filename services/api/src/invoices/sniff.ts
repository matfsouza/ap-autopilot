export type DocumentKind = "xml" | "pdf" | "png" | "jpeg";

export const MIME: Record<DocumentKind, string> = {
  xml: "application/xml",
  pdf: "application/pdf",
  png: "image/png",
  jpeg: "image/jpeg",
};

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/**
 * Decides the type from the bytes, never from the file name or the
 * Content-Type the client sent.
 */
export function sniffDocument(data: Buffer): DocumentKind | null {
  if (data.subarray(0, 5).toString("latin1") === "%PDF-") return "pdf";
  if (data.subarray(0, 8).equals(PNG)) return "png";
  if (data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) return "jpeg";
  const head = data
    .subarray(0, 512)
    .toString("utf8")
    .replace(/^\uFEFF/, "")
    .trimStart();
  if (head.startsWith("<?xml") || head.startsWith("<nfeProc") || head.startsWith("<NFe"))
    return "xml";
  return null;
}
