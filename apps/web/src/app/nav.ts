import { ArrowLeftRight, CheckCheck, Inbox, LayoutDashboard, ShieldCheck } from "lucide-react";

export const NAV = [
  { to: "/", label: "Visão geral", short: "Início", icon: LayoutDashboard, exact: true },
  { to: "/notas", label: "Notas", short: "Notas", icon: Inbox, exact: false },
  { to: "/aprovacoes", label: "Aprovações", short: "Aprovar", icon: CheckCheck, exact: false },
  {
    to: "/conciliacao",
    label: "Conciliação",
    short: "Conciliar",
    icon: ArrowLeftRight,
    exact: false,
  },
  { to: "/auditoria", label: "Auditoria", short: "Auditoria", icon: ShieldCheck, exact: false },
] as const;
