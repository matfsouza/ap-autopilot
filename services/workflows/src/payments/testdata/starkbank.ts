// Response bodies shaped after the examples in the Stark Bank API reference
// (Transfer, Boleto Payment, Event), with our own ids, tags and amounts.

export const REFERENCE = "pay-0f8b7a52-3c1e-4d2a-9b8e-2f6a1c9d4e70-1";

export const transfer = (status: string, extra: Record<string, unknown> = {}) => ({
  accountNumber: "48213-7",
  accountType: "checking",
  amount: 123_456,
  bankCode: "341",
  branchCode: "0912",
  created: "2026-12-21T13:00:00.000000+00:00",
  description: "AP Autopilot NF 4101",
  externalId: REFERENCE,
  fee: 0,
  id: "5412038532661248",
  name: "Papelaria Ficticia Ltda",
  scheduled: "2026-12-21T13:00:00+00:00",
  status,
  tags: [REFERENCE],
  taxId: "11.222.333/0001-81",
  transactionIds: [],
  updated: "2026-12-21T13:05:00.000000+00:00",
  ...extra,
});

export const boletoPayment = (status: string) => ({
  id: "6693962735681536",
  status,
  amount: 98_700,
  fee: 0,
  description: "AP Autopilot NF 777",
  tags: [REFERENCE],
  transactionIds: [],
  created: "2026-12-21T13:00:00.000000+00:00",
  scheduled: "2026-12-21T15:00:00+00:00",
  taxId: "38.435.677/0001-25",
  barCode: "34198846600000116311091005447947307154464000",
  line: "34191.09107 05447.947309 71544.640008 8 84660000011631",
});

export const created = {
  message: "Transfer(s) successfully created",
  transfers: [transfer("created")],
};
export const createdBoleto = {
  message: "Boleto Payment(s) successfully created",
  payments: [boletoPayment("created")],
};

export const duplicate = {
  errors: [{ code: "invalidExternalId", message: "This externalId was already used" }],
};

export const failedLog = {
  cursor: null,
  logs: [
    {
      id: "5662318377566208",
      type: "failed",
      errors: ["Receiver account is closed"],
      created: "2026-12-21T13:06:00.000000+00:00",
      transfer: transfer("failed"),
    },
  ],
};

export const transferEvent = (status: string, eventId = "4537025176797184") => ({
  event: {
    id: eventId,
    isDelivered: false,
    subscription: "transfer",
    created: "2026-12-21T13:05:00.201602+00:00",
    log: {
      id: "5662318377566208",
      errors: [],
      type: status === "success" ? "success" : "sending",
      created: "2026-12-21T13:05:00.751122+00:00",
      transfer: transfer(status),
    },
    workspaceId: "1231231231231231",
  },
});

export const boletoPaymentEvent = (status: string) => ({
  event: {
    id: "4537025176797185",
    isDelivered: false,
    subscription: "boleto-payment",
    created: "2026-12-21T15:05:00.201602+00:00",
    log: { id: "5662318377566209", errors: [], type: status, payment: boletoPayment(status) },
    workspaceId: "1231231231231231",
  },
});

export const invoiceEvent = {
  event: {
    id: "4537025176797186",
    isDelivered: false,
    subscription: "invoice",
    created: "2026-12-21T15:05:00.201602+00:00",
    log: { id: "1", errors: [], type: "paid", invoice: { id: "9", status: "paid" } },
    workspaceId: "1231231231231231",
  },
};
