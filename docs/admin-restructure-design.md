# إعادة هيكلة وتصميم لوحة إدارة تواصل النخبة — وثيقة التصميم

> تاريخ: 2026-12-09 · الفرع: `design/tawasol-saas-on-main` (من `origin/main`) · المستخدم: المالك وحده · الهوية: كحلي `#14366E` + ذهبي `#C9A961`، عربي RTL.

## 1) الهدف والنية
إعادة هيكلة **كاملة** لمنطقة `/admin` (43 صفحة): توحيد نظام التنقّل، تنظيم الصفحات في مساحات عمل تطابق عمل المالك اليومي، وتطبيق نظام تصميم SaaS موحّد (PageHeader + Card + DataTable + StatusPill + Toolbar + Icon + Skeleton + رموز globals) على كل صفحة. تقديمي بالأساس: لا تغيير في البيانات أو المنطق أو المسارات أو واجهات API إلا ما يلزم للهيكلة (توحيد التنقّل والحماية).

## 2) أهداف / لا-أهداف
- **أهداف:** تنقّل واحد متّسق؛ صفحة بهيكل ثابت (رأس + أدوات + محتوى)؛ أسطح صلبة للبيانات الكثيفة؛ حالات فارغة حقيقية (لا أصفار وهمية)؛ إزالة التكرار في التنقّل والتسعير؛ سطح مطوّر منفصل عن الإنتاج.
- **لا-أهداف:** تغيير منطق التسعير/الدفع/الحالات؛ تعديل مخطّط قاعدة البيانات؛ تغيير مسارات API أو الروابط العامة؛ إعادة كتابة منطق workforce (إعادة تصميم العرض فقط).

## 3) أبرز مشاكل البنية الحالية (مرجع)
1. نظاما تنقّل متضاربان: شريط جانبي شجري + «dock» أفقي خاص بـ workforce (تجاوز في `AdminAreaShell.tsx:19-23`).
2. 7 مسارات يتيمة خارج التنقّل (debug, email-tools, reminders, partner-sandbox, workforce/notifications, workforce/profile, workforce/profile/business-card).
3. الطلبات تظهر 3 بنود (requests / member-requests / inventor-store-requests) وهي نفس `AdminRequestsPage` باختلاف `scope`.
4. تسعير مبعثر: packages, categories (+المزايا), discounts, influencers (جداول تسعير)؛ «المزايا» تُحرَّر في مكانين.
5. مجموعة «المحتوى والنشر» تخلط إنشاء/تخطيط/تحليلات/جدولة/تكامل/فعالية واحدة.
6. تفاوت عمق/تسمية؛ 3 آليات حماية (admin role، workforceActor، فحص studio العميلي).

## 4) البنية الجديدة (IA) — نظام تنقّل واحد
شِل واحد (`AdminAreaShell` بلا تجاوز workforce) + شريط جانبي شجري واحد + مسار تنقّل (breadcrumb) في الترويسة. الأقسام:

1. **لوحة القيادة** — `/admin`
2. **الطلبات** (مجموعة) — `/admin/requests` (طابور موحّد بتبويبات: نشر/عضويات/مخترع، يدمج member-requests و inventor-store-requests كتبويبات)
3. **الأعضاء والعملاء** — `/admin/memberships` (الأعضاء) · `/admin/users` (المستخدمون)
4. **المحتوى** — `/admin/studio` (إنشاء) · `/admin/social` (الخطة اليومية) · `/admin/social/calendar` (التقويم) · `/admin/newsletter` (النشرة) · `/admin/integrations` (التوزيع للقنوات) · `/admin/social/inso-2026` (حملة — فرعية)
5. **النمو — First1Saudi** — `/admin/x-radar` · `/admin/x-insights` · `/showcase` (مجلة المبدعين)
6. **الكتالوج والتسعير** — `/admin/packages` · `/admin/categories` · `/admin/discounts` · `/admin/influencers` (المؤثرون والتسعير)
7. **الفريق** (workforce، مدموج في نفس الشريط) — `/admin/workforce` (الأداء) · `/sales` · `/tasks` · `/meetings` · `/employees` · `/people` · `/attendance` · `/payroll` · `/approvals` · `/knowledge` · (+ notifications/profile مُتاحة)
8. **المكتب الافتراضي** — `/admin/virtual-office`
9. **الإعدادات والأدوات** — `/admin/brand` · `/admin/site-content` · **أدوات المطوّر** (قسم فرعي): `/admin/debug` · `/admin/email-tools` · `/admin/reminders` · `/admin/partner-sandbox/[id]`

## 5) أنماط التصميم (موحّدة على كل صفحة)
- **هيكل الصفحة:** `PageHeader` (عنوان + وصف + إجراءات) ← `Toolbar` (بحث/فلاتر، اختياري) ← محتوى (`Card`/`DataTable`).
- **البيانات:** `DataTable` موحّد؛ الحالات بـ `StatusPill` (ألوان دلالية)؛ الأرقام مع تسمية فترتها ومعناها؛ وقت/روابط LTR.
- **الأسطح:** صلبة (`--surface`) للمناطق الكثيفة بدل الزجاج؛ خطوط فاصلة `--hairline`؛ زوايا/ظلال من المقاييس.
- **الحالات الفارغة:** `EmptyState` حقيقي، لا أصفار/بيانات وهمية.
- **الشِل:** ترويسة + شريط جانبي موحّد بالهوية الكحلي/الذهبي؛ breadcrumb؛ RTL.
- **الحماية:** تبقى الحُرّاس الحاليون (admin role في layout، workforceActor لبيانات الفريق) كما هي لأسباب أمنية؛ لا تُضعَّف. يُزال فقط dock workforce المكرّر.

## 6) المراحل (تغطّي كل الـ43 صفحة) — كل مرحلة تُدفَع لمراجعة بصرية
- **المرحلة أ — الأساس + القلب:** الشِل الموحّد + التنقّل الجديد + breadcrumb (إزالة تجاوز workforce و dock)؛ لوحة القيادة؛ طابور الطلبات الموحّد + تفاصيل الطلب.
- **المرحلة ب — المحتوى والنمو:** studio, social, social/calendar, newsletter, integrations, x-radar, x-insights, social/inso-2026, رابط showcase.
- **المرحلة ج — الكتالوج والأعضاء:** packages, categories, discounts, influencers, memberships, member-requests, users, inventor-store-requests (+[id]).
- **المرحلة د — الفريق (workforce):** workforce (الأداء), sales ([[...view]] + quotes/[id]), tasks (+[id]), meetings, employees (+[id]), people, attendance, payroll, approvals, knowledge, notifications, profile (+business-card).
- **المرحلة هـ — المكتب الافتراضي والإعدادات/الأدوات:** virtual-office, brand, site-content, debug, email-tools, reminders, partner-sandbox/[id].

## 7) التحقق
لكل مرحلة: `tsc` نظيف على الملفّات المعدّلة + اختبارات نظام التصميم (15/15)؛ ثم **فحص بصري من المالك** بعد الدفع (لا أملك دخول الإدارة). لا دمج/نشر إلا بموافقة المالك.

## 8) ما هو مبنيّ بالفعل
نظام التصميم (admin/ui + lib/admin + رموز globals + أساسيات ui) مُثبَّت على الفرع (كوميت `57db6366`)، 15/15 اختبار، فحص أنواع نظيف. هذه الوثيقة تحكم تبنّيه عبر الصفحات.

## 9) حصيلة التنفيذ (المراحل أ–هـ)
تمّت كل المراحل ودُفعت على `design/tawasol-saas-on-main`:
- **التنقّل** موحّد في 9 مساحات عمل، وطُويت منطقة «الفريق» (workforce) داخل الشريط الجانبي الواحد.
- **لوحة الألوان** مُوحّدة على رموز التصميم عبر **78 ملفًا** (كل صفحات الإدارة + مكوّنات admin/workforce/virtual-office): 1225 صنفًا قديمًا → 0.
- **ترويسة PageHeader** (عنوان + وصف + مسار تنقّل + إجراءات) على **18 صفحة**: لوحة القيادة، الطلبات (٣ نطاقات) + تفاصيل الطلب، الاستوديو، التقويم، النشرة، التوزيع، الفئات، الخصومات، المؤثرون، الباقات، المستخدمون، الأعضاء، الشعار، محتوى النموذج، التشخيص، أدوات الإيميل، التذكيرات.

### أحكام اتخذتُها (Rulings)
- **ترويسات مخصّصة أبقيتُها كما هي** مع توحيد الألوان فقط، لأن استبدالها بـPageHeader يضرّ بتصميمها المقصود: شاشة x-insights ذات البطل الداكن، وغرفة عمليات inso-2026، والمكتب الافتراضي (لوحة ثلاثية الأبعاد).
- **مكوّنات «الفريق» (workforce)** نالت توحيد الألوان والدمج الهيكلي في الشريط الجانبي، وأجّلتُ اعتماد PageHeader في داخلها لأنها لوحات تشغيلية كثيفة يلزمها **فحص بصري من المالك** قبل إعادة ترتيب ترويساتها — وهو فحص لا أملكه (الإدارة خلف تسجيل الدخول).
- صفحات member-requests و inventor-store-requests تلتقط PageHeader تلقائيًا عبر مكوّن `AdminRequestsPage` الموحّد.

**الحالة:** الفرع مدفوع وجاهز لفحص المالك البصري. لا دمج/نشر إلا بموافقته.
