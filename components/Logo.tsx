import { BRAND } from "@/lib/brand";

/** Placeholder logo: a game tile with the brand's mark, plus the wordmark. Swap freely once the name is final. */
export default function Logo({ size = 30 }: { size?: number }) {
  return (
    <span className="logo">
      <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
        <rect x="1" y="3" width="30" height="28" rx="8" fill="var(--accent-edge)" />
        <rect x="1" y="1" width="30" height="27" rx="8" fill="var(--accent)" />
        <text x="16" y="21" textAnchor="middle" fontSize="18" fontWeight="800" fill="var(--ink)" fontFamily="var(--font-game), system-ui, sans-serif">
          {BRAND.mark}
        </text>
      </svg>
      <span className="logo-word">{BRAND.name}</span>
    </span>
  );
}
