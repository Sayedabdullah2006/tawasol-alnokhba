import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import { FIRST1SAUDI_SERVICES_URL } from '@/lib/first1saudi-links'
import companyLogo from '../../public/logo.png'
import HomeAccountLink from './HomeAccountLink'
import HomeHero from './HomeHero'
import ProductRail from './ProductRail'
import styles from './home.module.css'

export const metadata: Metadata = {
  title: 'تواصل النخبة | منتجات رقمية واستشارات تقنية',
  description: 'تواصل النخبة شركة سعودية تطوّر المنصات الرقمية وتقدّم الاستشارات التقنية وحلول الذكاء الاصطناعي والتسويق الرقمي. تعرّف على منتجاتنا وأعمالنا.',
}

type Product = {
  id: string
  name: string
  category: string
  description: string
  features: string[]
  logo: string
  href?: string
}

const products: Product[] = [
  {
    id: 'munjaz',
    name: 'منجز',
    category: 'إدارة المشاريع والحوكمة',
    description: 'مساحة عمل لمكاتب إدارة المشاريع والفرق التنفيذية تربط المستهدفات بالمشاريع والقرارات وأدلة الإنجاز.',
    features: ['خرائط طريق ومتابعة المحافظ والمستهدفات', 'اللجان والاجتماعات وأوامر التغيير', 'لوحات تنفيذية تعرض التقدّم والأدلة'],
    logo: '/brands/portfolio/munjaz.png',
    href: 'https://monjez.app/',
  },
  {
    id: 'mutaba',
    name: 'متابع',
    category: 'إدارة طلبات الخدمات',
    description: 'بوابة تحمل هوية منشأتك لإدارة طلبات العملاء ومتابعتها مع فريقك من التقديم إلى التسليم.',
    features: ['نماذج تقديم قابلة للتخصيص', 'مراحل عمل واعتمادات وصلاحيات للفرق', 'متابعة الطلبات وتنبيهات فورية للعملاء'],
    logo: '/brands/portfolio/mutaba.png',
    href: 'https://mutaba.app/ar',
  },
  {
    id: 'hamza',
    name: 'همزة',
    category: 'تشغيل الوكالات الإبداعية',
    description: 'مساحة تجمع إدارة العملاء والفريق وإنتاج المحتوى في سير عمل واحد لوكالات الإعلان والتسويق.',
    features: ['إدارة العملاء والطلبات', 'الحضور وإدارة شؤون الفريق', 'استوديو إبداعي وتقويم للنشر'],
    logo: '/brands/portfolio/hamza.png',
  },
  {
    id: 'wateera',
    name: 'وتيرة',
    category: 'متابعة التزامات المنشآت',
    description: 'تنظّم التزامات المنشآت ذات الاستثمار الأجنبي في السعودية ومواعيدها ومستنداتها.',
    features: ['متابعة المسح الربعي والقوائم المالية', 'أرشفة المستندات وتنبيهات انتهاء الصلاحية', 'عرض الالتزامات القادمة والمتأخرة'],
    logo: '/brands/portfolio/wateera.png',
  },
  {
    id: 'student',
    name: 'ذاكرة الطالب',
    category: 'التعلّم بالذكاء الاصطناعي',
    description: 'مساحة دراسة تحوّل مواد المقررات الجامعية إلى مسارات تعليمية وتساعد الطالب على مراجعة تقدّمه.',
    features: ['مسارات تعلّم من ملفات المقرر', 'شرح تفاعلي واختبارات متدرّجة', 'دفتر للمقرر وسجل لنتائج التعلّم'],
    logo: '/brands/portfolio/student-memory.png',
  },
  {
    id: 'manasik',
    name: 'نَسَق المناسك',
    category: 'منصة مخصّصة لشركة الهجرة العربية',
    description: 'منصة لإدارة عمليات الحج تساعد المشرفين والفرق الميدانية على توزيع المهام ومتابعة العمل خلال الموسم.',
    features: ['إسناد المهام ومتابعة تنفيذها', 'تسجيل الملاحظات الميدانية ومتابعتها', 'تقارير تشغيلية وتنبيهات للفرق'],
    logo: '/brands/portfolio/manasik.webp',
  },
  {
    id: 'miyar',
    name: 'مِعيار',
    category: 'الجاهزية للمؤشرات الوطنية',
    description: 'منصة قيد التطوير تساعد الجهات على الاستعداد لمؤشرات التحول الرقمي وتقدير جاهزيتها قبل التقييم.',
    features: ['مكتبة موحّدة للمعايير والأدلة وفحصها', 'محاكاة الدرجة المتوقعة لمؤشر قياس', 'خطة لإغلاق الفجوات ولوحة لمتابعة الجاهزية'],
    logo: '/brands/portfolio/miyar.webp',
  },
]

const services = [
  { icon: 'platform', name: 'تطوير المنتجات الرقمية', description: 'نصمّم ونبني منصات الويب وبوابات العملاء ولوحات العمل بما يناسب احتياجات المستخدمين وطريقة عمل الفريق.' },
  { icon: 'consulting', name: 'الاستشارات التقنية', description: 'نحلّل احتياجك، ونساعدك على اختيار التقنية المناسبة، ونضع خارطة طريق واضحة لتطوير الحل وإطلاقه.' },
  { icon: 'ai', name: 'حلول الذكاء الاصطناعي', description: 'نطوّر مساعدين أذكياء ونؤتمت الأعمال المتكررة، مع ربط الحل بمصادر المعرفة والأدوات التي يستخدمها فريقك.' },
  { icon: 'marketing', name: 'التسويق الرقمي', description: 'نخطّط للمحتوى والحملات، ونصمّم المواد الإبداعية ونقيس أداء النشر لتطوير حضور علامتك.' },
] as const

const navigation = [
  { href: '#about', label: 'عن الشركة' },
  { href: '#products', label: 'المنتجات' },
  { href: '#expertise', label: 'الخدمات' },
  { href: '#work', label: 'أعمالنا' },
  { href: '#contact', label: 'تواصل معنا' },
]

const email = 'elitecnnct@gmail.com'
const phone = '+966543278747'
const whatsappUrl = `https://wa.me/${phone.slice(1)}`

function Arrow({ diagonal = false }: { diagonal?: boolean }) {
  return <span aria-hidden="true" className={styles.arrow}>{diagonal ? '↖' : '←'}</span>
}

function ServiceIcon({ name }: { name: (typeof services)[number]['icon'] }) {
  const paths = {
    platform: 'M4 5h16v14H4z M4 9h16 M8 14h2m3 0h3',
    consulting: 'M3 19h18 M6 16v-4m6 4V8m6 8V4 M5 8l5-4',
    ai: 'M12 2c0 6-4 10-10 10 6 0 10 4 10 10 0-6 4-10 10-10-6 0-10-4-10-10Z M19 2v4m-2-2h4',
    marketing: 'M4 10v5h4l3 5h3l-2-5h2l6 3V6l-6 4H4Z M17 8v8',
  }

  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]} /></svg>
}

function ProductCard({ product }: { product: Product }) {
  return (
    <article className={styles.product} data-product={product.id}>
      <div className={styles.productArt}>
        <div className={styles.productLogo}>
          <Image src={product.logo} alt="" fill sizes="136px" />
        </div>
      </div>
      <div className={styles.productBody}>
        <span className={styles.productCategory}>{product.category}</span>
        <h3>{product.name}</h3>
        <p>{product.description}</p>
        <ul>{product.features.map(feature => <li key={feature}>{feature}</li>)}</ul>
        {product.href && (
          <a className={styles.productLink} href={product.href}>
            زيارة منصة {product.name} <Arrow diagonal />
          </a>
        )}
      </div>
    </article>
  )
}

export default function HomePage() {
  return (
    <div className={styles.home}>
      <a className={styles.skip} href="#home-content">تخطّ إلى المحتوى</a>
      <header className={styles.header}>
        <div className={styles.headerRow}>
          <Link href="/" className={styles.brand}><Image src={companyLogo} alt="تواصل النخبة" sizes="58px" /></Link>
          <nav className={styles.navigation} aria-label="أقسام الصفحة">
            {navigation.map(link => <a key={link.href} href={link.href}>{link.label}</a>)}
          </nav>
          <div className={styles.headerActions}>
            <HomeAccountLink />
            <Link className={styles.headerPublish} href="/request">طلب نشر <Arrow diagonal /></Link>
          </div>
        </div>
      </header>

      <main id="home-content" tabIndex={-1}>
        <HomeHero />

        <section id="about" className={styles.about} aria-labelledby="about-title">
          <h2 id="about-title">عن تواصل النخبة</h2>
          <p>نبدأ بفهم طريقة عمل الفرق وما يعيقها، ثم نصمّم ونطوّر الحل حول احتياجها. تمتد منتجاتنا من إدارة المشاريع والخدمات والعمليات إلى التعلّم، وندعم المؤسسات في اختيار التقنية وبناء حضورها الرقمي.</p>
        </section>

        <section id="products" className={styles.section} aria-labelledby="products-title">
          <ProductRail heading={
            <div className={styles.sectionHeading}>
              <h2 id="products-title">منتجاتنا الرقمية</h2>
              <p>من إدارة المشاريع والخدمات إلى تشغيل الفرق الميدانية والتعلّم.</p>
            </div>
          }>
            {products.map(product => <ProductCard key={product.id} product={product} />)}
          </ProductRail>
        </section>

        <section id="expertise" className={styles.expertise} aria-labelledby="expertise-title">
          <div className={styles.expertiseInner}>
            <div className={styles.sectionHeading}>
              <h2 id="expertise-title">خدماتنا</h2>
              <p>من تحديد الاحتياج إلى تطوير المنتج وإطلاقه وتسويقه.</p>
            </div>
            <div className={styles.serviceList}>
              {services.map(service => (
                <article className={styles.service} key={service.icon}>
                  <span className={styles.serviceIcon}><ServiceIcon name={service.icon} /></span>
                  <div><h3>{service.name}</h3><p>{service.description}</p></div>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section id="work" className={styles.section} aria-labelledby="work-title">
          <div className={styles.sectionHeading}>
            <h2 id="work-title">من أعمالنا</h2>
            <p>نماذج من عملنا في المحتوى وتصميم الخدمات الرقمية.</p>
          </div>
          <div className={styles.workGrid}>
            <article className={styles.work}>
              <div className={styles.workImage}>
                <Image src="/landing-media-story.png" alt="" fill sizes="(max-width: 760px) calc(100vw - 36px), 48vw" />
              </div>
              <div className={styles.workCopy}>
                <h3>أول سعودي</h3>
                <p>مشروع إعلامي يعرّف بالروّاد السعوديين ويروي قصص إنجازاتهم، مع خدمات للصياغة والتصميم والنشر.</p>
                <a href={FIRST1SAUDI_SERVICES_URL} className={styles.productLink}>خدمات أول سعودي <Arrow diagonal /></a>
              </div>
            </article>
            <article className={styles.work}>
              <div className={styles.workImage}>
                <Image src="/inventor-store-hero.webp" alt="" fill sizes="(max-width: 760px) calc(100vw - 36px), 48vw" />
              </div>
              <div className={styles.workCopy}>
                <h3>مسار المخترع</h3>
                <p>متجر خدمات رقمية يساعد المخترعين على تقديم أفكارهم بملفات تعريفية وعروض للمستثمرين ومواد بصرية.</p>
                <Link href="/inventor-store" className={styles.productLink}>تصفّح مسار المخترع <Arrow /></Link>
              </div>
            </article>
          </div>
        </section>

        <section id="contact" className={styles.contact} aria-labelledby="contact-title">
          <div>
            <h2 id="contact-title">حدّثنا عن مشروعك</h2>
            <p>شاركنا ما تحتاجه، سواء كان منصة جديدة أو استشارة لتطوير حلّ قائم.</p>
          </div>
          <div className={styles.contactActions}>
            <a className={styles.secondary} href={`tel:${phone}`}>اتصل بنا <bdi dir="ltr">+966 54 327 8747</bdi></a>
            <a className={styles.primary} href={`mailto:${email}`}>راسلنا بالبريد <Arrow diagonal /></a>
          </div>
        </section>
      </main>

      <footer className={styles.footer}>
        <div>
          <Link className={styles.brand} href="/"><Image src={companyLogo} alt="" sizes="44px" /><span>تواصل النخبة</span></Link>
          <nav aria-label="روابط التذييل">
            <Link href="/dashboard">بوابة العملاء</Link>
            <Link href="/policies">السياسات</Link>
            <Link href="/policies#google-data">خصوصية بيانات Google</Link>
            <Link href="/meetings">اجتماعات الفريق</Link>
            <Link href="/refund-policy">سياسة الاسترجاع</Link>
          </nav>
        </div>
        <p>© {new Date().getFullYear()} تواصل النخبة. جميع الحقوق محفوظة.</p>
      </footer>
      <a className={styles.whatsapp} href={whatsappUrl} aria-label="تواصل معنا عبر واتساب" title="تواصل معنا عبر واتساب" target="_blank" rel="noopener noreferrer">
        <Image src="/whatsapp-icon.avif" alt="" width={48} height={48} />
      </a>
    </div>
  )
}
