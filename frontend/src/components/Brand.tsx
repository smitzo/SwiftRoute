export function BrandMark({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 22 22" aria-hidden="true">
      <rect
        x="1"
        y="1"
        width="20"
        height="20"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <path d="M5 15 L9 7 L13 13 L17 6" fill="none" stroke="var(--accent)" strokeWidth="2" />
    </svg>
  );
}

// `light` is accepted for older callers; the single light theme no longer needs it.
export default function Brand(_props: { light?: boolean }) {
  return (
    <a className="brand" href="/" aria-label="SwiftRoute home">
      <BrandMark />
      SwiftRoute
    </a>
  );
}
