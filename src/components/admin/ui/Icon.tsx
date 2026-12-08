import { ICON_PATHS, type IconName } from '@/lib/admin/icons'

export type { IconName }

interface IconProps {
  name: IconName
  size?: number
  className?: string
  strokeWidth?: number
}

/**
 * أيقونة خطّية موحّدة للوحة الإدارة. تستخدم currentColor فتتبع لون النص.
 * مثال: <Icon name="dashboard" className="text-dark" />
 */
export default function Icon({ name, size = 20, className, strokeWidth = 1.8 }: IconProps) {
  const paths = ICON_PATHS[name] ?? []
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      {paths.map((d, i) => (
        <path key={i} d={d} />
      ))}
    </svg>
  )
}
