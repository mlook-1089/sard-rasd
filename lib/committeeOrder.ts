import { committeeNumber } from './committeeLabel';

// ترتيب اللجان في كل الموقع (القوائم والكشوف واللوحات) حسب الرقم اللي في اسمها
// (لجنة ١، ٢ … ١١)، ثم حسب الإضافة. اللجان اللي ما في اسمها رقم تجي آخر شيء.
export function sortCommittees<T extends { id: number; name: string }>(committees: T[]): T[] {
  const key = (c: T) => committeeNumber(c.name) ?? Number.MAX_SAFE_INTEGER;
  return [...committees].sort((a, b) => key(a) - key(b) || a.id - b.id);
}
