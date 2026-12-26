import { ChevronLeft } from "lucide-react"
import { useAppNavigate } from "@/hooks/use-app-navigate"
import { cn } from "@/lib/utils"

// Page title block from DESIGN.md: optional eyebrow, one Display title, optional pill action
export function PageTitle({ id, eyebrow, title, action, className }: {
  id?: string // of the h1
  eyebrow?: string
  title: string
  action?: React.ReactNode
  className?: string
}) {
  return (
    <section className={cn("flex items-end justify-between gap-4 pt-4 pb-6", className)}>
      <div className="min-w-0">
        {eyebrow && <p className="text-sm text-muted-foreground">{eyebrow}</p>}
        <h1 id={id} className="text-[32px] font-bold leading-[1.1] tracking-[-0.02em]">{title}</h1>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </section>
  )
}

// First on every pushed page: Back on the left, an optional action on the right; stays at the top while scrolling
export function PushedBar({ action }: { action?: React.ReactNode }) {
  const { back } = useAppNavigate()
  return (
    <div className="sticky top-0 z-10 -mx-6 flex min-h-[60px] items-center justify-between gap-4 bg-background px-6 py-2">
      <button
        type="button"
        onClick={back}
        className="-ml-2 inline-flex h-11 items-center gap-1 rounded-full pl-1 pr-3 text-[15px] font-semibold hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
      >
        <ChevronLeft aria-hidden className="size-5" />Back
      </button>
      {action}
    </div>
  )
}

// Surface pill used for page-level actions and selectors. onCard: it sits on a card, whose colour it would share
export function PillButton({ className, onCard, ...props }: React.ComponentProps<'button'> & { onCard?: boolean }) {
  return (
    <button
      type="button"
      className={cn(
        "inline-flex h-11 items-center gap-2 rounded-full px-[18px] text-[15px] font-semibold transition-colors disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [&_svg]:size-[18px]",
        onCard ? "bg-muted hover:bg-border" : "bg-card shadow-resting hover:bg-muted",
        className
      )}
      {...props}
    />
  )
}
