import type { NfeItem } from "./nfe.js";

export const TENANT_NAME = "Demo Indústria Ltda";

export const USERS = [
  { email: "ana@demo.dev", name: "Ana Ribeiro", role: "analyst", limit: 0 },
  { email: "bruno@demo.dev", name: "Bruno Tavares", role: "manager", limit: 5_000_000 },
  { email: "carla@demo.dev", name: "Carla Menezes", role: "director", limit: 50_000_000 },
] as const;

export type SeedRole = (typeof USERS)[number]["role"];

export interface SupplierSeed {
  key: string;
  cnpj: string;
  name: string;
  email: string;
  pixKey: string | null;
  /** Fictitious account the fake payment provider "transfers" to. */
  bank: { code: string; agency: string; account: string };
  catalog: NfeItem[];
}

export const SUPPLIERS: SupplierSeed[] = [
  {
    key: "papelaria",
    cnpj: "11222333000181",
    name: "Papelaria Fictícia Ltda",
    email: "financeiro@papelaria.example",
    pixKey: "11222333000181",
    bank: { code: "341", agency: "0912", account: "48213-7" },
    catalog: [
      { code: "PAP-A4", description: "Papel A4 75g caixa", quantity: 10, unitCentavos: 2_490 },
      { code: "TON-85A", description: "Toner 85A", quantity: 2, unitCentavos: 18_900 },
    ],
  },
  {
    key: "transportes",
    cnpj: "11444777000161",
    name: "Transportes Exemplo SA",
    email: "cobranca@transportes.example",
    pixKey: null,
    bank: { code: "237", agency: "3301", account: "102938-4" },
    catalog: [
      {
        code: "FRT-SP",
        description: "Frete São Paulo - Campinas",
        quantity: 4,
        unitCentavos: 85_000,
      },
    ],
  },
  {
    key: "metalurgica",
    cnpj: "45723174000110",
    name: "Metalúrgica Modelo Ltda",
    email: "nfe@metalurgica.example",
    pixKey: null,
    bank: { code: "001", agency: "1607", account: "77120-3" },
    catalog: [
      { code: "CHP-3MM", description: "Chapa de aço 3mm", quantity: 40, unitCentavos: 31_250 },
      { code: "PRF-U", description: "Perfil U galvanizado", quantity: 25, unitCentavos: 12_800 },
    ],
  },
  {
    key: "software",
    cnpj: "06990590000123",
    name: "Nuvem de Software Ltda",
    email: "billing@software.example",
    pixKey: "billing@software.example",
    bank: { code: "033", agency: "4410", account: "13001-9" },
    catalog: [
      {
        code: "LIC-ERP",
        description: "Licença ERP mensal (50 usuários)",
        quantity: 1,
        unitCentavos: 1_890_000,
      },
    ],
  },
  {
    key: "limpeza",
    cnpj: "33000167000101",
    name: "Limpeza Total Serviços Ltda",
    email: "contato@limpeza.example",
    pixKey: null,
    bank: { code: "104", agency: "0215", account: "55432-1" },
    catalog: [
      {
        code: "SRV-LMP",
        description: "Serviço de limpeza predial",
        quantity: 1,
        unitCentavos: 420_000,
      },
    ],
  },
  {
    key: "eletrica",
    cnpj: "60746948000112",
    name: "Elétrica Paulista Ltda",
    email: "vendas@eletrica.example",
    pixKey: null,
    bank: { code: "260", agency: "0001", account: "9087312-0" },
    catalog: [
      {
        code: "CAB-10",
        description: "Cabo flexível 10mm (rolo)",
        quantity: 12,
        unitCentavos: 54_900,
      },
      { code: "DJ-63A", description: "Disjuntor tripolar 63A", quantity: 6, unitCentavos: 21_500 },
    ],
  },
];

/** Scales a catalog so the same supplier can send invoices of different sizes. */
export const scaled = (items: readonly NfeItem[], factor: number): NfeItem[] =>
  items.map((item) => ({ ...item, quantity: Math.max(1, Math.round(item.quantity * factor)) }));
