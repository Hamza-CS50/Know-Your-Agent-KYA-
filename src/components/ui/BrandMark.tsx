export function BrandMark({ size = 22 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect x="2" y="2" width="20" height="20" rx="4" stroke="#ECEEF2" strokeWidth="1.5" />
      <path d="M8 7V17" stroke="#ECEEF2" strokeWidth="1.75" strokeLinecap="square" />
      <path d="M16 7L10 12L16 17" stroke="#4E82F0" strokeWidth="1.75" strokeLinecap="square" strokeLinejoin="miter" />
      <rect x="16" y="10.75" width="2.5" height="2.5" fill="#2FBE7A" />
    </svg>
  );
}
