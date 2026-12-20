const utf8 = new TextDecoder("utf-8", { fatal: true });
const cp1252 = new TextDecoder("windows-1252");

/** Brazilian banks still ship OFX 1.x in CP-1252; newer exports are UTF-8. */
export function decodeStatement(data: Buffer): string | null {
  let text: string;
  try {
    text = utf8.decode(data);
  } catch {
    text = cp1252.decode(data);
  }
  return /<OFX>/i.test(text) ? text : null;
}
