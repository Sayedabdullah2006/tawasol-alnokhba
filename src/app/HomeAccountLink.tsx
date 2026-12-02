'use client'

import Link from 'next/link'
import { useHeaderAccount } from '@/hooks/useHeaderAccount'
import styles from './home.module.css'

export default function HomeAccountLink() {
  const { user, dashboardLink } = useHeaderAccount()

  return (
    <Link href={user ? dashboardLink : '/auth/login'} prefetch={false} className={styles.headerAccount}>
      {user ? 'لوحة التحكم' : 'تسجيل الدخول'}
    </Link>
  )
}
