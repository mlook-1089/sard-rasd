import { NextResponse } from 'next/server';
import { unstable_noStore as noStore } from 'next/cache';
import { eq, isNotNull } from 'drizzle-orm';
import { db } from '@/lib/db';
import { circles, students } from '@/lib/schema';
import { requireRole } from '@/lib/require';
import { randomToken } from '@/lib/auth';
import { digits, fetchRajhiFeed } from '@/lib/rajhi';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const MANARA = 'منارة';

async function manaraCircle(create: boolean) {
  const [c] = await db.select().from(circles).where(eq(circles.name, MANARA)).limit(1);
  if (c || !create) return c || null;
  const [made] = await db.insert(circles).values({ name: MANARA, linkToken: randomToken(28) }).returning();
  return made;
}

// GET: how many students sit in the «منارة» circle now.
export async function GET() {
  noStore();
  const g = await requireRole(['admin']);
  if (!g.ok) return g.res;
  const moved = await db.select({ id: students.id }).from(students).where(isNotNull(students.homeCircleId));
  return NextResponse.json({ moved: moved.length });
}

// POST { op: 'exam' | 'move' | 'return' }
//   exam   — refresh every student's shaded central-exam ajzaa from Nazem (via the circles site)
//   move   — move students tagged «منارة» into the «منارة» circle (and return any no longer tagged)
//   return — send everyone in «منارة» back to their own circle
export async function POST(req: Request) {
  noStore();
  const g = await requireRole(['admin']);
  if (!g.ok) return g.res;
  const b = (await req.json().catch(() => ({}))) as { op?: string };

  try {
    if (b.op === 'return') {
      const rows = await db.select({ id: students.id, home: students.homeCircleId }).from(students).where(isNotNull(students.homeCircleId));
      for (const r of rows) await db.update(students).set({ circleId: r.home, homeCircleId: null }).where(eq(students.id, r.id));
      return NextResponse.json({ ok: true, returned: rows.length });
    }

    const feed = await fetchRajhiFeed();
    const all = await db.select({ id: students.id, name: students.name, nid: students.nationalId, circleId: students.circleId, home: students.homeCircleId }).from(students);
    const byNid = new Map<string, (typeof all)[number]>();
    for (const s of all) { const n = digits(s.nid); if (n) byNid.set(n, s); }
    // Fallback for students with no national ID: an exact (normalized) name, if unique.
    const norm = (v: string) => String(v || '').replace(/[إأآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/s+/g, ' ').trim();
    const byName = new Map<string, (typeof all)[number] | null>();
    for (const s of all) { const k = norm(s.name); byName.set(k, byName.has(k) ? null : s); }

    if (b.op === 'exam') {
      let updated = 0;
      for (const [nid, juzs] of Object.entries(feed.exam || {})) {
        const s = byNid.get(digits(nid));
        if (!s) continue;
        const hizbs = Array.from(new Set(juzs.filter((j) => j >= 1 && j <= 30).flatMap((j) => [j * 2 - 1, j * 2]))).sort((a, c) => a - c);
        await db.update(students).set({ examHizbs: hizbs }).where(eq(students.id, s.id));
        updated++;
      }
      return NextResponse.json({ ok: true, date: feed.date, inNazem: Object.keys(feed.exam || {}).length, updated });
    }

    if (b.op === 'move') {
      if (!feed.tag) return NextResponse.json({ error: 'لا يوجد تصنيف «منارة» في موقع الحلقات' }, { status: 404 });
      const circle = await manaraCircle(true);
      const want = new Set<number>();
      const unmatched: string[] = [];
      for (const m of feed.manara || []) {
        const s = (m.nid ? byNid.get(digits(m.nid)) : undefined) || byName.get(norm(m.n)) || undefined;
        if (s) want.add(s.id); else unmatched.push(m.n);
      }
      let moved = 0, returned = 0;
      for (const s of all) {
        if (want.has(s.id) && s.circleId !== circle!.id) {
          await db.update(students).set({ homeCircleId: s.circleId, circleId: circle!.id }).where(eq(students.id, s.id));
          moved++;
        } else if (!want.has(s.id) && s.home != null && s.circleId === circle!.id) {
          await db.update(students).set({ circleId: s.home, homeCircleId: null }).where(eq(students.id, s.id));
          returned++;
        }
      }
      return NextResponse.json({ ok: true, tagged: (feed.manara || []).length, inCircle: want.size, moved, returned, unmatched });
    }

    return NextResponse.json({ error: 'عملية غير معروفة' }, { status: 400 });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || 'تعذّر الاتصال بموقع الحلقات' }, { status: 502 });
  }
}
