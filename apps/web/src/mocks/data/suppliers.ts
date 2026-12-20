import { makeCnpj } from "./cnpj";

export interface Supplier {
  id: string;
  name: string;
  cnpj: string;
  city: string;
  category: string;
  /** Typical invoice size in centavos. */
  ticket: [number, number];
  newSupplier?: boolean;
}

const RAW: Omit<Supplier, "id" | "cnpj">[] = [
  {
    name: "Metalúrgica Vale do Iguaçu Ltda",
    city: "Curitiba/PR",
    category: "Insumos",
    ticket: [800_000, 4_800_000],
  },
  {
    name: "Transportes Serra Gaúcha S.A.",
    city: "Caxias do Sul/RS",
    category: "Frete",
    ticket: [120_000, 980_000],
  },
  {
    name: "Papelaria Ipiranga Comércio Ltda",
    city: "São Paulo/SP",
    category: "Escritório",
    ticket: [18_000, 160_000],
  },
  {
    name: "Nuvem Clara Tecnologia Ltda",
    city: "Florianópolis/SC",
    category: "Software",
    ticket: [240_000, 1_900_000],
  },
  {
    name: "Embalagens Rio Doce Ltda",
    city: "Governador Valadares/MG",
    category: "Insumos",
    ticket: [300_000, 2_600_000],
  },
  {
    name: "Limpeza Horizonte Serviços Ltda",
    city: "Belo Horizonte/MG",
    category: "Facilities",
    ticket: [450_000, 1_300_000],
  },
  {
    name: "Energia Solar Cerrado Ltda",
    city: "Goiânia/GO",
    category: "Energia",
    ticket: [900_000, 3_400_000],
  },
  {
    name: "Química Fina Paulista S.A.",
    city: "Campinas/SP",
    category: "Insumos",
    ticket: [1_500_000, 9_800_000],
  },
  {
    name: "Café Bom Retiro Distribuidora",
    city: "Santos/SP",
    category: "Copa",
    ticket: [22_000, 140_000],
  },
  {
    name: "Agência Maré Alta Comunicação",
    city: "Recife/PE",
    category: "Marketing",
    ticket: [600_000, 4_200_000],
  },
  {
    name: "Telecom Litoral Norte Ltda",
    city: "Fortaleza/CE",
    category: "Telecom",
    ticket: [180_000, 720_000],
  },
  {
    name: "Segurança Patrimonial Atalaia",
    city: "Salvador/BA",
    category: "Facilities",
    ticket: [1_100_000, 2_900_000],
  },
  {
    name: "Ferragens Três Irmãos Ltda",
    city: "Joinville/SC",
    category: "Manutenção",
    ticket: [35_000, 420_000],
  },
  {
    name: "Consultoria Pinheiro & Lemos",
    city: "Porto Alegre/RS",
    category: "Serviços",
    ticket: [1_200_000, 6_500_000],
  },
  {
    name: "Gráfica Estrela do Norte Ltda",
    city: "Manaus/AM",
    category: "Marketing",
    ticket: [90_000, 780_000],
  },
  {
    name: "Locadora Caminho Certo Veículos",
    city: "Ribeirão Preto/SP",
    category: "Frota",
    ticket: [700_000, 2_200_000],
  },
  {
    name: "Uniformes Costa Verde Ltda",
    city: "Blumenau/SC",
    category: "RH",
    ticket: [150_000, 1_100_000],
  },
  {
    name: "Laboratório Analítico Saturno",
    city: "São Carlos/SP",
    category: "Qualidade",
    ticket: [260_000, 1_400_000],
  },
  {
    name: "Plásticos Alvorada Indústria Ltda",
    city: "Manaus/AM",
    category: "Insumos",
    ticket: [500_000, 3_900_000],
  },
  {
    name: "Restaurante Sabor de Casa Eireli",
    city: "Curitiba/PR",
    category: "Benefícios",
    ticket: [80_000, 600_000],
  },
  {
    name: "Datacenter Planalto Ltda",
    city: "Brasília/DF",
    category: "Software",
    ticket: [1_800_000, 5_200_000],
  },
  {
    name: "Elétrica Ponto Firme Ltda",
    city: "Londrina/PR",
    category: "Manutenção",
    ticket: [60_000, 890_000],
  },
  {
    name: "Comercial Atlântico Sul Ltda",
    city: "Itajaí/SC",
    category: "Insumos",
    ticket: [400_000, 2_000_000],
    newSupplier: true,
  },
  {
    name: "Soluções Prisma Digital Ltda",
    city: "Campinas/SP",
    category: "Software",
    ticket: [300_000, 1_600_000],
    newSupplier: true,
  },
];

const ROOTS = [
  "42318706",
  "17264530",
  "08931275",
  "36120948",
  "51473062",
  "29806134",
  "63719205",
  "14582390",
  "70264813",
  "45037126",
  "33891547",
  "58260419",
  "21947360",
  "67013582",
  "39452801",
  "12608745",
  "76340219",
  "48195063",
  "25730946",
  "61084357",
  "30572918",
  "54916270",
  "19347625",
  "72653081",
];

export const SUPPLIERS: Supplier[] = RAW.map((supplier, index) => ({
  ...supplier,
  id: `sup_${String(index + 1).padStart(3, "0")}`,
  cnpj: makeCnpj(ROOTS[index] ?? "99999999"),
}));

/** Used by the fraud scenario: a boleto that pays someone else. */
export const FRAUD_BENEFICIARY = {
  name: "R. Alves Intermediações ME",
  cnpj: makeCnpj("44906531"),
};
