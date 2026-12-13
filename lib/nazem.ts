/**
 * عميل بسيط للتفاعل مع واجهة ناظم (nazem-plus.com).
 * يدير CSRF + ملفات تعريف الجلسة + POST جلسات السرد.
 *
 * ملاحظة حرجة: ناظم يستعمل Laravel Sanctum + XSRF مزدوج (cookie + header).
 * 1) GET /api/csrf-cookie  → يضع XSRF-TOKEN كـ cookie (URL-encoded).
 * 2) نفك ترميز ذلك ونرسله في الهيدر x-xsrf-token، مع إبقاء الـ cookie نفسه.
 * 3) POST /api/login يضع cookies الجلسة (laravel_session + remember_web_*).
 * 4) كل الطلبات التالية تحتاج كل الـ cookies + XSRF-TOKEN جديد في الهيدر.
 */

const ORIGIN = 'https://api.nazem-plus.com';
const REFERER = 'https://nazem-plus.com/';

export type CookieJar = Map<string, string>;

export function newJar(): CookieJar {
  return new Map();
}

function parseSetCookie(header: string): Array<[string, string]> {
  // ملاحظة: node fetch يجمع كل Set-Cookie في header واحد مفصول بفواصل،
  // لكن قيم الكوكيز قد تحتوي فاصلات في Expires. نفصل عند `,` التي تسبق مباشرةً token=.
  const parts: string[] = [];
  let current = '';
  let depth = 0;
  for (let i = 0; i < header.length; i++) {
    const ch = header[i];
    if (ch === ',' && depth === 0) {
      // تحقق أن ما بعده token=
      const rest = header.slice(i + 1).trimStart();
      if (/^[A-Za-z0-9_\-!#$%&'*+.^`|~]+=/.test(rest)) {
        parts.push(current);
        current = '';
        continue;
      }
    }
    current += ch;
  }
  if (current) parts.push(current);

  const result: Array<[string, string]> = [];
  for (const raw of parts) {
    const nameValue = raw.split(';')[0];
    const eq = nameValue.indexOf('=');
    if (eq <= 0) continue;
    const name = nameValue.slice(0, eq).trim();
    const value = nameValue.slice(eq + 1).trim();
    result.push([name, value]);
  }
  return result;
}

function updateJar(jar: CookieJar, res: Response) {
  // تجميع كل قيم Set-Cookie
  const anyRes = res as unknown as { headers: Headers & { getSetCookie?: () => string[] } };
  const list: string[] = typeof anyRes.headers.getSetCookie === 'function'
    ? anyRes.headers.getSetCookie()
    : (res.headers.get('set-cookie') ? [res.headers.get('set-cookie') as string] : []);
  for (const raw of list) {
    for (const [name, value] of parseSetCookie(raw)) {
      jar.set(name, value);
    }
  }
}

function cookieHeader(jar: CookieJar): string {
  const parts: string[] = [];
  for (const [k, v] of jar) parts.push(`${k}=${v}`);
  return parts.join('; ');
}

function xsrfHeader(jar: CookieJar): string {
  const raw = jar.get('XSRF-TOKEN');
  if (!raw) return '';
  try { return decodeURIComponent(raw); } catch { return raw; }
}

async function apiFetch(jar: CookieJar, path: string, init?: RequestInit): Promise<Response> {
  const headers: Record<string, string> = {
    'accept': 'application/json, text/plain, */*',
    'origin': 'https://nazem-plus.com',
    'referer': REFERER,
    'x-requested-with': 'XMLHttpRequest',
    'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) sard-rasd-nazem-uploader'
  };
  const xsrf = xsrfHeader(jar);
  if (xsrf) headers['x-xsrf-token'] = xsrf;
  const cookie = cookieHeader(jar);
  if (cookie) headers['cookie'] = cookie;
  if (init?.headers) Object.assign(headers, init.headers as Record<string, string>);

  const res = await fetch(`${ORIGIN}${path}`, {
    ...init,
    headers,
    redirect: 'manual'
  });
  updateJar(jar, res);
  return res;
}

/** جلب CSRF cookie (مطلوب قبل كل تسجيل دخول) */
export async function fetchCsrf(jar: CookieJar): Promise<void> {
  const res = await apiFetch(jar, '/api/csrf-cookie', { method: 'GET' });
  if (res.status !== 204 && res.status !== 200) {
    throw new Error(`فشل جلب CSRF (HTTP ${res.status})`);
  }
  if (!jar.get('XSRF-TOKEN')) {
    throw new Error('ناظم لم يضع XSRF-TOKEN cookie');
  }
}

/** تسجيل الدخول — يرفع استثناء عند الفشل */
export async function login(jar: CookieJar, username: string, password: string): Promise<void> {
  await fetchCsrf(jar);
  const res = await apiFetch(jar, '/api/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username, password, remember: true })
  });
  const text = await res.text();
  if (res.status !== 200) {
    throw new Error(`فشل تسجيل الدخول إلى ناظم (HTTP ${res.status}): ${text.slice(0, 200)}`);
  }
  try {
    const data = JSON.parse(text);
    if (data?.two_factor) {
      throw new Error('هذا الحساب يتطلب تحقق ثنائي (2FA) — غير مدعوم في الرفع التلقائي');
    }
  } catch (e) {
    // لو الرد ليس JSON فقد يكون نجاح
    if (e instanceof Error && e.message.includes('تحقق ثنائي')) throw e;
  }
}

export type NazemCompany = { id: number; name: string };
export type NazemReader = { id: number; name: string; company_id?: number; company_name?: string; phone?: string };
export type NazemStudent = {
  id: number;
  full_name: string;
  first_name?: string;
  last_name?: string;
  company_name?: string;
  class_name?: string;
  getStudentCurrentRank?: {
    rank_number: number;
    faces: number;
    rank_name: string;
    units_count: number;
    date: string;
    grade: number;
  };
};

export async function getCompanies(jar: CookieJar): Promise<NazemCompany[]> {
  const res = await apiFetch(jar, '/api/companies/select', { method: 'GET' });
  if (res.status !== 200) throw new Error(`companies/select HTTP ${res.status}`);
  const data = await res.json();
  return (data?.data || []) as NazemCompany[];
}

export async function getCompanyStudents(jar: CookieJar, companyId: number): Promise<NazemStudent[]> {
  const res = await apiFetch(jar, `/api/companies/${companyId}/select-students`, { method: 'GET' });
  if (res.status !== 200) throw new Error(`select-students HTTP ${res.status}`);
  const data = await res.json();
  return (data?.data || []) as NazemStudent[];
}

export async function getCompanyReaders(jar: CookieJar, companyId: number): Promise<NazemReader[]> {
  const res = await apiFetch(jar, `/api/companies/${companyId}/readers`, { method: 'GET' });
  if (res.status !== 200) throw new Error(`readers HTTP ${res.status}`);
  const data = await res.json();
  return (data?.data || []) as NazemReader[];
}

/**
 * رفع جلسة واحدة إلى ناظم.
 * النموذج في ناظم: units = {"<seq>": <0|1>} حيث seq رقم تسلسلي داخل الجلسة (1..N)
 * وقيمة 1 = نجاح، 0 = رسوب. ناظم يحدد الحزب تلقائياً بناء على تقدم الطالب.
 * نرسل وحدة واحدة فقط في كل جلسة من عندنا، فنستخدم {"1": passed?1:0}.
 */
export async function postSession(
  jar: CookieJar,
  studentId: number,
  readerId: number,
  passed: boolean
): Promise<{ ok: true } | { ok: false; error: string; status: number }> {
  const boundary = '----sardRasdBoundary' + Math.random().toString(36).slice(2);
  const unitsJson = JSON.stringify({ '1': passed ? 1 : 0 });
  const body =
    `--${boundary}\r\nContent-Disposition: form-data; name="student_id"\r\n\r\n${studentId}\r\n` +
    `--${boundary}\r\nContent-Disposition: form-data; name="reader_id"\r\n\r\n${readerId}\r\n` +
    `--${boundary}\r\nContent-Disposition: form-data; name="units"\r\n\r\n${unitsJson}\r\n` +
    `--${boundary}--\r\n`;

  const res = await apiFetch(jar, '/api/exams/activityday_post', {
    method: 'POST',
    headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
    body
  });
  const text = await res.text();
  if (res.status !== 200 && res.status !== 201) {
    return { ok: false, error: text.slice(0, 300) || `HTTP ${res.status}`, status: res.status };
  }
  try {
    const data = JSON.parse(text);
    if (data?.status === 1) return { ok: true };
    return { ok: false, error: data?.message || text.slice(0, 300), status: res.status };
  } catch {
    return { ok: false, error: text.slice(0, 300), status: res.status };
  }
}

/** تطبيع اسم عربي للمقارنة (إزالة التشكيل، توحيد الألف، لصق المسافات) */
export function normalizeArabic(s: string): string {
  return (s || '')
    .replace(/[ً-ٰٟ]/g, '')   // التشكيل
    .replace(/[إأآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[^؀-ۿA-Za-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}
