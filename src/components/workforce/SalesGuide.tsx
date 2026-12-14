import Link from 'next/link';
import type { SalesGuide as Guide, PolicyLine } from '@/lib/workforce/sales';
import { practicalTarget } from '@/lib/workforce/sales-guide';
import styles from './sales.module.css';

const number = (n:number)=>n.toLocaleString('ar-SA',{maximumFractionDigits:2});
const steps:Record<string,string>={
  qualified_opportunities:'وثّقي وسيلة التواصل واحتياج العميل والخطوة التالية. تُحسب الفرصة عند أول تأهيل معتمد فقط.',
  meetings_quotes:'أرفقي إثبات انعقاد الاجتماع أو عرض السعر بمرجعه وقيمته وشروطه.',
  new_contacts:'سجّلي أول تواصل مع كل جهة جديدة ونتيجته في سجل العملاء.',
  deals:'أرفقي العقد وإثبات التحصيل. تُحسب الصفقة مع أول دفعة معتمدة فقط.',
  collected_profit:'وثّقي الدفعات المحصّلة. يُحتسب الربح بعد استبعاد الضريبة وخصم المرتجعات والتكاليف المعتمدة.',
  task_score:'سلّمي كل مهمة مع الدليل في موعدها. التقييم حسب الالتزام بالمواعيد ٤٠٪ والجودة ٣٥٪ والإنجاز ٢٥٪.'
};
const units:Record<string,string>={new_contacts:'جهة',qualified_opportunities:'فرصة',meetings_quotes:'نشاط',collected_profit:'ريال',deals:'صفقة',task_score:'٪'};

function Goal({line,guide}:{line:PolicyLine;guide:Guide}){
 const {source,actual,target,max,amount,pending}=line;
 const goal=target===null?null:practicalTarget(source,target);
 const unit=units[source];
 const task=source==='task_score';
 return <article className={styles.policyGoal}>
   <div className={styles.sectionHead}>
    <h3>{line.label}</h3>
    {max!==null&&<strong>{actual===null?'السقف':number(amount??0)+' من'} {number(max)} ريال</strong>}
   </div>
   {actual===null?<b>بانتظار التقييم</b>:<b>المعتمد {number(actual)} {goal!==null&&<>من {number(goal)}</>} {unit}</b>}
   {goal!==null && actual!==null && target!==null && <>
    <progress aria-label={line.label} max={target} value={Math.min(actual,target)} />
    <span>{actual>=goal?'اكتمل الهدف':<>المتبقي {number(goal-actual)} {unit}</>}</span>
   </>}
   {target!==null&&target!==goal&&<small>{max===null?'مستهدف المتابعة النسبي':'أساس احتساب البدل'} {number(target)} {unit}. يظهر العدد الصحيح اللازم لإكمال الهدف.</small>}
   {pending>0&&<small>بانتظار الاعتماد {number(pending)}</small>}
   <p>{steps[source]} {source==='meetings_quotes'&&guide.once&&'يُحسب الاجتماع والعرض للفرصة نفسها مرة واحدة في الشهر.'}</p>
   {task&&<small>المهام المؤهلة {number(guide.eligible)} من {number(guide.minimum)} كحد أدنى. عند النقص تراجع الإدارة التقييم.</small>}
 </article>;
}

export default function SalesGuide({guide,admin,score,month}:{guide:Guide;admin:boolean;score:number|null;month:string}){
 const paid=guide.lines.filter(x=>x.max!==null);
 const tracking=guide.lines.filter(x=>x.max===null);
 return <section className={styles.panel} aria-label="أهداف المبيعات وبدل الأداء">
  <div className={styles.sectionHead}>
    <h2>بدل الأداء المتوقع لشهر <bdi>{month}</bdi></h2>
    <strong className={styles.policyAmount}>{number(guide.amount)} من {number(guide.cap)} ريال</strong>
  </div>
  <p>يُحتسب كل بند حسب نسبة الإنجاز المعتمد حتى سقفه. عمولة المبيعات مستقلة عن هذا البدل.</p>
  {guide.stale&&<p role="status">تغيّرت السياسة. تعرض هذه البنود قيمة البدل الحالية، وتحتاج أهداف الخطة إلى مراجعة الإدارة.</p>}
  <div className={styles.policyGrid}>{paid.map(l=><Goal key={l.key} line={l} guide={guide}/>)}</div>
  {tracking.length>0&&<>
    <h3>للمتابعة فقط</h3><p>هذه المؤشرات لا تخفّض بدل الأداء إذا لم تكتمل.</p>
    <div className={styles.policyGrid}>{tracking.map(l=><Goal key={l.key} line={l} guide={guide}/>)}</div>
  </>}
  <div className={styles.sectionHead}>
   <span>تحقيق أهداف المبيعات {score===null?'بانتظار التقييم':number(score)+'٪'} · تُقيّم المهام على حدة</span>
   {!admin&&<Link className={styles.button} href="/employee/finance/commissions">تفاصيل البدل والعمولة</Link>}
  </div>
 </section>;
}
