'use client';
import { usePathname } from 'next/navigation';

export default function ActiveProgramBannerClient({
  variant,
  compact = false,
  title,
  children
}: {
  variant: 'brand' | 'bad';
  compact?: boolean;
  title?: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname() || '';
  // The reciter is focused on the mushaf — no top banner there.
  if (pathname.includes('/mushaf-preview')) return null;
  if (compact) {
    return (
      <a href="/admin/programs" className={`apb-chip ${variant}`} title={title} aria-label={title}>
        {children}
      </a>
    );
  }
  // على الجوال يظهر بدلها شارة صغيرة في الرأس
  return <div className={`u-note ${variant} apb-full`}>{children}</div>;
}
