// مجموعة أيقونات SVG داخلية (بدون اعتمادية خارجية) للوحة الإدارة.
// كل أيقونة = مسار/مسارات 24×24 بنمط الخطوط (stroke, currentColor).
// المنطق هنا (أسماء + hasIcon) بحت وقابل للاختبار؛ العرض في Icon.tsx.

export const ICON_PATHS: Record<string, string[]> = {
  // تنقّل رئيسي
  dashboard: ['M3 3h7v7H3z', 'M14 3h7v7h-7z', 'M14 14h7v7h-7z', 'M3 14h7v7H3z'],
  chart: ['M3 3v18h18', 'M7 14l3-3 3 2 4-5'],
  users: [
    'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2',
    'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
    'M22 21v-2a4 4 0 0 0-3-3.87',
    'M16 3.13a4 4 0 0 1 0 7.75',
  ],
  requests: ['M8 4h8a1 1 0 0 1 1 1v15a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z', 'M10 9h4', 'M10 13h4', 'M10 17h2'],
  content: ['M4 10v4h4l6 4V6L8 10H4z', 'M17 9a4 4 0 0 1 0 6'],
  sales: ['M5 6h16l-1.5 9h-12z', 'M5 6 4 3H1', 'M9 20a1 1 0 1 0 0 2 1 1 0 0 0 0-2z', 'M18 20a1 1 0 1 0 0 2 1 1 0 0 0 0-2z'],
  settings: ['M4 21v-6', 'M4 11V3', 'M12 21v-9', 'M12 8V3', 'M20 21v-5', 'M20 12V3', 'M1 15h6', 'M9 8h6', 'M17 16h6'],
  studio: ['M12 3l1.8 4.6L18.5 9.4 13.9 11.2 12 16l-1.9-4.8L5.5 9.4l4.6-1.8z', 'M19 14l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z'],
  calendar: ['M4 5h16v16H4z', 'M4 9h16', 'M8 3v4', 'M16 3v4'],
  radar: ['M5 12a7 7 0 0 1 7-7', 'M8 12a4 4 0 0 1 4-4', 'M12 12l6-6', 'M12 12v.01'],
  office: ['M3 21h18', 'M5 21V5a1 1 0 0 1 1-1h7a1 1 0 0 1 1 1v16', 'M14 21V9h4a1 1 0 0 1 1 1v11', 'M8 8h2', 'M8 12h2', 'M8 16h2'],
  store: ['M4 9 5.3 4h13.4L20 9', 'M5 9v11h14V9', 'M4 9h16', 'M9 20v-6h6v6'],
  members: ['M12 15a6 6 0 1 0 0-12 6 6 0 0 0 0 12z', 'M8.5 13.5 7 22l5-3 5 3-1.5-8.5'],
  influencers: ['M11 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', 'M4 21v-1a6 6 0 0 1 6-6h2a6 6 0 0 1 5 2.6', 'M18 3l.8 1.9L21 6l-2.2.8L18 9l-.8-2.2L15 6l2.2-1.1z'],
  discount: ['M20 13 11 22l-9-9V4h7z', 'M8.5 8.5h.01', 'M14.5 11.5 10 16'],
  brand: ['M4 4h16v16H4z', 'M4 15l4-4 4 4 3-3 5 5', 'M9 9a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z'],
  mail: ['M3 5h18v14H3z', 'M3 6l9 7 9-7'],
  link: ['M10 13a5 5 0 0 0 7 0l2-2a5 5 0 0 0-7-7l-1 1', 'M14 11a5 5 0 0 0-7 0l-2 2a5 5 0 0 0 7 7l1-1'],

  // أفعال / أدوات
  search: ['M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16z', 'M21 21l-4.3-4.3'],
  bell: ['M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9', 'M13.7 21a2 2 0 0 1-3.4 0'],
  plus: ['M12 5v14', 'M5 12h14'],
  edit: ['M12 20h9', 'M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z'],
  trash: ['M3 6h18', 'M8 6V4h8v2', 'M19 6l-1 14H6L5 6', 'M10 11v6', 'M14 11v6'],
  check: ['M20 6 9 17l-5-5'],
  close: ['M18 6 6 18', 'M6 6l12 12'],
  chevron: ['M9 6l6 6-6 6'],
  'chevron-down': ['M6 9l6 6 6-6'],
  menu: ['M4 6h16', 'M4 12h16', 'M4 18h16'],
  filter: ['M3 5h18l-7 8v5l-4 2v-7z'],
  download: ['M12 3v12', 'M7 11l5 5 5-5', 'M4 21h16'],
  refresh: ['M21 12a9 9 0 1 1-3-6.7', 'M21 4v4h-4'],
  eye: ['M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z', 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z'],
  external: ['M14 4h6v6', 'M20 4l-9 9', 'M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5'],
  logout: ['M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4', 'M16 17l5-5-5-5', 'M21 12H9'],
}

export type IconName = keyof typeof ICON_PATHS

export const ICON_NAMES: string[] = Object.keys(ICON_PATHS)

export function hasIcon(name: string): boolean {
  return Object.prototype.hasOwnProperty.call(ICON_PATHS, name)
}
