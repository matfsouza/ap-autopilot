import { lazy, Suspense, type ComponentType, type LazyExoticComponent } from "react";
import { cn } from "@/lib/cn";

/*
  Illustration slots, one component per asset. Each illustration is its own
  lazy chunk so artwork never lands in the shell bundle. The box keeps its
  size while the chunk loads, so nothing shifts.

  The final art is ink on currentColor, pastel blobs through CSS variables
  (--tag-*) and var(--paper) for white fills, so it follows the theme.
*/

function slot(Art: LazyExoticComponent<ComponentType>, label: string) {
  function Slot({ className }: { className?: string }) {
    return (
      <span aria-hidden data-art={label} className={cn("block size-16 shrink-0", className)}>
        <Suspense fallback={null}>
          <Art />
        </Suspense>
      </span>
    );
  }
  return Slot;
}

export const EmptyInboxArt = slot(
  lazy(() => import("./art/empty-inbox")),
  "empty-inbox",
);
export const UploadArt = slot(
  lazy(() => import("./art/upload")),
  "upload",
);
export const WaitingApprovalArt = slot(
  lazy(() => import("./art/waiting-approval")),
  "waiting-approval",
);
export const AuditVerifiedArt = slot(
  lazy(() => import("./art/audit-verified")),
  "audit-verified",
);
