/**
 * Back-to-menu. Mobile users couldn't find the old 11px text link and reached
 * for the browser's back button instead — leaving the site. On touch screens
 * this is a real bordered button with a ≥44px tap target; on desktop (md:) it
 * slims back down to the quiet text link the design wants.
 */
export default function BackButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      aria-label="Back to menu"
      className="inline-flex min-h-11 w-fit shrink-0 items-center gap-1 whitespace-nowrap border hairline bg-black/40 px-4 font-mono text-xs uppercase tracking-[0.25em] text-zinc-300 transition-colors hover:border-ink hover:text-ink md:min-h-0 md:border-0 md:bg-transparent md:px-0 md:text-[11px] md:text-zinc-400"
    >
      ← menu
    </button>
  );
}
