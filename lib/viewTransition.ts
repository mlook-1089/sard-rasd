'use client';
import { flushSync } from 'react-dom';

// انتقال متداخل: الشاشة القديمة تذوب والجديدة تظهر مكانها في نفس اللحظة
// (بدل اختفاء مفاجئ ثم ظهور من فراغ). المتصفحات اللي ما تدعمه تبدّل عادي.
export function canViewTransition(): boolean {
  if (typeof document === 'undefined') return false;
  if (!(document as any).startViewTransition) return false;
  try { if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false; } catch {}
  return true;
}

/** تغيير حالة داخل نفس الصفحة (مثل فتح سجل طالب) بانتقال متداخل. */
export function withViewTransition(update: () => void) {
  if (!canViewTransition()) { update(); return; }
  const t = (document as any).startViewTransition(() => { flushSync(update); });
  t?.ready?.catch?.(() => {});
  t?.finished?.catch?.(() => {});
}
