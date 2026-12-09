// Shown instantly on navigation while the next page loads (used by loading.tsx).
export default function PageLoading() {
  return (
    <div className="u-page pg-load" aria-busy="true" aria-label="جاري التحميل">
      <style dangerouslySetInnerHTML={{ __html: `
        .pg-load { display: grid; gap: 12px; animation: pgIn .2s ease both; }
        @keyframes pgIn { from { opacity: 0; } to { opacity: 1; } }
        .pg-load i { display: block; border-radius: 14px; background: linear-gradient(90deg, var(--card2) 0%, var(--line) 50%, var(--card2) 100%); background-size: 200% 100%; animation: pgSh 1.2s ease-in-out infinite; }
        @keyframes pgSh { from { background-position: 100% 0; } to { background-position: -100% 0; } }
        @media (prefers-reduced-motion: reduce) { .pg-load, .pg-load i { animation: none; } }
      ` }} />
      <i style={{ height: 86 }} />
      <i style={{ height: 54 }} />
      <i style={{ height: 220 }} />
    </div>
  );
}
