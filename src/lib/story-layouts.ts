export const STORY_COPY_RULES = 'Keep the full name and one concise achievement in reading order, then at most one useful verified metric with its unit if not already stated. No biography, supporting bullets or decorative dates. Keep joined Arabic Almarai Bold large, contrast high and all type inside a 6% safe inset.'

export const STORY_ART_DIRECTION = `Art-direct a bespoke, edge-to-edge editorial campaign key visual. The concept must be apparent at thumbnail size before reading the headline. Give the story a large-scale visual idea that could not be reused for another topic. The source motif drives the entire composition, with deliberate depth, material, scale, negative space and type interacting in one continuous scene. Use the visual technique specified in the chosen idea. Keep the type legible, deliberately kerned and optically aligned. A stock gradient, decorative waves or a tiny glow around a photo are insufficient.
Never mount the image in a frame, tile, window, card or rectangular panel. No pasted photo with caption, plain split layout or screenshot. If a saved suggestion asks for these, reinterpret it as immersive source-led artwork. With a person, preserve the actual person, face and attire, integrating the scene around the silhouette without inventing an event, body, object or action. Protect documentary facts. With no source use expressive typography and abstract graphic art only.
For a book or document, separate the subject of the cover from the shape of the file. Make the cover's defining graphic language escape its boundaries and become the dominant full-bleed artwork at dramatic scale, seamlessly connected to the Arabic type. Integrate the real publication as a smaller physical object in that same composition, with its authentic front visible and original title intact. Its natural edges are allowed; never add a frame, enclosing outline, pedestal or floating product card. Do not let the plain rectangular front be the main artwork. Any graphic extrapolation is conceptual, never invented evidence, extra writing or a new edition.`

export const conceptInstructions = `حلّل الخبر والصور المرفقة معًا. استخرج موضوع الإنجاز وما يميّز المرجع فعليًا، اتجاهه، أبعاده، مواضع العناصر المهمة، فراغاته وألوانه وطول الاسم والخبر. ابتكر من هذه الملاحظات ثلاث أفكار بصرية خاصة بهذه المادة. لا تستخدم قوالب أو تسلسلاً ثابتًا أو أدوارًا مرقمة مسبقًا. رتّب الأفكار بحسب ملاءمتها للمادة. لا تستبدل الصورة برسمة، ولا تخترع مشهدًا أو صورة شخصية عند وجود غلاف فقط.
فكّر كمخرج فني لحملة تحريرية. ابدأ بمعنى الإنجاز ثم ابتكر لكل اتجاه استعارة بصرية مختلفة ووسيط تنفيذ مستقل يستمدهما من القصة وتفصيلة محددة في الصورة. يجب أن يظهر الفرق حتى بعد إخفاء النصوص. ارفض الفكرة إذا أمكن استبدال المصدر بأي صورة أخرى دون أن يتغيّر العمل. لا تكتف بتغيير الموقع والتكبير أو إضافة وهج وخطوط. اشرح في integration كيف يخرج عنصر من المرجع إلى كامل المساحة ويتفاعل مع الحروف والعمق ويصنع مشهدًا متصلًا دون الإخلال بالدقة.
ممنوع اختزال الاتجاه بوضع صورة في إطار أو بطاقة أو نافذة أو قسم مستطيل مع تعليق. عند وجود غلاف كتاب، بطل التصميم هو المعنى البصري الممتد من رسومه ومادته إلى كامل الملصق. أدمج النسخة الأصلية بحجم ثانوي مقروء كجزء طبيعي من هذه الفكرة دون إطار مضاف. لا تكتف بنسخ رسم الغلاف نفسه ثلاث مرات. في صور الأشخاص تتفاعل عناصر التصميم مع محيط الشخص دون تغيير ملامحه أو ملابسه أو اختلاق واقعة. لا تُدخل أي عنصر بصري يوحي بحقيقة غير مسندة. عند غياب الصورة ابنِ الفكرة من بنية الحروف والتجريد ومعنى الخبر.
لكل فكرة سبب بصري مستقل يرتبط بدليل في الصورة أو الخبر، ومعالجة خاصة للخط والضوء والفراغ وأشكال الخلفية. غيّر العلاقة المكانية بين البؤرة والنص ونسبهما جذريًا حتى تتميز المصغّرات دون قراءة العنوان. تغيير اللون أو التكبير البسيط أو تبديل أسماء الاتجاهات وحده غير كافٍ. حافظ على الهوية والمعلومات نفسها. لا تضع نصًا على وجه أو تفصيل مهم. بدون مرجع اجعل البؤرة طباعية أو تجريدية مستندة للخبر فقط.
لكل فكرة حدّد focus وcopy كـ [مركز س من اليسار، مركز ص من الأعلى، عرض تقريبي] بنسب من 0 إلى 100 من مساحة المحتوى دون التذييل، الأولى لبؤرة الصورة أو العنصر الرئيسي والثانية لكتلة النص. اخترها بحرية بما يناسب هذه المادة. باعد مراكز البؤرة والنص في كل فكرة، وغيّر زاوية المسار بينهما بوضوح عن سائر الأفكار، وحرّك أحد المركزين على الأقل بمقدار ربع اللوحة أو أكثر بين كل فكرتين. يجب أن تتطابق الإحداثيات مع الوصف. لا تسرد الإحداثيات في الوصف.
أعد JSON فقط بثلاثة عناصر بالضبط ضمن {"concepts":[{"title":"عنوان فريد","mood":"الإحساس","medium":"تقنية بصرية مميزة","integration":"العلاقة البصرية الملموسة بين الأصل والتصميم والخط","idea":"الفكرة البصرية وسبب ارتباطها بالمصدر","brief":"تعليمات تنفيذ محددة لهذا الاتجاه وحده تصف التكوين والعلاقات والمعالجة وليست نصًا للطباعة","focus":[0,0,0],"copy":[0,0,0]}]}. الأصفار تشرح البنية فقط.`

type Anchor = [number, number, number]
type Plan = { title: string; mood: string; idea: string; medium: string; integration: string; brief: string; focus: Anchor; copy: Anchor }
const clean = (value: unknown) => typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : ''
const key = (value: string) => value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
const distance = (a: Anchor, b: Anchor) => Math.hypot(a[0] - b[0], a[1] - b[1])

function anchor(value: unknown): Anchor {
  if (!Array.isArray(value) || value.length !== 3 ||
    !value.every(v => Number.isFinite(v) && v > 0 && v <= 100) || value[2] < 10) {
    throw Error('أعد ضبط المراكز والعروض بنسب مئوية صحيحة.')
  }
  return [value[0],value[1],value[2]]
}

export function readStoryPlans(raw: string) {
  const parsed = JSON.parse(raw)
  const entries = Array.isArray(parsed) ? parsed : parsed?.concepts
  if (!Array.isArray(entries) || entries.length !== 3) throw Error('مطلوب ثلاث أفكار مكتملة.')
  const plans: Plan[] = []
  for (const item of entries) {
    const title = clean(item?.title), mood = clean(item?.mood)
    const medium = clean(item?.medium), integration = clean(item?.integration)
    if (!key(medium) || key(integration).length < 24) throw Error('حدّد تقنية مستقلة وكيفية دمج عنصر من المادة مع التصميم والحروف لكل فكرة.')
    const idea = clean(item?.idea), brief = clean(item?.brief)
    if (!key(title) || !key(idea) || !key(brief)) throw Error('كل اتجاه يحتاج عنوانًا وفكرة من المصدر ووصفًا مستقلًا.')
    const focus = anchor(item.focus), copy = anchor(item.copy)
    if (distance(focus, copy) < 15) throw Error('افصل بؤرة الصورة عن مركز النص في ' + title)
    for (const previous of plans) {
      if (key(medium) === key(previous.medium) || key(integration) === key(previous.integration)) {
        throw Error('كرّرت نفس التقنية أو الدمج. ابتكر فكرة وطريقة تنفيذ مستقلتين لكل اتجاه من المادة نفسها.')
      }
      const sameText = key(title) === key(previous.title) || key(idea) === key(previous.idea) || key(brief) === key(previous.brief)
      const samePlacement = Math.max(distance(focus, previous.focus), distance(copy, previous.copy)) < 22
      // Compare orientation as well as absolute positions so a shifted or zoomed stack cannot pass.
      const angle = Math.atan2(copy[1] - focus[1], copy[0] - focus[0])
      const other = Math.atan2(previous.copy[1] - previous.focus[1], previous.copy[0] - previous.focus[0])
      const sameAxis = Math.cos(angle - other) > 0.90 && Math.abs(focus[2] - previous.focus[2]) < 25
      if (sameText || samePlacement || sameAxis) {
        throw Error('يتشابه اتجاه «' + previous.title + '» مع «' + title + '». ابتكر معالجة أخرى من المصدر تغيّر مسار القراءة ومواضع الصورة والنص معًا.')
      }
    }
    plans.push({title,mood,idea,medium,integration,brief,focus,copy})
  }
  // The brief is persisted, editable and shared by the interactive and automatic image paths.
  return plans.map(({title,mood,idea,medium,integration,brief,focus,copy}) => ({
    title, mood, brief: [idea, medium + ' — ' + integration, brief,
      'توزيع نسبي للمحتوى (مركز من اليسار، مركز من الأعلى، عرض)٪ — البؤرة [' + focus.join(', ') + '] والنص [' + copy.join(', ') + '].',
    ].join('\n'),
  }))
}

export async function planStoryDirections(request: (feedback: string) => Promise<string>) {
  let feedback = ''
  for (let attempt = 0; attempt < 3; attempt++) {
    const raw = await request(feedback)
    try {
      return readStoryPlans(raw)
    } catch (error) {
      const reason = error instanceof SyntaxError ? 'صحح صيغة JSON' : (error as Error).message
      feedback = 'المقترحات السابقة لم تجتز المراجعة. ' + reason + '\nأعد تخطيط المجموعة كاملة من الخبر والمرفقات، دون نسخ المحاولة التالية:\n' + raw.slice(0, 4200)
    }
  }
  throw Error('لم نحصل على ثلاثة اتجاهات متمايزة من الخبر والصور بعد المراجعة. أعد اقتراح الاتجاهات.')
}
