'use client'

import type { Dispatch, ReactNode, SetStateAction } from 'react'
import Input from '@/components/ui/Input'
import Textarea from '@/components/ui/Textarea'
import ContentImagesUploader from './ContentImagesUploader'
import SupportingDocumentsUploader from './SupportingDocumentsUploader'
import type { SupportingDocument } from '@/lib/request-attachments'

export interface ContentDetails {
  title: string
  content: string
  link: string
  hashtags: string
  preferredDate: string
  images: string[]
  supportingDocuments: SupportingDocument[]
}

interface Props {
  data: ContentDetails
  onChange: Dispatch<SetStateAction<ContentDetails>>
  /** الطلب باسم فرد: نسأل عن اسمه بدل عنوان الخبر. */
  person: boolean
  contact?: ReactNode
}

export default function RStep3Details({ data, onChange, person, contact }: Props) {
  const update = <K extends keyof ContentDetails>(field: K, value: ContentDetails[K]) => {
    onChange(current => ({ ...current, [field]: value }))
  }

  return (
    <div className="space-y-5">
      <Input
        id="title"
        label={person ? 'اسم صاحب الإنجاز' : 'عنوان الخبر'}
        placeholder={person ? 'كما تريد أن يظهر في الخبر' : 'مثال: افتتاح الفرع الجديد في الرياض'}
        value={data.title}
        onChange={e => update('title', e.target.value)}
        required
      />
      <Textarea
        id="content"
        label={person ? 'ماذا أنجزت؟' : 'تفاصيل الخبر'}
        placeholder={person ? 'مثال: حصلت على براءة اختراع لجهاز يوفّر استهلاك المياه في المزارع' : 'اكتب أهم المعلومات: ماذا حدث، ومتى، وأين'}
        value={data.content}
        onChange={e => update('content', e.target.value)}
        maxLength={5000}
        required
      />
      <div className="grid gap-4 md:grid-cols-2">
        <section className="min-w-0 rounded-xl bg-[#EDF2FA] p-4">
          <h2 className="text-base font-bold text-dark">أضف صورك</h2>
          <p className="mb-3 text-sm text-muted">نستخدمها في تصميم الخبر</p>
          <ContentImagesUploader images={data.images} onChange={imgs => update('images', imgs)} />
        </section>
        <section className="min-w-0 rounded-xl bg-[#EDF2FA] p-4">
          <h2 className="text-base font-bold text-dark">أضف شهادة أو إثباتاً</h2>
          <p className="mb-3 text-sm text-muted">للتحقق فقط، ولا ننشره</p>
          <SupportingDocumentsUploader documents={data.supportingDocuments ?? []} onChange={documents => update('supportingDocuments', documents)} />
        </section>
      </div>
      <Input
        id="link"
        type="url"
        dir="ltr"
        label="رابط يتحدث عن الخبر (اختياري)"
        placeholder="https://"
        value={data.link}
        onChange={e => update('link', e.target.value)}
      />
      {contact && <section className="min-w-0 rounded-xl border border-border p-4">{contact}</section>}
    </div>
  )
}
