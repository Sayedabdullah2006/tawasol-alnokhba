-- Local SQLite directory. Public company facts only, reviewed 2026-11-27.
-- A careers page is a discovery channel. Each record starts as a prospect.
BEGIN;

CREATE TABLE IF NOT EXISTS employer_directory (
    employer_key TEXT PRIMARY KEY,
    name_ar TEXT NOT NULL,
    name_en TEXT NOT NULL,
    sector_ar TEXT NOT NULL,
    exchange_symbol TEXT UNIQUE,
    commercial_registration TEXT UNIQUE,
    national_unified_number TEXT UNIQUE,
    size_indicator TEXT NOT NULL CHECK (size_indicator IN ('large_by_revenue', 'needs_review')),
    annual_revenue_sar INTEGER CHECK (annual_revenue_sar >= 0),
    revenue_year INTEGER,
    revenue_source_url TEXT,
    reported_employee_count_min INTEGER CHECK (reported_employee_count_min > 0),
    employee_count_period TEXT,
    employee_count_source_url TEXT,
    size_note_ar TEXT NOT NULL,
    identity_source_url TEXT NOT NULL,
    careers_url TEXT,
    reviewed_on TEXT NOT NULL,
    referral_status TEXT NOT NULL DEFAULT 'prospect' CHECK (referral_status IN ('prospect', 'verified_recipient')),
    CHECK ((annual_revenue_sar IS NULL AND revenue_year IS NULL AND revenue_source_url IS NULL)
        OR (annual_revenue_sar IS NOT NULL AND revenue_year IS NOT NULL AND revenue_source_url IS NOT NULL)),
    CHECK ((reported_employee_count_min IS NULL AND employee_count_period IS NULL AND employee_count_source_url IS NULL)
        OR (reported_employee_count_min IS NOT NULL AND employee_count_period IS NOT NULL AND employee_count_source_url IS NOT NULL)),
    CHECK (size_indicator <> 'large_by_revenue' OR (annual_revenue_sar IS NOT NULL AND annual_revenue_sar > 200000000))
);

INSERT INTO employer_directory (
    employer_key, name_ar, name_en, sector_ar, exchange_symbol, commercial_registration,
    size_indicator, annual_revenue_sar, revenue_year, revenue_source_url,
    reported_employee_count_min, employee_count_period, employee_count_source_url,
    size_note_ar, identity_source_url, careers_url, reviewed_on
) VALUES
    ('aramco', 'شركة الزيت العربية السعودية', 'Saudi Arabian Oil Company', 'الطاقة', '2222', NULL,
     'large_by_revenue', 1559342000000, 2025, 'https://www.aramco.com/-/media/publications/corporate-reports/reports-and-presentations/2025/fy/saudi-aramco-ara-2025-english.pdf',
     NULL, NULL, NULL,
     'الإيرادات الخارجية الموحدة، إيضاح 24. دليل حجم للمجموعة.', 'https://www.aramco.com/en/investors/reports-and-presentations', 'https://www.aramco.com/en/careers', '2026-11-27'),
    ('sabic', 'الشركة السعودية للصناعات الأساسية', 'Saudi Basic Industries Corporation', 'البتروكيماويات', '2010', NULL,
     'large_by_revenue', 116530000000, 2025, 'https://www.sabic.com/en/reports/integrated-report-2025/business-performance/financial-review',
     NULL, NULL, NULL,
     'إيرادات المجموعة من العمليات المستمرة، وفق الرقم المدور في التقرير.', 'https://www.sabic.com/en/Images/EARNINGS%20RELEASE%202025_tcm1010-49420.pdf', 'https://www.sabic.com/en/careers', '2026-11-27'),
    ('stc', 'شركة الاتصالات السعودية', 'Saudi Telecom Company', 'الاتصالات', '7010', NULL,
     'large_by_revenue', 77819000000, 2025, 'https://www.saudiexchange.sa/Resources/fsPdf/15551_480_2026-02-17_10-12-10_en.pdf',
     NULL, NULL, NULL,
     'إيرادات المجموعة، وفق الرقم المعلن بملايين الريالات.', 'https://www.saudiexchange.sa/wps/portal/saudiexchange/newsandreports/issuer-news/issuer-announcements/issuer-announcements-details/?anCat=1&anId=93192&cs=7010&locale=en', 'https://careers.stc.com.sa/?favouritLang=en', '2026-11-27'),
    ('almarai', 'شركة المراعي', 'Almarai Company', 'الأغذية والمشروبات', '2280', NULL,
     'large_by_revenue', 22064876000, 2025, 'https://annualreport.almarai.com/financial-statements/consolidated-statement-of-profit-or-loss/',
     NULL, NULL, NULL,
     'إيرادات المجموعة الموحدة.', 'https://www.saudiexchange.sa/Resources/Reports-v2/SBLReport_en.html', 'https://www.almarai.com/en/careers/', '2026-11-27'),
    ('elm', 'شركة عِلم', 'Elm Company', 'تقنية المعلومات', '7203', NULL,
     'large_by_revenue', 9464884988, 2025, 'https://elm.sa/en/investor-relations/financial-information/FinancialStatements/ELM%20YE25%20FS-EN%20Version%20-%20Signed.pdf',
     NULL, NULL, NULL,
     'إيرادات المجموعة الموحدة.', 'https://www.saudiexchange.sa/Resources/Reports-v2/Yearly_en.html', 'https://career.elm.sa/elm/?locale=ar_SA', '2026-11-27'),
    ('kdl', 'شركة خالد ظافر وإخوانه للخدمات اللوجستية', 'Khaled Dhafer and Brothers Logistics Services Company', 'الخدمات اللوجستية', '9653', '1010030043',
     'needs_review', 67840000, 2025, 'https://www.saudiexchange.sa/Resources/fsPdf/31294_8407_2026-05-20_16-08-17_ar.pdf',
     375, '2025-06', 'https://cma.gov.sa/Market/Prospectuses/Documents/KDL_AR.pdf',
     'العدد المعلن في نشرة الطرح إجمالي الموظفين. يلزم تأكيد الدوام الكامل والحجم الحالي.', 'https://www.saudiexchange.sa/wps/portal/saudiexchange/newsandreports/issuer-news/issuer-announcements/issuer-announcements-details/?anCat=1&anId=93824&cs=9653&locale=ar', NULL, '2026-11-27'),
    ('asg-plastic', 'شركة مصنع عسق للبلاستيك', 'ASG Plastic Factory Company', 'الصناعات البلاستيكية', '9607', '1010230000',
     'needs_review', 179790000, 2025, 'https://www.saudiexchange.sa/Resources/fsPdf/22173_6086_2026-06-30_14-51-41_ar.pdf',
     266, '2023-09', 'https://cma.gov.sa/Market/Prospectuses/Documents/asg_plastic_factory_ar.pdf',
     'إيرادات المجموعة لعام 2025 وعدد موظفي الشركة كما في نشرة الطرح لعام 2023. يلزم دليل حديث يتطابق مع نطاق الكيان.', 'https://www.saudiexchange.sa/wps/portal/saudiexchange/newsandreports/issuer-news/issuer-announcements/issuer-announcements-details/?anCat=1&anId=93235&cs=9607&locale=screen', NULL, '2026-11-27'),
    ('edarat', 'شركة إدارات للاتصالات وتقنية المعلومات', 'Edarat Communication and Information Technology Company', 'تقنية المعلومات', '9557', NULL,
     'needs_review', 192359664, 2025, 'https://www.saudiexchange.sa/wps/portal/saudiexchange/newsandreports/issuer-news/issuer-announcements/issuer-announcements-details?anCat=1&anId=93021&locale=en',
     77, '2022-06', 'https://cma.gov.sa/Market/Prospectuses/Documents/edaratAR.pdf',
     'الإيرادات ضمن نطاق المنشآت المتوسطة. عدد الموظفين تاريخي ويحتاج تأكيدًا حديثًا.', 'https://cma.gov.sa/Market/Prospectuses/Documents/edaratAR.pdf', NULL, '2026-11-27'),
    ('alfanar', 'مجموعة الفنار', 'alfanar', 'الصناعات الكهربائية', NULL, NULL,
     'needs_review', NULL, NULL, NULL,
     20000, 'غير مؤرخ', 'https://jobs.alfanar.com/content/alfanar-Insight/',
     'العدد حد أدنى منشور على مستوى المجموعة. يحتاج السجل إلى رقم الكيان السعودي وبيانات حجمه قبل التصنيف.', 'https://www.alfanar.com/company', 'https://www.alfanar.com/company/careers', '2026-11-27')
ON CONFLICT (employer_key) DO NOTHING;

COMMIT;
