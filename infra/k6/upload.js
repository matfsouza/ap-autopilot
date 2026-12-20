// Load test for the intake path: sign in once, then upload documents at a
// fixed arrival rate and follow a sample of them until they get a decision.
//
//   k6 run -e BASE_URL=https://ap.example.com -e EMAIL=... -e PASSWORD=... infra/k6/upload.js
//
// Every upload is made unique (a PDF comment after %%EOF) so dedupe does not
// turn the run into a stream of 409s. See docs/deploy.md for targets.
import http from "k6/http";
import { check, sleep } from "k6";
import { Counter, Trend } from "k6/metrics";

const BASE_URL = (__ENV.BASE_URL || "http://localhost:8088").replace(/\/$/, "");
const API = `${BASE_URL}/api/v1`;
// The API rejects state-changing requests from other origins.
const ORIGIN = __ENV.ORIGIN || BASE_URL;
const RATE_PER_MINUTE = Number(__ENV.RATE_PER_MINUTE || 20);
const DURATION = __ENV.DURATION || "10m";
const FOLLOW_EVERY = Number(__ENV.FOLLOW_EVERY || 10);
const FIXTURE = __ENV.FIXTURE || "../../services/extractor/fixtures/danfe/simple.pdf";

const document = new Uint8Array(open(FIXTURE, "b"));
const DECIDED = new Set([
  "needs_review",
  "blocked",
  "auto_approved",
  "pending_approval",
  "approved",
]);

const timeToDecision = new Trend("invoice_time_to_decision", true);
const undecided = new Counter("invoice_undecided");

export const options = {
  scenarios: {
    uploads: {
      executor: "constant-arrival-rate",
      rate: RATE_PER_MINUTE,
      timeUnit: "1m",
      duration: DURATION,
      preAllocatedVUs: 5,
      maxVUs: 50,
    },
  },
  thresholds: {
    "http_req_failed{name:upload}": ["rate<0.01"],
    "http_req_duration{name:upload}": ["p(95)<1000"],
    // README SLO: 95% of invoices validated in under 60 s.
    invoice_time_to_decision: ["p(95)<60000"],
    invoice_undecided: ["count==0"],
  },
};

export function setup() {
  if (!__ENV.EMAIL || !__ENV.PASSWORD) throw new Error("set EMAIL and PASSWORD");
  const res = http.post(
    `${API}/auth/login`,
    JSON.stringify({ email: __ENV.EMAIL, password: __ENV.PASSWORD }),
    {
      headers: { "content-type": "application/json", origin: ORIGIN },
    },
  );
  if (res.status !== 200) throw new Error(`login failed with ${res.status}`);
  const cookies = {};
  for (const [name, values] of Object.entries(res.cookies)) cookies[name] = values[0].value;
  return { cookies };
}

function uniqueDocument() {
  const marker = new TextEncoder().encode(
    `\n% k6 ${__VU}-${__ITER}-${Date.now()}-${Math.random()}\n`,
  );
  const body = new Uint8Array(document.length + marker.length);
  body.set(document, 0);
  body.set(marker, document.length);
  return body.buffer;
}

export default function ({ cookies }) {
  const jar = http.cookieJar();
  for (const [name, value] of Object.entries(cookies)) jar.set(BASE_URL, name, value);

  const started = Date.now();
  const res = http.post(
    `${API}/invoices`,
    { file: http.file(uniqueDocument(), "invoice.pdf", "application/pdf") },
    { headers: { origin: ORIGIN }, tags: { name: "upload" } },
  );
  const accepted = check(res, { "upload accepted": (r) => r.status === 202 });
  if (!accepted || __ITER % FOLLOW_EVERY !== 0) return;

  const id = res.json("id");
  for (let i = 0; i < 90; i++) {
    sleep(1);
    const poll = http.get(`${API}/invoices/${id}`, { tags: { name: "poll" } });
    if (poll.status === 200 && DECIDED.has(poll.json("status"))) {
      timeToDecision.add(Date.now() - started);
      return;
    }
  }
  undecided.add(1);
}
