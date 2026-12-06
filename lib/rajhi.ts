// Read-only feed from the circles site (rajhi.vercel.app):
//   exam    — ajzaa each student is registered for in Nazem for the next central exam
//   manara  — students tagged «منارة» in the circles site
// Students are keyed by national ID. Needs RAJHI_SARD_KEY (env or app_secrets); RAJHI_FEED_JSON may
// hold a canned feed for the test site.

export type RajhiFeed = {
  at: string;
  date: string | null;
  exam: Record<string, number[]>;
  manara: { n: string; nid: string | null }[];
  tag: string | null;
};

import { eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { appSecrets } from '@/lib/schema';

const URL_DEFAULT = 'https://rajhi.vercel.app/api/markazi?sard=1';

export const digits = (v: unknown) => String(v ?? '').replace(/\D/g, '');

export async function fetchRajhiFeed(): Promise<RajhiFeed> {
  if (process.env.RAJHI_FEED_JSON) return JSON.parse(process.env.RAJHI_FEED_JSON) as RajhiFeed;
  // Key from the env, or from the app_secrets table (no Vercel access needed).
  let key = process.env.RAJHI_SARD_KEY;
  if (!key) {
    const [row] = await db.select({ value: appSecrets.value }).from(appSecrets).where(eq(appSecrets.key, 'rajhi_sard_key')).limit(1);
    key = row?.value;
  }
  if (!key) throw new Error('مفتاح الربط بموقع الحلقات غير مضبوط');
  const res = await fetch(process.env.RAJHI_URL || URL_DEFAULT, {
    headers: { 'x-sard-key': key },
    cache: 'no-store',
    signal: AbortSignal.timeout(120_000)
  });
  if (!res.ok) throw new Error(`تعذّرت القراءة من موقع الحلقات (${res.status})`);
  return (await res.json()) as RajhiFeed;
}
