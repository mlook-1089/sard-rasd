// «اللجنة الثالثة» → «لجنة 3». يرجع الاسم كما هو إن ما عرف رقمه.
const ORD: [RegExp, number][] = [
  [/الحادية عشر/, 11], [/الثانية عشر/, 12], [/الثالثة عشر/, 13], [/الرابعة عشر/, 14], [/الخامسة عشر/, 15],
  [/الأولى|الاولى/, 1], [/الثانية/, 2], [/الثالثة/, 3], [/الرابعة/, 4], [/الخامسة/, 5],
  [/السادسة/, 6], [/السابعة/, 7], [/الثامنة/, 8], [/التاسعة/, 9], [/العاشرة/, 10], [/العشرون|العشرين/, 20]
];

export function committeeNumber(name: string): number | null {
  const ar = name.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  const m = ar.match(/\d+/);
  if (m) return Number(m[0]);
  for (const [re, n] of ORD) if (re.test(ar)) return n;
  return null;
}

export function committeeShort(name: string): string {
  const n = committeeNumber(name);
  return n != null ? `لجنة ${n}` : name;
}
