import type { ComponentType } from "react";
import { FileArrowUp, FunnelSimpleX } from "@/components/icons";
import type { IconProps } from "@/components/icons/icon";
import { Checks } from "@/components/icons/shell";

/*
  Asset slots for empty-state illustrations. Each one is a placeholder tile
  for now; swap the body of a component for the final artwork (SVG or <img>)
  and keep the 4 rem box so the layouts around it don't move.
*/

function Placeholder({ icon: Icon, tint }: { icon: ComponentType<IconProps>; tint: string }) {
  return (
    <span aria-hidden className={`grid size-16 place-items-center rounded-xl ${tint}`}>
      <Icon size={28} />
    </span>
  );
}

export function NoResultsArt() {
  return <Placeholder icon={FunnelSimpleX} tint="bg-tag-sky text-tag-sky-fg" />;
}

export function QueueEmptyArt() {
  return <Placeholder icon={Checks} tint="bg-tag-mint text-tag-mint-fg" />;
}

export function NoStatementArt() {
  return <Placeholder icon={FileArrowUp} tint="bg-tag-yellow text-tag-yellow-fg" />;
}
