// Teacher-registration deadline helpers.
//
// The deadline is stored on the active program as a Riyadh calendar date
// (YYYY-MM-DD): teachers may edit ajzaa through the whole of that day, and the
// portal locks from the following day.

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isValidDeadline(value: unknown): value is string {
  if (typeof value !== 'string' || !DATE_RE.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/** Today's date in Riyadh as YYYY-MM-DD. */
export function riyadhToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Riyadh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(now);
}

/** Whole days from today (Riyadh) until the deadline; negative once passed. */
export function daysUntil(deadline: string, now: Date = new Date()): number {
  const a = Date.parse(`${riyadhToday(now)}T00:00:00Z`);
  const b = Date.parse(`${deadline}T00:00:00Z`);
  return Math.round((b - a) / 86_400_000);
}

export function isRegistrationClosed(deadline: string | null | undefined, now: Date = new Date()): boolean {
  if (!deadline || !isValidDeadline(deadline)) return false;
  return daysUntil(deadline, now) < 0;
}

/** «الخميس ١٢ جمادى الآخرة» — Hijri, with weekday. */
export function formatDeadline(deadline: string): string {
  const d = new Date(`${deadline}T12:00:00Z`);
  return new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura', {
    timeZone: 'Asia/Riyadh',
    weekday: 'long',
    day: 'numeric',
    month: 'long'
  }).format(d);
}

/** «اليوم آخر يوم» · «باقي يوم» · «باقي ٣ أيام» … */
export function daysLeftLabel(days: number): string {
  if (days < 0) return 'انتهى الموعد';
  if (days === 0) return 'اليوم آخر يوم';
  if (days === 1) return 'باقي يوم';
  if (days === 2) return 'باقي يومان';
  if (days <= 10) return `باقي ${days} أيام`;
  return `باقي ${days} يومًا`;
}
