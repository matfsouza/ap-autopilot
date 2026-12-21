import type { SVGProps } from "react";

/*
  Icon paths are Phosphor Icons, regular weight (https://phosphoricons.com),
  MIT License, Copyright (c) 2020 Phosphor Icons. Only the regular paths are
  copied in: the npm package ships all six weights inside every icon, which
  the shell's bundle budget can't afford.
*/

export interface IconProps extends Omit<SVGProps<SVGSVGElement>, "children"> {
  size?: number;
}

export function createIcon(name: string, path: string) {
  function Icon({ size = 16, ...props }: IconProps) {
    return (
      <svg
        viewBox="0 0 256 256"
        width={size}
        height={size}
        fill="currentColor"
        aria-hidden
        focusable="false"
        {...props}
      >
        <path d={path} />
      </svg>
    );
  }
  Icon.displayName = name;
  return Icon;
}
