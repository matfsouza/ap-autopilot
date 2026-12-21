import { AuditIcon, CheckCircleIcon, InboxIcon, ReconcileIcon } from "@/components/brand/icons";
import { SquaresFour } from "@/components/icons/shell";

export const NAV = [
  { to: "/", label: "Visão geral", short: "Início", icon: SquaresFour, exact: true },
  { to: "/notas", label: "Notas", short: "Notas", icon: InboxIcon, exact: false },
  { to: "/aprovacoes", label: "Aprovações", short: "Aprovar", icon: CheckCircleIcon, exact: false },
  {
    to: "/conciliacao",
    label: "Conciliação",
    short: "Conciliar",
    icon: ReconcileIcon,
    exact: false,
  },
  { to: "/auditoria", label: "Auditoria", short: "Auditoria", icon: AuditIcon, exact: false },
] as const;
