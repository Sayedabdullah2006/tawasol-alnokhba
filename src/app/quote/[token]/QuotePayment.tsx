'use client'

import { useMemo } from 'react'
import PaymentForm from '@/components/payment/PaymentForm'

export default function QuotePayment({ id, label, total }: { id: string; label: string; total: number }) {
  const metadata = useMemo(() => ({ resource_type: 'company_quote', quote_id: id }), [id])
  return <PaymentForm amount={total} description={label} metadata={metadata} />
}
