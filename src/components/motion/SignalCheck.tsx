/** لحظة الوصول: علامة تُرسم، ثم تنطلق منها إشارة إلى قنوات النشر. */
export default function SignalCheck({ className = 'mx-auto h-44 w-44' }: { className?: string }) {
  return (
    <svg viewBox="0 0 200 200" fill="none" aria-hidden="true" className={className}>
      <circle className="signal-wave" cx="100" cy="100" r="84" stroke="#C9A961" strokeWidth="2" opacity="0" style={{ animationDelay: '.55s' }} />
      <circle className="signal-ring" cx="100" cy="100" r="58" stroke="#C9A961" strokeOpacity=".5" strokeWidth="1.5" style={{ animationDelay: '.55s' }} />
      <circle className="signal-ring" cx="100" cy="100" r="82" stroke="#C9A961" strokeOpacity=".25" strokeWidth="1.5" style={{ animationDelay: '.68s' }} />
      {[[158, 42], [42, 42], [42, 158], [158, 158]].map(([x, y], index) => (
        <circle key={index} className="signal-node" cx={x} cy={y} r="7" fill="#C9A961" style={{ animationDelay: `${0.7 + index * 0.07}s` }} />
      ))}
      <circle className="signal-disc" cx="100" cy="100" r="38" fill="#14366E" />
      <path className="signal-check" d="m83 101 12 12 23-25" pathLength="1" stroke="#fff" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
