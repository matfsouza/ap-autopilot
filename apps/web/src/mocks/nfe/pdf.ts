/** Reads a DANFE PDF in the browser. Its own chunk: pdf.js only loads when a PDF arrives. */
import { readDanfeText } from "./danfe-text";
import { pdfText } from "./read-pdf";

export async function readDanfePdf(data: ArrayBuffer) {
  return readDanfeText(await pdfText(data));
}
