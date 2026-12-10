import { NextResponse, type NextRequest } from 'next/server';
import { SignJWT, jwtVerify } from 'jose';

// الدخول يبقى دايم: أي زيارة بعد يوم من آخر تجديد تمدد الجلسة سنة كاملة،
// ومن فتح الصفحة الرئيسية وهو داخل يروح لبوابته مباشرة بدل شاشة الدخول
const COOKIE = 'sard_session';
const YEAR = 60 * 60 * 24 * 365;
const RENEW_AFTER = 60 * 60 * 24;
const HOME: Record<string, string> = { admin: '/admin', supervisor: '/supervisor', reciter: '/reciter' };

export async function middleware(req: NextRequest) {
  const token = req.cookies.get(COOKIE)?.value;
  const s = process.env.SESSION_SECRET;
  if (!token || !s || s.length < 16) return NextResponse.next();
  const key = new TextEncoder().encode(s);

  let payload: Record<string, any>;
  try {
    payload = (await jwtVerify(token, key)).payload as Record<string, any>;
  } catch {
    return NextResponse.next();
  }

  const home = req.nextUrl.pathname === '/' ? HOME[payload.role] : undefined;
  const res = home ? NextResponse.redirect(new URL(home, req.url)) : NextResponse.next();

  const now = Math.floor(Date.now() / 1000);
  if (!payload.iat || now - payload.iat > RENEW_AFTER) {
    const { iat, exp, ...session } = payload;
    const fresh = await new SignJWT(session)
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuedAt()
      .setExpirationTime('365d')
      .sign(key);
    res.cookies.set(COOKIE, fresh, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: YEAR
    });
  }
  return res;
}

export const config = {
  // الصفحات فقط، بدون الملفات الثابتة وطلبات النبض المتكررة
  matcher: ['/((?!_next/|api/|fonts/|mushaf/|.*\\.(?:png|jpg|svg|ico|woff2?|ttf|json|webmanifest)$).*)']
};
