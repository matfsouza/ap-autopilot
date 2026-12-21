import type { IconProps } from "@/components/icons/icon";

const SPRITE = `${import.meta.env.BASE_URL}brand/icons.svg`;

/*
  The brand icons are traced ink outlines (filled paths on currentColor),
  served as one cached sprite from public/brand/icons.svg so they cost the
  JS bundle nothing. Each symbol is 24x24.
*/
export function brandIcon(name: string) {
  function Icon({ size = 16, ...props }: IconProps) {
    return (
      <svg
        viewBox="0 0 24 24"
        width={size}
        height={size}
        fill="currentColor"
        aria-hidden
        focusable="false"
        {...props}
      >
        <use href={`${SPRITE}#${name}`} />
      </svg>
    );
  }
  Icon.displayName = `BrandIcon(${name})`;
  return Icon;
}
