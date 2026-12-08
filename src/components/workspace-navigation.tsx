"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  Award, BarChart3, Bell, BookOpenText, CalendarDays, CheckSquare2, ChevronRight,
  CircleDollarSign, Goal, Leaf, LogOut, Menu, Settings2, Sparkles, Target, X,
} from "lucide-react";
import { signOutAction } from "@/app/actions/auth";

const sections = [
  {
    label: "Workspace",
    items: [
      { href: "/dashboard", label: "Overview", icon: BarChart3 },
      { href: "/goals", label: "Goals", icon: Target },
      { href: "/tasks", label: "Tasks", icon: CheckSquare2 },
      { href: "/habits", label: "Habits", icon: Sparkles },
      { href: "/settings/pillars", label: "Pillars", icon: Goal },
    ],
  },
  {
    label: "Your growth",
    items: [
      { href: "/achievements", label: "Achievements", icon: Award },
      { href: "/journal", label: "Journal", icon: BookOpenText },
      { href: "/calendar", label: "Calendar", icon: CalendarDays },
      { href: "/reviews", label: "Reviews", icon: BookOpenText },
      { href: "/notifications", label: "Notifications", icon: Bell },
    ],
  },
  {
    label: "Money & insights",
    items: [
      { href: "/finance", label: "Finance", icon: CircleDollarSign },
      { href: "/finance/transactions", label: "Transactions", icon: ChevronRight },
      { href: "/reports", label: "Reports", icon: BarChart3 },
    ],
  },
];

function initials(name?: string | null) {
  const words = name?.trim().split(/\s+/).filter(Boolean) ?? [];
  return words.length ? words.slice(0, 2).map((word) => word[0]?.toUpperCase()).join("") : "G";
}

function NavigationLinks({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  useEffect(() => {
    let active = true;
    const refreshCount = async () => {
      try {
        const response = await fetch("/api/notifications/unread", { cache: "no-store" });
        if (!response.ok) return;
        const data = await response.json();
        if (active) setUnreadNotifications(Number(data.unread) || 0);
      } catch { /* The inbox remains available if the count endpoint is offline. */ }
    };
    void refreshCount();
    const timer = window.setInterval(() => { void refreshCount(); }, 60_000);
    return () => { active = false; window.clearInterval(timer); };
  }, [pathname]);
  return <nav aria-label="Main navigation" className="space-y-5">
    {sections.map((section) => <div key={section.label}>
      <p className="mb-2 px-3 text-[11px] font-bold uppercase tracking-[.17em] text-white/40">{section.label}</p>
      <div className="space-y-1">{section.items.map((item) => {
        const active = pathname === item.href || (item.href !== "/dashboard" && item.href !== "/finance" && pathname.startsWith(`${item.href}/`));
        const Icon = item.icon;
        return <Link key={item.href} href={item.href} onClick={onNavigate} aria-current={active ? "page" : undefined}
          className={`group flex min-h-11 items-center gap-3 rounded-xl px-3 py-2.5 text-[14px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d9f45b] ${active ? "bg-white text-[#222329] shadow-sm" : "text-white/70 hover:bg-white/8 hover:text-white"}`}>
          <Icon size={18} strokeWidth={active ? 2.2 : 1.8} className={active ? "text-[#394221]" : "text-white/60 group-hover:text-[#d9f45b]"}/>
          <span className="flex-1">{item.label}</span>{item.href === "/notifications" && unreadNotifications > 0 && <span aria-label={`${unreadNotifications} unread`} className="min-w-5 rounded-full bg-[#d9f45b] px-1.5 py-0.5 text-center text-[11px] font-bold text-[#27282e]">{unreadNotifications > 99 ? "99+" : unreadNotifications}</span>}{active && <span className="size-2 rounded-full bg-[#c7eb47]"/>}
        </Link>;
      })}</div>
    </div>)}
    <div>
      <p className="mb-2 px-3 text-[11px] font-bold uppercase tracking-[.17em] text-white/40">Account</p>
      <Link href="/settings" onClick={onNavigate} aria-current={pathname === "/settings" ? "page" : undefined}
        className={`flex min-h-11 items-center gap-3 rounded-xl px-3 py-2.5 text-[14px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d9f45b] ${pathname === "/settings" ? "bg-white text-[#222329]" : "text-white/70 hover:bg-white/8 hover:text-white"}`}>
        <Settings2 size={18}/><span>Settings</span>
      </Link>
    </div>
  </nav>;
}

function Brand({ compact = false }: { compact?: boolean }) {
  return <Link href="/dashboard" className={`flex items-center gap-3 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#d9f45b] ${compact ? "" : "mb-8"}`}>
    <span className="grid size-10 shrink-0 place-items-center rounded-[14px] bg-[#d9f45b] text-[#26282a]"><Leaf size={19} strokeWidth={2.2}/></span>
    <span><span className="block text-[15px] font-extrabold tracking-[.21em] text-white">GROWTH</span><span className="mt-0.5 block text-[10px] font-medium tracking-[.12em] text-white/45">PERSONAL SPACE</span></span>
  </Link>;
}

export function WorkspaceNavigation({ displayName }: { displayName?: string | null }) {
  const [open, setOpen] = useState(false);
  const drawerRef = useRef<HTMLElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const pathname = usePathname();
  const isQuickRoute = ["/dashboard", "/goals", "/tasks", "/finance"].some((href) => pathname === href || pathname.startsWith(`${href}/`));
  useEffect(() => {
    if (!open) return;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const fallbackFocus = menuButtonRef.current;
    const focusableItems = () => Array.from(drawerRef.current?.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])') ?? []);
    focusableItems()[0]?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") { setOpen(false); return; }
      if (event.key !== "Tab") return;
      const items = focusableItems();
      if (!items.length) return;
      if (event.shiftKey && document.activeElement === items[0]) { event.preventDefault(); items.at(-1)?.focus(); }
      else if (!event.shiftKey && document.activeElement === items.at(-1)) { event.preventDefault(); items[0]?.focus(); }
    };
    document.addEventListener("keydown", onKeyDown);
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", onKeyDown); document.body.style.overflow = ""; if (previousFocus?.isConnected) previousFocus.focus(); else fallbackFocus?.focus(); };
  }, [open]);

  return <>
    <aside className="growth-sidebar fixed inset-y-0 left-0 z-40 hidden w-[264px] flex-col bg-[#24252a] px-4 py-6 text-white lg:flex">
      <div className="px-2"><Brand/></div>
      <div className="min-h-0 flex-1 overflow-y-auto px-1 pb-4 [scrollbar-width:thin] [scrollbar-color:#55565d_transparent]"><NavigationLinks/></div>
      <Link href="/reports" className="mt-3 rounded-2xl bg-gradient-to-br from-[#d9f45b] to-[#c4f0d9] p-4 text-[#27292b] transition hover:brightness-105">
        <span className="flex items-center gap-2 text-[13px] font-bold"><Sparkles size={16}/> Grow with intention</span>
        <span className="mt-1.5 block text-[12px] leading-relaxed text-[#454d37]">Your progress, plans and reflections in one place.</span>
        <span className="mt-3 inline-flex items-center gap-1 text-[12px] font-bold">View your reports <ChevronRight size={14}/></span>
      </Link>
      <div className="mt-4 flex items-center gap-3 border-t border-white/10 px-2 pt-4">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[#c6b5f4] text-[13px] font-bold text-[#2c2936]">{initials(displayName)}</span>
        <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-white/90">{displayName?.trim() || "Your account"}</span>
        <form action={signOutAction}><button aria-label="Sign out" title="Sign out" className="grid size-9 place-items-center rounded-lg text-white/60 transition hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-[#d9f45b]"><LogOut size={17}/></button></form>
      </div>
    </aside>

    <header className="mb-5 flex min-h-[58px] items-center justify-between rounded-2xl bg-[#24252a] px-4 py-2.5 text-white shadow-sm lg:hidden">
      <Brand compact/>
      <button ref={menuButtonRef} type="button" aria-label="Open navigation" aria-controls="growth-mobile-navigation" aria-expanded={open} onClick={() => setOpen(true)} className="grid size-10 place-items-center rounded-xl bg-white/10 text-white transition hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-[#d9f45b]"><Menu size={20}/></button>
    </header>

    {open && <div className="fixed inset-0 z-50 bg-[#17181c]/55 backdrop-blur-[2px] lg:hidden" onMouseDown={(event) => { if (event.target === event.currentTarget) setOpen(false); }}>
      <aside ref={drawerRef} id="growth-mobile-navigation" role="dialog" aria-modal="true" aria-label="Navigation menu" className="flex h-full w-[min(88vw,340px)] flex-col bg-[#24252a] px-4 py-5 text-white shadow-2xl">
        <div className="mb-7 flex items-center justify-between px-2"><Brand compact/><button type="button" aria-label="Close navigation" onClick={() => setOpen(false)} className="grid size-10 place-items-center rounded-xl text-white/70 hover:bg-white/10 hover:text-white"><X size={19}/></button></div>
        <div className="min-h-0 flex-1 overflow-y-auto px-1"><NavigationLinks onNavigate={() => setOpen(false)}/></div>
        <div className="mt-4 flex items-center gap-3 border-t border-white/10 px-2 pt-4"><span className="grid size-9 place-items-center rounded-full bg-[#c6b5f4] text-[13px] font-bold text-[#2c2936]">{initials(displayName)}</span><span className="min-w-0 flex-1 truncate text-sm font-semibold">{displayName?.trim() || "Your account"}</span><form action={signOutAction}><button className="rounded-lg px-3 py-2 text-xs font-semibold text-white/70 hover:bg-white/10 hover:text-white">Sign out</button></form></div>
      </aside>
    </div>}

    <nav aria-label="Quick navigation" className="growth-mobile-bottom fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-[var(--line)] bg-[var(--paper)]/95 px-1 pt-1.5 shadow-[0_-8px_28px_-24px_#24252a] backdrop-blur-lg md:hidden">
      {[
        { href: "/dashboard", label: "Home", icon: BarChart3 },
        { href: "/goals", label: "Goals", icon: Target },
        { href: "/tasks", label: "Tasks", icon: CheckSquare2 },
        { href: "/finance", label: "Finance", icon: CircleDollarSign },
      ].map((item) => {
        const active = pathname === item.href || (item.href !== "/dashboard" && pathname.startsWith(`${item.href}/`));
        const Icon = item.icon;
        return <Link key={item.href} href={item.href} aria-current={active ? "page" : undefined} className={`flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-semibold ${active ? "text-[var(--forest)]" : "text-[var(--muted)]"}`}><Icon size={18} strokeWidth={active ? 2.4 : 1.8}/><span>{item.label}</span></Link>;
      })}
      <button type="button" aria-label="Open all sections" aria-controls="growth-mobile-navigation" aria-expanded={open} onClick={() => setOpen(true)} className={`flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-semibold ${open || !isQuickRoute ? "text-[var(--forest)]" : "text-[var(--muted)]"}`}><Menu size={18}/><span>More</span></button>
    </nav>
  </>;
}
