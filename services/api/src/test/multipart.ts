import { randomUUID } from "node:crypto";

export function multipartFile(
  fileName: string,
  data: Buffer | string,
  contentType = "application/octet-stream",
  field = "file",
) {
  const boundary = `----ap${randomUUID().replaceAll("-", "")}`;
  const head = Buffer.from(
    `--${boundary}\r\nContent-Disposition: form-data; name="${field}"; filename="${fileName}"\r\n` +
      `Content-Type: ${contentType}\r\n\r\n`,
  );
  const tail = Buffer.from(`\r\n--${boundary}--\r\n`);
  return {
    payload: Buffer.concat([head, Buffer.isBuffer(data) ? data : Buffer.from(data), tail]),
    headers: { "content-type": `multipart/form-data; boundary=${boundary}` },
  };
}
