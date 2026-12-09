"use client";

import { useMemo, useState } from "react";
import { moneyFromMinor } from "@/lib/finance/money";

type Category = { id: string; name: string; color: string; amount: number };
const safeColor = (value: string) => /^#[\da-f]{6}$/i.test(value) ? value : "#65836a";

export function ExpenseDonut({ categories, total, currency }: { categories: Category[]; total: number; currency: string }) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = categories.find((item) => item.id === selectedId) ?? null;
  const background = useMemo(() => {
    const { stops } = categories.reduce<{ position:number; stops:string[] }>((state,item)=>{
      const begin=state.position;
      const position=begin+item.amount/(total||1)*100;
      return {position,stops:[...state.stops,`${safeColor(item.color)} ${begin.toFixed(2)}% ${position.toFixed(2)}%`]};
    },{position:0,stops:[]});
    return stops.length ? `conic-gradient(${stops.join(",")})` : "#e7e6ed";
  }, [categories, total]);

  return <div className="mt-5 grid items-center gap-6 sm:grid-cols-[minmax(150px,.8fr)_1.2fr]">
    <div className="mx-auto grid size-44 place-items-center rounded-full" style={{ background }} role="img" aria-label="Interactive monthly expense distribution chart">
      <div className="grid size-28 place-items-center rounded-full bg-[var(--paper)] px-2 text-center"><span><span className="block text-xs text-[var(--muted)]">{selected?.name ?? "Expenses"}</span><strong className="mt-1 block text-sm text-[var(--forest)]">{moneyFromMinor(selected?.amount ?? total,currency)}</strong>{selected&&<span className="text-xs text-[var(--muted)]">{total>0?Math.round(selected.amount/total*100):0}%</span>}</span></div>
    </div>
    <ul className="space-y-2">{categories.slice(0,8).map((item)=>{const active=selectedId===item.id;return <li key={item.id}><button type="button" aria-pressed={active} onClick={()=>setSelectedId(active?null:item.id)} className={`flex min-h-11 w-full items-center justify-between gap-3 rounded-xl px-3 text-left text-sm transition ${active?"bg-[var(--background)] ring-1 ring-[var(--line)]":"hover:bg-[var(--background)]"}`}><span className="flex min-w-0 items-center gap-2"><i className="size-3 shrink-0 rounded-full" style={{backgroundColor:safeColor(item.color)}}/><span className="truncate">{item.name}</span></span><span className="shrink-0 text-right"><strong>{total>0?Math.round(item.amount/total*100):0}%</strong><span className="ml-2 text-xs text-[var(--muted)]">{moneyFromMinor(item.amount,currency)}</span></span></button></li>})}</ul>
  </div>;
}
