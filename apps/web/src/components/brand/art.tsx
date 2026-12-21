import { cn } from "@/lib/cn";

/*
  The owner's spot illustrations, one component per asset. Each lives in
  public/brand/illo-*.svg and is pulled in with <use>, so it never touches
  the JS bundle and the browser caches it. Ink follows currentColor, white
  fills take --paper and the pastel blob takes --blob-*, so they follow the
  theme. The box has a fixed size, so nothing shifts while the file loads.
*/

function slot(name: string) {
  const href = `${import.meta.env.BASE_URL}brand/illo-${name}.svg#art`;
  function Art({ className }: { className?: string }) {
    return (
      <svg
        aria-hidden
        focusable="false"
        data-art={name}
        className={cn("brand-art block size-40 shrink-0", className)}
      >
        <use href={href} width="100%" height="100%" />
      </svg>
    );
  }
  Art.displayName = `Art(${name})`;
  return Art;
}

export const EmptyInboxArt = slot("empty-inbox");
export const UploadArt = slot("upload");
export const WaitingApprovalArt = slot("waiting-approval");
export const AuditVerifiedArt = slot("audit-verified");
export const AllPassedArt = slot("all-passed");
export const BlockedArt = slot("blocked");
