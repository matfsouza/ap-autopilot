import { ArrowsLeftRight, Checks, ShieldCheck, SquaresFour, Tray } from "@/components/icons/shell";

export const NAV = [
  { to: "/", label: "Visão geral", short: "Início", icon: SquaresFour, exact: true },
  { to: "/notas", label: "Notas", short: "Notas", icon: Tray, exact: false },
  { to: "/aprovacoes", label: "Aprovações", short: "Aprovar", icon: Checks, exact: false },
  {
    to: "/conciliacao",
    label: "Conciliação",
    short: "Conciliar",
    icon: ArrowsLeftRight,
    exact: false,
  },
  { to: "/auditoria", label: "Auditoria", short: "Auditoria", icon: ShieldCheck, exact: false },
] as const;
