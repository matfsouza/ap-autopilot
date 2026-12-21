/*
  Icon slots for the brand icon set, one export per asset name. The set is
  inbox, receipt, check-circle, reconcile, audit, supplier, settings, upload,
  warning, blocked, search, filter, user, calendar, coins and logout.

  The ones the shell draws live here; the rest are in screen-icons.tsx so
  they stay out of the first load. Each points at a Phosphor fallback for
  now. When the drawn set lands (24x24 SVGs on currentColor), replace an
  alias with a component that takes the same IconProps.
*/
import { ArrowsLeftRight, CheckCircle, ShieldCheck, SignOut, Tray } from "@/components/icons/shell";

export const InboxIcon = Tray;
export const CheckCircleIcon = CheckCircle;
export const ReconcileIcon = ArrowsLeftRight;
export const AuditIcon = ShieldCheck;
export const LogoutIcon = SignOut;
