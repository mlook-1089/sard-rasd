import { sql } from 'drizzle-orm';
import { db } from '@/lib/db';

// supervisors.sort_order holds the order the admin arranged on the users page.
// It is deliberately left out of lib/schema.ts, so login and every other supervisor query never
// depend on it, and it is added here on first use, so a deploy needs no manual migration.
let ready: Promise<unknown> | null = null;

export function ensureSortOrderColumn(): Promise<unknown> {
  if (!ready) {
    ready = db.execute(sql`ALTER TABLE supervisors ADD COLUMN IF NOT EXISTS sort_order INTEGER`)
      .catch((e) => { ready = null; throw e; });
  }
  return ready;
}
