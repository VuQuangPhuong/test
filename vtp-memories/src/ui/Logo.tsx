/** Logo: cuốn sách mở, hai trang lượn thành trái tim được khâu bằng một sợi chỉ; ba chấm là Ba, Mẹ và con. */
export function Mark({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden>
      <path d="M50 88C37 78 22 75 8 77V40c6-1 12-1 18 0C12 30 14 10 32 9c9 0 15 6 18 14 3-8 9-14 18-14 18 1 20 21 6 31 6-1 12-1 18 0v37c-14-2-29 1-42 11z" fill="currentColor" />
      <path d="M50 84V34" stroke="var(--bg,#FAF7F2)" strokeWidth="2.6" strokeDasharray="5 4" strokeLinecap="round" />
      <path d="M17 50c9-1 18 1 26 6M17 61c9-1 18 1 26 6M83 50c-9-1-18 1-26 6M83 61c-9-1-18 1-26 6" stroke="var(--bg,#FAF7F2)" strokeWidth="2" fill="none" strokeLinecap="round" opacity=".55" />
      <circle cx="37" cy="26" r="5" fill="var(--rose,#D9A7A0)" /><circle cx="63" cy="26" r="5" fill="var(--sage,#A8B5A2)" /><circle cx="50" cy="38" r="4" fill="var(--gold,#C6A96B)" />
    </svg>
  );
}
export function Logo({ compact }: { compact?: boolean }) {
  return <span className="inline-flex items-center gap-2.5"><Mark size={compact ? 34 : 40} /><span className="leading-none"><b className="font-display text-xl font-semibold tracking-tight">VTP</b> <span className="font-display text-xl">Memories</span></span></span>;
}
