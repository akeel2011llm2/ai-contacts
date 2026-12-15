export function BrandMark({ className = 'brand__logo' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 28 28" aria-hidden="true">
      <rect x="2" y="9" width="12" height="12" rx="2.5" fill="var(--sand)" stroke="var(--ink)" strokeWidth="1.6" />
      <rect x="14" y="3" width="12" height="12" rx="2.5" fill="var(--accent)" stroke="var(--ink)" strokeWidth="1.6" />
      <rect x="11" y="15" width="11" height="10" rx="2.5" fill="var(--violet)" stroke="var(--ink)" strokeWidth="1.6" />
    </svg>
  );
}
