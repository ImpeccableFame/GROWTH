import Link from "next/link";

const sections = [
  { href: "/finance", label: "Overview" },
  { href: "/finance/transactions", label: "Transactions" },
  { href: "/finance/budgets", label: "Budgets" },
  { href: "/finance/savings", label: "Savings" },
];

export function FinanceNavigation({ current }: { current: string }) {
  return <nav aria-label="Finance sections" className="mt-6 flex gap-2 overflow-x-auto border-b border-[var(--line)] pb-3">
    {sections.map((item) => <Link key={item.href} href={item.href} aria-current={current === item.href ? "page" : undefined}
      className={`shrink-0 rounded-xl px-4 py-2.5 text-sm font-semibold transition ${current === item.href ? "bg-[var(--forest)] text-white" : "text-[var(--muted)] hover:bg-[var(--paper)] hover:text-[var(--foreground)]"}`}>
      {item.label}
    </Link>)}
  </nav>;
}
