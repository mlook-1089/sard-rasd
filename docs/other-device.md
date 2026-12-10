# الشغل من جهاز ثاني (لكلاود على اللابتوب)

عمر يكمل الشغل من جهاز ثاني. لا تطلب منه خطوات كثيرة، سوّها أنت:

## التجهيز (مرة وحدة)
1. انسخ المشروع لمسار **إنجليزي** (Vercel CLI يخرب مع المسارات العربية):
   `git clone https://github.com/mlook-1089/sard-rasd.git C:\dev\sard-rasd`
   ثم `git checkout <آخر فرع شغال عليه>` (اسأل `git branch -r` — آخر فرع: `ui/mushaf-no-jump`).
2. ملفات الأسرار مو في git، وتنجاب من Vercel بعد خطوة 5 (بدون فلاشة):
   `npx vercel@latest env pull .env.test --environment=production --yes` (قاعدة التجربة، وهي اللي نشتغل عليها).
   `.env.local` (قاعدة الإنتاج) ما يلزم إلا لترحيل الإنتاج إذا تغيّر schema؛ وقتها اطلبه من عمر.
3. `npm install`
4. أنشئ `.claude/launch.json` بإعداد التجربة المحلي (لا تشغّل `npm run dev` أبدًا: يستخدم قاعدة الإنتاج):
   ```json
   { "version": "0.0.1", "configurations": [
     { "name": "sard-dev-test", "runtimeExecutable": "node",
       "runtimeArgs": ["--env-file=.env.test", "node_modules/next/dist/bin/next", "dev", "-p", "3001"], "port": 3001 } ] }
   ```
5. ربط موقع التجربة (sard-rasd-test.vercel.app تحت حساب عمر `omar-a43f`):
   `npx vercel@latest login` ثم `npx vercel@latest link --yes --project sard-rasd-test --scope omar-a43f`
   (إذا اسم الجهاز عربي: `$env:NODE_OPTIONS="--require ./shim-hostname.js"` قبل أي أمر vercel.)

## دورة الشغل
- عدّل ← جرّب محليًا على 3001 ← ارفع لموقع التجربة:
  `npx vercel@latest deploy --prod --yes --scope omar-a43f`
- عمر يجرب على sard-rasd-test.vercel.app، وإذا قال «ارفع للإنتاج»: `git push` للفرع ← PR على GitHub ← دمج (Vercel ينشر main للإنتاج تلقائيًا).
- أي تغيير في `lib/schema.ts`: شغّل `npx tsx --env-file=.env.test scripts/migrate.ts` للتجربة، و`npm run db:migrate` للإنتاج **قبل** الدمج.
- لا ترفع `tsconfig.tsbuildinfo` ولا `.claude/launch.json` ولا ملفات `.env`.

## أسلوب عمر
ردود عربية مختصرة، تصميم للجوال أولًا، بلا كبسولات (pills)، ولا أزرار عائمة إلا للضرورة.
