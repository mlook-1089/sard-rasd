// ترقيم اللجان في الطباعة (الكشوف واللوحات) يمشي على ترتيبها هنا:
// أول لجنة تنقل للآخر، فتأخذ آخر رقم (١١)، والباقي ينزل رقم (٢ ← ١، ٣ ← ٢ …).
export function lastFirst<T>(committees: T[]): T[] {
  return committees.length > 1 ? [...committees.slice(1), committees[0]] : committees;
}
