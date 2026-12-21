import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

/** A DANFE fits in one or two pages; reading more only costs time. */
const MAX_PAGES = 3;

/**
 * The text layer of a PDF, read with pdf.js in the browser. Loaded only when someone
 * sends a PDF. Returns "" for a scanned page: that needs the AI model, not a parser.
 */
export async function pdfText(data: ArrayBuffer): Promise<string> {
  const { GlobalWorkerOptions, getDocument } = await import("pdfjs-dist");
  GlobalWorkerOptions.workerSrc = workerUrl;
  const task = getDocument({ data, disableFontFace: true });
  try {
    const pdf = await task.promise;
    const pages: string[] = [];
    for (let number = 1; number <= Math.min(pdf.numPages, MAX_PAGES); number++) {
      const page = await pdf.getPage(number);
      const content = await page.getTextContent();
      pages.push(content.items.map((item) => ("str" in item ? item.str : "")).join(" "));
    }
    return pages.join("\n");
  } catch {
    return "";
  } finally {
    void task.destroy();
  }
}
