import type { Me } from "@/api/types";

/** Fictional people. The password only exists inside the in-browser mock. */
export const DEMO_PASSWORD = "demo";

export const DEMO_USERS: Me[] = [
  {
    id: "usr_ana",
    name: "Ana Ribeiro",
    email: "ana@demo.dev",
    role: "analyst",
    approvalLimitCentavos: 0,
  },
  {
    id: "usr_bruno",
    name: "Bruno Tavares",
    email: "bruno@demo.dev",
    role: "manager",
    approvalLimitCentavos: 5_000_000,
  },
  {
    id: "usr_carla",
    name: "Carla Menezes",
    email: "carla@demo.dev",
    role: "director",
    approvalLimitCentavos: 50_000_000,
  },
];
