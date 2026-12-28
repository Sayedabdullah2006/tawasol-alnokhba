'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'

export default function QuoteAnswer({ token, revision, contact }: { token: string; revision: number; contact: string }) {
  const router = useRouter()
  const [name, setName] = useState(contact)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [refreshing, startRefresh] = useTransition()
  const [error, setError] = useState('')
  const waiting = busy || refreshing

  const answer = async (accepted: boolean) => {
    if (name.trim().length < 2) { setError('اكتب اسمك لتسجيل الرد'); return }
    setBusy(true); setError('')
    try {
      const response = await fetch(`/api/quote/${token}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ accepted, revision, name, note }) })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) { setError(data.error ?? 'تعذّر تسجيل الرد. حاول مرة أخرى.'); return }
      startRefresh(() => router.refresh())
    } catch { setError('تعذّر الاتصال. تحقق من الإنترنت وحاول مرة أخرى.') } finally { setBusy(false) }
  }
  const input = 'mt-1 w-full rounded-lg border border-[#9aa5b8] bg-white px-4 py-3 text-base text-[#0E2855] outline-none focus:border-[#0E2855] focus:ring-2 focus:ring-[#C9A961]'

  return (
    <section className="rounded-xl bg-white p-5 sm:p-6">
      <h2 className="text-lg font-bold">الاعتماد دون دفع الآن</h2>
      <p className="mb-4 mt-1 text-sm text-[#4f5b70]">راجع البنود ثم سجّل ردك. الاعتماد لا يخصم أي مبلغ، ويمكنكم السداد لاحقًا.</p>
      <label className="block text-sm font-semibold">الاسم<input value={name} maxLength={80} autoComplete="name" onChange={event => setName(event.target.value)} className={input} /></label>
      <label className="mt-3 block text-sm font-semibold">ملاحظة (اختياري)<textarea value={note} maxLength={400} rows={2} onChange={event => setNote(event.target.value)} className={input} /></label>
      {error && <p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-[#a32020]">{error}</p>}
      <button type="button" disabled={waiting} onClick={() => answer(true)} className="mt-4 min-h-13 w-full rounded-lg bg-[#0E2855] px-4 py-3 text-lg font-bold text-white hover:bg-[#14366E] disabled:opacity-60">{waiting ? 'جارٍ تسجيل الرد…' : 'اعتماد العرض'}</button>
      <button type="button" disabled={waiting} onClick={() => answer(false)} className="mt-2 min-h-12 w-full rounded-lg px-4 font-semibold text-[#4f5b70] underline hover:text-[#0E2855] disabled:opacity-60">الاعتذار عن العرض</button>
    </section>
  )
}
