import { createServer } from "node:http";
import pino from "pino";

const log = pino({ base: null });
const server = createServer((req, res) => {
  log.info("handled");
  res.end("ok");
});
server.listen(0, "127.0.0.1", async () => {
  const { port } = server.address();
  await fetch(`http://127.0.0.1:${port}/healthz`);
  await fetch(`http://127.0.0.1:${port}/api/v1/things`);
  server.close();
});
