# تسليم المشروع — دليل البدء للزميل

أهلاً! هذا المشروع هو **منصة رصد — برنامج السرد** على https://sard-rasd.vercel.app
اقرأ هذا الملف أولاً، ثم [CLAUDE.md](./CLAUDE.md) للتفاصيل الكاملة.

---

## 1) ما طلبه منك صاحب المشروع

ثلاث قيم أُرسلت لك في قناة آمنة (ليست على GitHub):

| القيمة | أين تُستعمل |
|---|---|
| `DATABASE_URL` | في `.env.local` فقط |
| `SESSION_SECRET` | في `.env.local` فقط — **لا تولّد غيرها** |
| `VERCEL_TOKEN` | fallback فقط (النشر يتم تلقائياً عبر GitHub) |

كما أضافك Collaborator على: https://github.com/mlook-1089/sard-rasd

---

## 2) أول تشغيل محلي (مرة واحدة)

```powershell
# 1) انسخ المشروع
git clone https://github.com/mlook-1089/sard-rasd.git
cd sard-rasd

# 2) ثبّت الاعتماديات
npm install

# 3) أنشئ ملف .env.local بيدك (نسخة من .env.example)
#    ثم ضع فيه القيمتين اللتين أُرسلتا لك:
#    DATABASE_URL=postgresql://...
#    SESSION_SECRET=<القيمة التي أُرسلت — لا تغيّرها>

# 4) شغّل التطبيق محلياً
npm run dev
```

افتح http://localhost:3000 — تدخل بكلمة مرور المدير الحالية (يعطيك إياها صاحب المشروع).

> ملاحظة: `.env.local` **لا يُرفع إلى git** (محمي في `.gitignore`).

---

## 3) دورة عمل التعديل والنشر (المعتادة)

النشر **تلقائي** عبر GitHub — لا تحتاج `vercel deploy` يدوياً.

```powershell
# 1) أنشئ فرع جديد لكل تعديل
git checkout -b my-change

# 2) عدّل في Claude Code، ثم:
git add .
git commit -m "وصف واضح للتعديل"
git push -u origin my-change

# 3) افتح Pull Request على GitHub
#    Vercel سيُنشئ Preview Deployment ويضع رابطه في PR تلقائياً

# 4) صاحب المشروع يراجع ويدمج → النشر للإنتاج تلقائي خلال دقيقتين
```

---

## 4) إذا عدّلت قاعدة البيانات

إذا غيّرت `lib/schema.ts` شغّل migrate على جهازك **قبل الـ push**:

```powershell
npm run db:migrate
```

(Vercel لا يشغّل migrations تلقائياً.)

---

## 5) فخاخ لازم تعرفها

1. **لا تستخدم `vercel login`** — يفشل بسبب حرف غير ASCII في اسم جهاز صاحب المشروع. استخدم `--token` إذا اضطررت للنشر اليدوي.
2. **لا تولّد SESSION_SECRET جديداً** — سيُلغي كل الجلسات النشطة لكل المستخدمين.
3. **لا تنقل المشروع لمجلد اسمه عربي** — Vercel CLI سينكسر.
4. **تحقق من عملك في Preview Deployment** قبل أن تطلب الدمج.

---

## 6) إذا احتجت نشراً يدوياً (نادر)

فقط إذا تعطّل GitHub auto-deploy:

```powershell
$env:VERCEL_TOKEN="<التوكن الذي أُرسل لك>"
$env:NODE_OPTIONS="--require ./shim-hostname.js"
npx vercel@latest deploy --prod --yes --token=$env:VERCEL_TOKEN
```

---

## 7) أسئلة شائعة

- **كيف أختبر الدخول بعد النشر؟**
  ```powershell
  curl -s -X POST https://sard-rasd.vercel.app/api/login `
    -H "content-type: application/json" `
    -d '{\"password\":\"admin123\"}' -i | Select-Object -First 5
  ```
  يجب أن ترى `HTTP/1.1 200 OK` مع `Set-Cookie: sard_session=...`.

- **فشل البناء على Vercel؟** افتح الـ PR على GitHub وانظر Checks، أو لوحة Vercel.

- **صفحة غير متوقعة أو خطأ 500؟** راجع جدول «استكشاف الأخطاء الشائعة» في [CLAUDE.md](./CLAUDE.md).

---

## 8) عند انتهاء مهمتك

أعلم صاحب المشروع ليُلغي الـ Vercel Token الذي أعطاك إياه من:
https://vercel.com/account/tokens
