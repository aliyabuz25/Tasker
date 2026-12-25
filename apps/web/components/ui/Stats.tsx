"use client";

const TINTS = ["bg-peach text-peach-ink", "bg-mint text-mint-ink", "bg-sky text-sky-ink", "bg-lilac text-lilac-ink", "bg-butter text-butter-ink", "bg-rose text-rose-ink"];
const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toLocaleUpperCase("tr")).join("");
/** The same person has the same colour everywhere. */
const tint = (name: string) => TINTS[[...name].reduce((s, c) => (s * 31 + c.charCodeAt(0)) >>> 0, 7) % TINTS.length];

export const OnlineDot = ({ size = 8, className = "" }: { size?: number; className?: string }) => (
  <span aria-hidden="true" style={{ width: size, height: size }} className={`inline-block shrink-0 rounded-full bg-mint-deep ${className}`} />
);

/** Initials of people, overlapping; the full names are in the tooltip. */
export function PeopleStack({ names, max, size = 24, online }: { names: string[]; max: number; size?: number; /** in the order of the names */ online?: boolean[] }) {
  if (!names.length) return null;
  const box = { height: size, minWidth: size, fontSize: Math.round(size * 0.37) };
  return (
    <span className="isolate flex items-center" title={names.join(", ")} role="img" aria-label={names.join(", ")}>
      {names.slice(0, max).map((n, i) => (
        <span key={i} style={{ ...box, marginLeft: i ? -size * 0.2 : 0, zIndex: max - i }} className={`relative grid place-items-center rounded-full font-bold ring-2 ring-card ${tint(n)}`}>
          {initials(n)}
          {online?.[i] && <OnlineDot size={Math.max(9, Math.round(size * 0.28))} className="absolute -bottom-px -right-px ring-2 ring-card" />}
        </span>
      ))}
      {names.length > max && (
        <span style={{ ...box, marginLeft: -size * 0.2 }} className="relative grid place-items-center rounded-full bg-ink px-1 font-bold text-white ring-2 ring-card tabular">
          +{names.length - max}
        </span>
      )}
    </span>
  );
}
