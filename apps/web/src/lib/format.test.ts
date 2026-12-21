import { describe, expect, it } from "vitest";
import {
  cnpj,
  date,
  daysUntil,
  integer,
  money,
  moneyShort,
  percent,
  relative,
  usd,
  weekday,
} from "./format";

describe("money", () => {
  it("formats centavos the Brazilian way", () => {
    expect(money(115000)).toBe("R$ 1.150,00");
    expect(money(7)).toBe("R$ 0,07");
    expect(money(123456789)).toBe("R$ 1.234.567,89");
  });
});

describe("moneyShort", () => {
  it("rounds approval limits to a compact label", () => {
    expect(moneyShort(5_000_000).replace(/\s/g, " ")).toBe("R$ 50 mil");
    expect(moneyShort(50_000_000).replace(/\s/g, " ")).toBe("R$ 500 mil");
    expect(moneyShort(150_000_000).replace(/\s/g, " ")).toBe("R$ 1,5 mi");
  });
});

describe("cnpj", () => {
  it("masks a valid CNPJ and leaves garbage untouched", () => {
    expect(cnpj("11222333000181")).toBe("11.222.333/0001-81");
    expect(cnpj("not-a-cnpj")).toBe("not-a-cnpj");
  });
});

describe("date", () => {
  it("treats YYYY-MM-DD as a calendar date, immune to time zones", () => {
    expect(date("2026-12-01")).toBe("01/12/2026");
  });

  it("shows a dash when there is no date", () => {
    expect(date(null)).toBe("—");
  });

  it("formats instants in São Paulo time", () => {
    expect(date("2026-12-20T02:00:00Z")).toBe("19/12/2026");
  });
});

describe("relative", () => {
  const now = new Date("2026-12-20T12:00:00Z");

  it("says agora for the last few seconds", () => {
    expect(relative("2026-12-20T11:59:40Z", now)).toBe("agora");
  });

  it("picks the largest sensible unit", () => {
    expect(relative("2026-12-20T11:55:00Z", now)).toMatch(/5 min/);
    expect(relative("2026-12-20T09:00:00Z", now)).toMatch(/3 h/);
  });
});

describe("numbers", () => {
  it("formats percent, integers and dollars in pt-BR", () => {
    expect(percent(0.734)).toBe("73,4%");
    expect(integer(12345)).toBe("12.345");
    expect(usd(1.5)).toBe("US$ 1,50");
  });
});

describe("weekday", () => {
  it("returns the short weekday name", () => {
    expect(weekday("2026-12-20")).toBe("dom");
  });
});

describe("daysUntil", () => {
  it("counts calendar days and goes negative when overdue", () => {
    const today = new Date(2026, 11, 20, 18, 0);
    expect(daysUntil("2026-12-23", today)).toBe(3);
    expect(daysUntil("2026-12-18", today)).toBe(-2);
  });
});
