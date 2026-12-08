# تجهيز الهجرة السعودية — محلي فقط

تاريخ الجرد: 20 أكتوبر 2026. لا توجد أي أداة cutover أو تغيير DNS في هذه الحزمة. لا commit أو push أو تعديل على الإنتاج.

## الملفات

- `inventory.json` و`dependencies.json`: جرد تواصل النخبة من استعلامات قراءة فقط، دون سجلات العملاء أو الأسرار.
- `local-inventory.json`: أسماء المتغيرات ومواقع استخدامها، وجدولة GitHub، ومقارنة الوظائف المنشورة.
- `capacity.json` و`CAPACITY.md`: جرد إجمالي للمواقع الثلاثة وخيارات التكلفة.
- `Dockerfile` و`Dockerfile.dockerignore`: صورة Next.js مستقلة، متعددة المراحل، تعمل بمستخدم غير root، مع استبعاد أسرار الجهاز.
- `compose.app.yml`: تجربة تطبيق واحدة على loopback؛ ليس مورد نشر الإنتاج في Coolify.
- `compose.supabase.staging.yml`: طبقة عزل فوق Compose الرسمي المثبت في `supabase.lock.json`.
- `coolify.settings.json` و`COOLIFY.md`: إعدادات قابلة للمراجعة؛ JSON قائمة إعدادات وليست استيراداً آلياً لواجهة Coolify.
- `MIGRATION_PLAN.md`: النقل والتجارب وقطع الكتابة والرجوع.
- `cutover-gates.json`: جميع البوابات مغلقة. الملف سجل قبول وليس آلية تحمي خوادم خارج هذه الحزمة.

## ما تم تجهيزه فعلياً

نسخة Supabase الرسمية من `self-hosted/v0.8.3` مثبتة إلى commit `bc27d2661edd09a5d0b8d76ce33da6d4071a756e`. الملفات المجهزة موجودة في `.local/supabase`، والمصدر الرسمي في `.local/supabase-upstream`. تم توليد مفاتيح اختبار جديدة بواسطة سكربتات المشروع الرسمية، دون طباعتها أو نقل مفاتيح الإنتاج. لا تعاد توليد المفاتيح عند إعادة التشغيل.

Compose الرسمي الحالي يستخدم Envoy وPostgreSQL 17 افتراضياً؛ لم نستخدم شرح Kong أو PostgreSQL 15 القديم. صورة PG17 المثبتة مرشح للاختبار وليست شهادة اجتياز للتحديثات الأمنية؛ يجب مراجعة إصلاحات سبتمبر 2026 وتوافقها قبل اعتمادها للإنتاج.

الوظائف المنشورة الست نُسخت للقراءة والمقارنة فقط إلى `.local/deployed-functions`، ولم تثبت في Edge Runtime المستهدف. `workforce-notifications` وملفها المشترك غير موجودين بالمصدر المحلي؛ `daily-reminders` و`send-enhanced-email` مختلفتان عن النسخة المحلية بعد تجاهل فرق نهاية الملف. يجب حسم المصدر المعتمد قبل النقل.

## تحقق محلي دون تشغيل Docker

```powershell
node infra/saudi/scripts/test-environment.mjs
python infra/saudi/scripts/collect-local-inventory.py
python infra/saudi/scripts/validate-local.py --compose infra/saudi/.local/tools/docker-compose.exe
```

تم تنزيل Compose v5.6.0 المحمول من إصدار Docker الرسمي والتحقق من SHA256؛ لا يتضمن Docker Engine. الملف التنفيذي في `.local/tools` خارج Git. لا يمكن ادعاء نجاح تشغيل الحاويات أو استعادة البيانات من مجرد نجاح `compose config`.

على جهاز جديد، شغّل:

```bash
python3 infra/saudi/scripts/prepare-supabase.py --prepare-secrets
python3 infra/saudi/scripts/validate-local.py --compose /path/to/docker-compose
```

السكربت يرفض الكتابة فوق هدف موجود أو تدوير مفاتيحه. يتطلب Git، وPython 3، وNode، وshell، وOpenSSL؛ على Windows يستعمل Git Bash المتاح. `.local` وجميع ملفات `.env` والأسرار والنسخ مستثناة من Git. استثنيت `.local` أيضاً من فحص TypeScript حتى لا يفحص Deno ومصدر Supabase الرسمي داخل تطبيق Next.js.

## التشغيل التجريبي لاحقاً على السيرفر المعزول

1. ثبّت Docker Engine وCompose مدعومين على Ubuntu 24.04 LTS، ثم أعد التحقق.
2. من `.local/supabase` استعمل الملفات الثلاثة صراحة: `docker compose --env-file .env -f docker-compose.yml -f docker-compose.pg17.yml -f docker-compose.staging.yml up -d --wait`.
3. منافذ العرض محلية فقط: API/Studio على `127.0.0.1:18000` وصندوق البريد على `127.0.0.1:18025`؛ الوصول عبر SSH tunnel. Postgres غير منشور، وcron معطل، والوظائف غير مفعلة، والشبكة تمنع الخروج.
4. هذا الوضع اختبار مكونات معزول، وليس بيئة متكاملة للبريد والذكاء الاصطناعي. اتركه معزولاً حتى مراجعة الوظائف والأسرار والمستلمين والتكاملات، ثم اسمح فقط بالاتصالات الضرورية إلى خدمات الاختبار.
5. لا تضف `--profile edge-disabled` أثناء الاستعادة. لا تستخدم `run.sh reset` أو `down -v`.
6. جهز نطاق اختبار سعودي وTLS منفصلين قبل تجربة التطبيق عبر Coolify. لا تغير نطاقات الإنتاج. قيد Studio في الوكيل أيضاً، فبوابة Supabase تشارك مسار Studio مع API.
7. انسخ `.env.example` إلى `.env.app` وأدخل مفاتيح الهدف ونطاقاته. السكربت يرفض القيم التجريبية غير المكتملة ومشروع Supabase السحابي ومفاتيح الدفع الحية.

Compose التجريبي للتطبيق يحتاج API هدفاً متاحاً من الخادم والمتصفح، مثل نطاق اختبار HTTPS. ليس `localhost` داخل الحاوية عنوان قاعدة البيانات على المضيف. لا تفترض أن التشغيلين المنفصلين متصلان تلقائياً.

## المصادر

- https://supabase.com/docs/guides/self-hosting/docker
- https://supabase.com/docs/guides/self-hosting/restore-from-platform
- https://github.com/supabase/supabase/tree/bc27d2661edd09a5d0b8d76ce33da6d4071a756e/docker
- https://supabase.com/changelog/postgres-15-19-17-11-breaking-changes
- https://coolify.io/docs/applications/deployments/automatic-deployments
- https://coolify.io/docs/applications/configuration/health-checks
- وثائق Next.js المثبتة في `node_modules/next/dist/docs/01-app/02-guides/self-hosting.md` و`environment-variables.md` ومرجع `output.md`.
