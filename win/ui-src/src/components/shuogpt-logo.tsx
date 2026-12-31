/**
 * SHUOGPT brand mark.
 *
 * A bold rounded-square badge holding a high-contrast "S" monogram with a
 * translation dot. Optimised for legibility at 24–96px. Uses currentColor
 * for the glyph so it inherits foreground contrast in every theme; the
 * badge fill uses the primary token.
 */
export function ShuogptLogo({
  className,
  title = "SHUOGPT",
}: {
  className?: string;
  title?: string;
}) {
  return (
    <svg
      viewBox="0 0 48 48"
      className={className}
      role="img"
      aria-label={title}
      xmlns="http://www.w3.org/2000/svg"
    >
      {/* Badge */}
      <rect
        x="2"
        y="2"
        width="44"
        height="44"
        rx="12"
        fill="currentColor"
      />
      {/* S monogram — cut out via contrasting stroke */}
      <path
        d="M32 16c-2.4-2.6-6-3.4-9.2-2.2-3.2 1.2-4.6 4.2-3.2 6.8 1.2 2.2 3.8 2.8 7.4 3.6 3.6.8 6.2 1.6 7.4 3.8 1.4 2.8 0 5.8-3.4 7-3.4 1.2-7.2.2-9.6-2.4"
        fill="none"
        stroke="var(--color-primary-foreground, #fff)"
        strokeWidth="3.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Translation dot */}
      <circle
        cx="36"
        cy="14"
        r="2.2"
        fill="var(--color-primary-foreground, #fff)"
      />
    </svg>
  );
}
