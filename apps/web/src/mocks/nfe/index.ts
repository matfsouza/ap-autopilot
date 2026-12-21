/** Everything the demo needs to read an uploaded NF-e. Loaded on the first upload only. */
export { invoiceFromRead, type IntakeContext } from "./intake";
export { NfeReadError, readNfe, toReadInvoice } from "./read-nfe";
export { buildSampleNfe, type SampleKind } from "./sample-nfe";
