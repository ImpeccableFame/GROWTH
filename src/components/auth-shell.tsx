import Link from "next/link";
import type { ReactNode } from "react";
import { Leaf } from "lucide-react";

export function AuthShell({ eyebrow, title, description, children }: {
  eyebrow: string;
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <main className="growth-grid flex min-h-screen items-center justify-center px-4 py-8 sm:px-8 sm:py-12">
      <section className="w-full max-w-[540px] rounded-[28px] border border-[var(--line)] bg-[var(--paper)] p-7 shadow-[0_24px_80px_rgba(24,50,34,.1)] sm:p-11">
        <Link href="/" className="inline-flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-xl bg-[var(--forest)] text-[var(--gold)]"><Leaf size={18}/></span>
          <span className="text-[15px] font-semibold tracking-[.22em] text-[var(--forest)]">GROWTH</span>
        </Link>
        <div className="mt-10 text-[14px] font-semibold uppercase tracking-[.2em] text-[#8b7137]">{eyebrow}</div>
        <h1 className="mt-4 font-serif text-[36px] font-normal leading-[1.12] tracking-[-.035em] text-[var(--forest)] sm:text-[42px]">{title}</h1>
        <p className="mt-3 text-[15px] leading-relaxed text-[#616a62]">{description}</p>
        <div className="mt-8">{children}</div>
        <div className="mt-9 border-t border-[var(--line)] pt-5 text-center text-[14px] tracking-wide text-[var(--muted)]">Growing intentionally. Living purposefully.</div>
      </section>
    </main>
  );
}

