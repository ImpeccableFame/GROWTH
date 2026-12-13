"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, ArrowRight } from "lucide-react";

type DashboardHeroProps = {
  dateLabel: string;
  greeting: string;
  firstName: string;
  planTitle: string | null;
  planVision: string | null;
  tasksDueToday: number | null;
  nextTaskTitle: string | null;
  completedHabitsToday: number | null;
  activeHabits: number | null;
};

export function DashboardHero({
  dateLabel,
  greeting,
  firstName,
  planTitle,
  planVision,
  tasksDueToday,
  nextTaskTitle,
  completedHabitsToday,
  activeHabits,
}: DashboardHeroProps) {
  const [activeSlide, setActiveSlide] = useState(0);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);

  const slides = useMemo(() => {
    const taskTitle = tasksDueToday === null
      ? "Your next step is still yours to choose."
      : tasksDueToday
        ? "Let’s take today one step at a time."
        : "A clear day is room to choose.";
    const taskMessage = tasksDueToday === null
      ? "Your tasks aren’t available right now. You can still choose one small priority for today."
      : tasksDueToday
        ? `${tasksDueToday} ${tasksDueToday === 1 ? "task is" : "tasks are"} due today${nextTaskTitle ? ` · Begin with ${nextTaskTitle}.` : ". Begin with the one that matters most."}`
        : "Nothing is due today. What would make today feel meaningful?";
    const habitTitle = completedHabitsToday === null || activeHabits === null
      ? "Your progress is still yours."
      : activeHabits > 0
        ? "Every check-in counts."
        : "Start with one small rhythm.";
    const habitMessage = completedHabitsToday === null || activeHabits === null
      ? "Your habit activity isn’t available right now. Keep showing up in small ways."
      : activeHabits > 0
        ? `${completedHabitsToday} of ${activeHabits} active ${activeHabits === 1 ? "habit has" : "habits have"} a check-in today. Consistency grows each time you return.`
        : "Choose a habit that fits your real day, not an ideal one.";

    return [
      {
        label: "YOUR INTENTION",
        title: planVision?.trim() ? "Let your year be guided by what matters." : "You don’t have to do it all today.",
        message: planVision?.trim() || "Take one small step toward the life you’re building. Your plan is here whenever you need to find your direction.",
      },
      { label: "TODAY’S FOCUS", title: taskTitle, message: taskMessage },
      { label: "YOUR RHYTHM", title: habitTitle, message: habitMessage },
    ];
  }, [activeHabits, completedHabitsToday, nextTaskTitle, planVision, tasksDueToday]);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    if (reducedMotion || hovered || focused || slides.length < 2) return;
    const timer = window.setInterval(() => setActiveSlide((current) => (current + 1) % slides.length), 8000);
    return () => window.clearInterval(timer);
  }, [focused, hovered, reducedMotion, slides.length]);

  function showSlide(index: number) {
    setActiveSlide((index + slides.length) % slides.length);
  }

  const slide = slides[activeSlide] ?? slides[0];

  return (
    <section
      aria-label="Your growth focus"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocusCapture={() => setFocused(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocused(false);
      }}
      className="relative mt-7 grid overflow-hidden rounded-[28px] bg-[#24252a] p-6 text-white shadow-[0_20px_55px_-38px_#25252a] sm:p-9 xl:grid-cols-[minmax(0,1fr)_260px] xl:gap-8"
    >
      <div aria-hidden="true" className="pointer-events-none absolute -right-16 -top-28 size-80 rounded-full bg-[#c6b5f4]/15 blur-3xl" />
      <div aria-hidden="true" className="pointer-events-none absolute -bottom-36 left-1/3 size-64 rounded-full bg-[#d9f45b]/10 blur-3xl" />
      <div className="relative z-10 flex min-w-0 flex-col py-1">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] font-bold uppercase tracking-[.16em] text-white/55">
          <span>{dateLabel}</span><span className="text-[#d9f45b]">·</span><span>Your personal growth space</span>
        </p>
        <h1 className="mt-5 font-sans text-[36px] font-bold leading-[1.08] tracking-[-.045em] sm:text-[48px]">
          {greeting}, <span className="text-[#d9f45b]">{firstName}.</span>
        </h1>
        <div className="mt-4 min-h-[100px] max-w-2xl" aria-live="off" aria-atomic="true">
          <p className="text-[10px] font-bold uppercase tracking-[.17em] text-[#c6b5f4]">{slide.label}</p>
          <div key={activeSlide} className="hero-message-in">
            <h2 className="mt-1 font-serif text-[21px] leading-tight text-white sm:text-[23px]">{slide.title}</h2>
            <p className="mt-1.5 line-clamp-2 text-[14px] leading-relaxed text-white/70">{slide.message}</p>
          </div>
        </div>
        <div className="mt-auto flex flex-wrap items-center justify-between gap-3 pt-4">
          {planTitle ? <p className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3.5 py-2 text-[13px] font-medium text-white/85"><span className="size-2 rounded-full bg-[#d9f45b]" />{planTitle}</p> : <p className="inline-flex rounded-full border border-white/15 bg-white/5 px-3.5 py-2 text-[13px] text-white/75">No active annual plan yet</p>}
          <div className="flex items-center gap-2" role="group" aria-label="Growth focus messages">
            <button type="button" onClick={() => showSlide(activeSlide - 1)} aria-label="Previous focus message" className="grid size-9 place-items-center rounded-full border border-white/15 text-white/75 transition hover:bg-white/10 hover:text-white"><ArrowLeft size={15}/></button>
            <div className="flex items-center gap-1.5" role="img" aria-label={`Message ${activeSlide + 1} of ${slides.length}`}>
              {slides.map((item, index) => <span key={item.label} className={`h-2 rounded-full transition-all ${activeSlide === index ? "w-5 bg-[#d9f45b]" : "w-2 bg-white/35"}`} />)}
            </div>
            <button type="button" onClick={() => showSlide(activeSlide + 1)} aria-label="Next focus message" className="grid size-9 place-items-center rounded-full border border-white/15 text-white/75 transition hover:bg-white/10 hover:text-white"><ArrowRight size={15}/></button>
          </div>
        </div>
      </div>
      <aside aria-label="Today at a glance" className="relative z-10 mt-6 flex flex-col rounded-2xl border border-white/10 bg-white/[.06] p-5 xl:mt-0 xl:justify-between">
        <div className="flex items-center justify-between gap-2"><p className="text-[11px] font-bold uppercase tracking-[.16em] text-white/45">Today at a glance</p><span aria-hidden="true" className="size-2 rounded-full bg-[#d9f45b]" /></div>
        <div className="mt-5"><p className="font-sans text-[38px] font-bold tracking-[-.04em] text-white">{tasksDueToday === null ? "—" : tasksDueToday}</p><p className="text-[13px] text-white/55">tasks due today</p></div>
        <div className="mt-5 border-t border-white/10 pt-4"><p className="text-[22px] font-bold text-[#c6b5f4]">{completedHabitsToday === null ? "—" : completedHabitsToday}</p><p className="mt-0.5 text-[13px] text-white/55">habit check-ins today</p></div>
      </aside>
    </section>
  );
}
