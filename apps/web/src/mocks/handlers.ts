import { delay, http, HttpResponse, sse } from "msw";
import type { InvoiceStatus, Me } from "@/api/types";
import { db, toDetail, toSummary } from "./db";
import { DEMO_PASSWORD, DEMO_USERS } from "./demo-users";
import { buildSampleOfx, parseOfx, reconcile } from "./ofx";
import { renderDocument } from "./render-document";

const API = "*/api/v1";
const SESSION_KEY = "ap-demo-user";
const MAX_UPLOAD = 10 * 1024 * 1024;
const ACCEPTED = /\.(xml|pdf|png|jpe?g)$/i;

const problem = (status: number, title: string, detail?: string) =>
  HttpResponse.json(
    { type: "about:blank", title, status, ...(detail ? { detail } : {}) },
    { status, headers: { "Content-Type": "application/problem+json" } },
  );

function currentUser(): Me | undefined {
  const id = sessionStorage.getItem(SESSION_KEY);
  return DEMO_USERS.find((user) => user.id === id);
}

const latency = () => delay(120 + Math.round(Math.random() * 180));

const money = (centavos: number) =>
  `R$ ${Math.trunc(centavos / 100).toLocaleString("pt-BR")},${String(centavos % 100).padStart(2, "0")}`;

// MSW does not report a closed EventSource, so the last subscription is dropped by hand.
let stopEvents: () => void = () => undefined;

export const handlers = [
  http.post(`${API}/auth/login`, async ({ request }) => {
    await latency();
    const body = (await request.json().catch(() => null)) as {
      email?: unknown;
      password?: unknown;
    } | null;
    const user = DEMO_USERS.find((candidate) => candidate.email === body?.email);
    if (!user || body?.password !== DEMO_PASSWORD) return problem(401, "Credenciais inválidas");
    sessionStorage.setItem(SESSION_KEY, user.id);
    return HttpResponse.json(user);
  }),

  http.post(`${API}/auth/logout`, () => {
    stopEvents();
    sessionStorage.removeItem(SESSION_KEY);
    return new HttpResponse(null, { status: 204 });
  }),

  http.get(`${API}/auth/me`, () => {
    const me = currentUser();
    return me ? HttpResponse.json(me) : problem(401, "Sessão expirada");
  }),

  http.get(`${API}/invoices`, async ({ request }) => {
    await latency();
    const url = new URL(request.url);
    const status = url.searchParams.get("status") as InvoiceStatus | null;
    const q = (url.searchParams.get("q") ?? "").trim().toLowerCase();
    const digits = q.replace(/\D/g, "");
    const items = db.invoices
      .filter((invoice) => !status || invoice.status === status)
      .filter(
        (invoice) =>
          !q ||
          invoice.supplierName.toLowerCase().includes(q) ||
          (digits.length >= 3 &&
            (invoice.supplierCnpj.includes(digits) ||
              invoice.number.replaceAll(".", "").includes(digits))),
      )
      .map(toSummary);
    return HttpResponse.json({ items, nextCursor: null });
  }),

  http.get(`${API}/invoices/:id`, async ({ params }) => {
    await latency();
    const invoice = db.find(String(params.id));
    if (!invoice) return problem(404, "Nota não encontrada");
    return HttpResponse.json(toDetail(invoice));
  }),

  http.get(`${API}/invoices/:id/document`, ({ params }) => {
    const invoice = db.find(String(params.id));
    if (!invoice) return problem(404, "Nota não encontrada");
    return new HttpResponse(renderDocument(invoice), {
      headers: { "Content-Type": "image/svg+xml" },
    });
  }),

  http.get(`${API}/invoices/:id/audit`, ({ params }) =>
    HttpResponse.json(db.audit.events.filter((event) => event.invoiceId === params.id)),
  ),

  http.patch(`${API}/invoices/:id/fields`, async ({ params, request }) => {
    await latency();
    const me = currentUser();
    const invoice = db.find(String(params.id));
    if (!me) return problem(401, "Sessão expirada");
    if (!invoice) return problem(404, "Nota não encontrada");
    const body = (await request.json().catch(() => null)) as {
      field?: unknown;
      value?: unknown;
    } | null;
    if (
      typeof body?.field !== "string" ||
      !invoice.fields.some((field) => field.name === body.field)
    ) {
      return problem(422, "Campo inválido");
    }
    if (
      body.field === "dueDate" &&
      !(typeof body.value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.value))
    ) {
      return problem(422, "Data inválida", "Use o formato AAAA-MM-DD.");
    }
    db.correct(invoice, me, body.field, body.value);
    return HttpResponse.json({ ok: true });
  }),

  http.post(`${API}/invoices/:id/approve`, async ({ params, request }) => {
    await latency();
    const me = currentUser();
    const invoice = db.find(String(params.id));
    if (!me) return problem(401, "Sessão expirada");
    if (!invoice) return problem(404, "Nota não encontrada");
    if (me.role === "analyst")
      return problem(403, "Sem permissão", "Analistas revisam e corrigem, mas não aprovam.");
    if (invoice.status === "blocked")
      return problem(409, "Nota bloqueada", "Resolva o alerta de fraude antes de aprovar.");
    if (!["pending_approval", "needs_review"].includes(invoice.status)) {
      return problem(409, "Nada a aprovar", "Esta nota não está aguardando aprovação.");
    }
    if (invoice.totalCentavos > me.approvalLimitCentavos) {
      return problem(
        403,
        "Fora da sua alçada",
        `Seu limite é ${money(me.approvalLimitCentavos)}. Encaminhe para a diretoria.`,
      );
    }
    const body = (await request.json().catch(() => ({}))) as { comment?: unknown };
    db.approve(
      invoice,
      me,
      typeof body.comment === "string" && body.comment.trim()
        ? body.comment.trim().slice(0, 280)
        : null,
    );
    return HttpResponse.json(toSummary(invoice));
  }),

  http.post(`${API}/invoices/:id/payment/retry`, async ({ params }) => {
    await latency();
    const me = currentUser();
    const invoice = db.find(String(params.id));
    if (!me) return problem(401, "Sessão expirada");
    if (!invoice) return problem(404, "Nota não encontrada");
    if (me.role === "analyst")
      return problem(403, "Sem permissão", "Quem manda o pagamento de novo é gestão ou diretoria.");
    if (invoice.status !== "payment_failed")
      return problem(409, "Nada a reenviar", "O pagamento desta nota não falhou.");
    if (invoice.totalCentavos > me.approvalLimitCentavos) {
      return problem(
        403,
        "Fora da sua alçada",
        `Seu limite é ${money(me.approvalLimitCentavos)}. Encaminhe para a diretoria.`,
      );
    }
    db.retryPayment(invoice, me);
    return HttpResponse.json({ id: invoice.id, status: invoice.status });
  }),

  http.post(`${API}/invoices/:id/reject`, async ({ params, request }) => {
    await latency();
    const me = currentUser();
    const invoice = db.find(String(params.id));
    if (!me) return problem(401, "Sessão expirada");
    if (!invoice) return problem(404, "Nota não encontrada");
    if (me.role === "analyst")
      return problem(403, "Sem permissão", "Analistas não rejeitam notas.");
    if (!["pending_approval", "needs_review", "blocked"].includes(invoice.status)) {
      return problem(409, "Nada a rejeitar", "Esta nota já seguiu adiante.");
    }
    const body = (await request.json().catch(() => ({}))) as { reason?: unknown };
    if (typeof body.reason !== "string" || body.reason.trim().length < 3) {
      return problem(
        422,
        "Motivo obrigatório",
        "Explique em poucas palavras por que a nota foi rejeitada.",
      );
    }
    db.reject(invoice, me, body.reason.trim().slice(0, 280));
    return HttpResponse.json(toSummary(invoice));
  }),

  http.post(`${API}/invoices`, async ({ request }) => {
    const me = currentUser();
    if (!me) return problem(401, "Sessão expirada");
    const form = await request.formData().catch(() => null);
    const file = form?.get("file");
    if (!(file instanceof File)) return problem(422, "Arquivo ausente");
    if (!ACCEPTED.test(file.name))
      return problem(415, "Formato não suportado", "Envie XML de NF-e, PDF, PNG ou JPG.");
    if (file.size > MAX_UPLOAD)
      return problem(413, "Arquivo grande demais", "O limite é 10 MB por arquivo.");
    await delay(400);
    const fileName = file.name.slice(0, 120);
    if (/\.xml$/i.test(file.name)) {
      const nfe = await import("./nfe");
      try {
        const read = nfe.toReadInvoice(nfe.readNfe(await file.text()));
        const invoice = db.enqueue(
          nfe.invoiceFromRead(read, {
            id: db.nextId(),
            fileName,
            uploadedBy: me.name,
            now: Date.now(),
            invoices: db.invoices,
          }),
          me.name,
        );
        return HttpResponse.json({ id: invoice.id, status: invoice.status }, { status: 202 });
      } catch (error) {
        if (error instanceof nfe.NfeReadError) return problem(422, error.title, error.detail);
        throw error;
      }
    }
    let readingNote: string | undefined;
    if (/\.pdf$/i.test(file.name)) {
      const [{ readDanfePdf }, nfe] = await Promise.all([import("./nfe/pdf"), import("./nfe")]);
      const read = await readDanfePdf(await file.arrayBuffer());
      if (read) {
        const invoice = db.enqueue(
          nfe.invoiceFromRead(read, {
            id: db.nextId(),
            fileName,
            uploadedBy: me.name,
            now: Date.now(),
            invoices: db.invoices,
          }),
          me.name,
        );
        return HttpResponse.json({ id: invoice.id, status: invoice.status }, { status: 202 });
      }
      readingNote = "o PDF não tem uma chave de acesso legível no texto";
    }
    const invoice = db.receive({
      fileName,
      uploadedBy: me.name,
      ...(readingNote ? { readingNote } : {}),
      ...(/fraude|golpe/i.test(file.name) ? { scenario: "boleto_fraud" as const } : {}),
    });
    return HttpResponse.json({ id: invoice.id, status: invoice.status }, { status: 202 });
  }),

  http.get(`${API}/demo/sample-nfe.xml`, async ({ request }) => {
    const { buildSampleNfe } = await import("./nfe");
    const kind = new URL(request.url).searchParams.get("fornecedor") === "novo" ? "new" : "known";
    const { fileName, xml } = buildSampleNfe(kind);
    return new HttpResponse(xml, {
      headers: {
        "Content-Type": "application/xml",
        "Content-Disposition": `attachment; filename="${fileName}"`,
      },
    });
  }),

  http.get(`${API}/metrics/summary`, async () => {
    await latency();
    return HttpResponse.json(db.metrics());
  }),

  sse(`${API}/events`, ({ client }) => {
    client.send({ retry: 3000 });
    stopEvents();
    stopEvents = db.subscribe((event) =>
      client.send({ event: "invoice.updated", data: JSON.stringify(event) } as never),
    );
    window.addEventListener("pagehide", () => stopEvents(), { once: true });
  }),

  http.get(`${API}/reconciliations`, () => HttpResponse.json(db.reconciliations)),

  http.post(`${API}/bank-statements`, async ({ request }) => {
    const form = await request.formData().catch(() => null);
    const file = form?.get("file");
    if (!(file instanceof File)) return problem(422, "Arquivo ausente");
    if (file.size > MAX_UPLOAD) return problem(413, "Arquivo grande demais");
    await delay(650);
    const lines = parseOfx(await file.text());
    if (lines.length === 0)
      return problem(422, "Extrato vazio", "Não encontramos lançamentos de débito neste OFX.");
    const candidates = db.invoices
      .filter((invoice) => invoice.status === "paid" || invoice.status === "reconciled")
      .map((invoice) => ({ ...toSummary(invoice), paidAt: invoice.payment?.paidAt ?? null }));
    const result = reconcile(lines, candidates);
    for (const { invoice } of result.matched) {
      const stored = db.find(invoice.id);
      if (stored?.status === "paid") db.step(stored);
    }
    db.reconciliations.unshift({
      id: `rec_${Date.now()}`,
      uploadedAt: new Date().toISOString(),
      fileName: file.name.slice(0, 120),
      matched: result.matched.length,
      unmatched: result.unmatched.length,
      ambiguous: result.ambiguous.length,
    });
    return HttpResponse.json(result);
  }),

  http.get(`${API}/demo/sample-statement.ofx`, () => {
    const paid = db.invoices
      .filter((invoice) => invoice.status === "paid" && invoice.payment?.paidAt)
      .slice(0, 12)
      .map((invoice) => ({ ...invoice, paidAt: invoice.payment?.paidAt ?? "" }));
    const duplicate = paid[0];
    const rows = duplicate
      ? [...paid, { ...duplicate, number: "dup", supplierName: "PIX SEM IDENTIFICACAO" }]
      : paid;
    return new HttpResponse(buildSampleOfx(rows), {
      headers: {
        "Content-Type": "application/x-ofx",
        "Content-Disposition": 'attachment; filename="extrato-exemplo.ofx"',
      },
    });
  }),

  http.get(`${API}/audit/events`, ({ request }) => {
    const limit = Math.min(200, Number(new URL(request.url).searchParams.get("limit") ?? 60) || 60);
    return HttpResponse.json(db.audit.events.slice(-limit).reverse());
  }),

  http.get(`${API}/audit/verify`, async () => {
    await delay(300);
    return HttpResponse.json(await db.audit.verify());
  }),

  http.post(`${API}/demo/tamper`, () => {
    const target = db.audit.events.at(-25);
    if (!target) return problem(409, "Nada para adulterar");
    const original = target.summary;
    db.audit.tamper(target.seq);
    return HttpResponse.json({ seq: target.seq, original });
  }),

  http.post(`${API}/demo/restore`, async ({ request }) => {
    const body = (await request.json()) as { seq: number; original: string };
    db.audit.restore(body.seq, body.original);
    return new HttpResponse(null, { status: 204 });
  }),
];
