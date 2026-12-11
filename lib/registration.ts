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

/** «اليوم آخر يوم» · «بقي يوم واحد» · «بقي ٣ أيام» … */
export function daysLeftLabel(days: number): string {
  if (days < 0) return 'انتهى الموعد';
  if (days === 0) return 'اليوم آخر يوم';
  if (days === 1) return 'بقي يوم واحد';
  if (days === 2) return 'بقي يومان';
  if (days <= 10) return `بقي ${days} أيام`;
  return `بقي ${days} يومًا`;
}

// ----- Numeric Hijri formats, same as the central exams site -----
function hijriParts(iso: string) {
  const d = new Date(`${iso}T12:00:00Z`);
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', {
      timeZone: 'Asia/Riyadh', year: 'numeric', month: 'numeric', day: 'numeric'
    }).formatToParts(d).map((x) => [x.type, x.value])
  );
  return { y: parseInt(p.year, 10), m: parseInt(p.month, 10), d: parseInt(p.day, 10) };
}

/** «1448/6/30» */
export function hijriSlash(iso: string): string {
  const p = hijriParts(iso);
  return `${p.y}/${p.m}/${p.d}`;
}

/** «6/27» (month/day) */
export function hijriMonthDay(iso: string): string {
  const p = hijriParts(iso);
  return `${p.m}/${p.d}`;
}

/** «الاثنين» */
export function weekdayAr(iso: string): string {
  return new Intl.DateTimeFormat('ar-SA', { timeZone: 'Asia/Riyadh', weekday: 'long' }).format(new Date(`${iso}T12:00:00Z`));
}

/** «اليوم» · «غدًا» · «بعد يومين» · «بعد ٥ أيام» */
export function whenLabel(days: number): string {
  if (days <= 0) return 'اليوم';
  if (days === 1) return 'غدًا';
  if (days === 2) return 'بعد يومين';
  return `بعد ${days}${days <= 10 ? ' أيام' : ' يومًا'}`;
}
