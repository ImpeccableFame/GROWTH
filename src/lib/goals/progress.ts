import type { Database } from "@/lib/database.types";

type Goal = Database["public"]["Tables"]["goals"]["Row"];
type Milestone = Database["public"]["Tables"]["milestones"]["Row"];
type Habit = Database["public"]["Tables"]["habits"]["Row"];
type HabitLog = Database["public"]["Tables"]["habit_logs"]["Row"];

function daysInclusive(from: string, to: string) {
  const first = Date.parse(`${from}T00:00:00Z`);
  const last = Date.parse(`${to}T00:00:00Z`);
  return Math.max(0, Math.floor((last - first) / 86_400_000) + 1);
}

function percent(value: number) {
  return Math.max(0, Math.min(100, value));
}

export function calculateGoalProgress(
  goal: Goal,
  milestones: Milestone[],
  habits: Habit[],
  logs: HabitLog[],
  today: string,
) {
  if (goal.measurement_type === "numeric") {
    if (!goal.target_value || goal.target_value <= 0) return 0;
    return percent(((goal.current_value ?? 0) / goal.target_value) * 100);
  }

  if (goal.measurement_type === "milestone") {
    if (!milestones.length) return 0;
    return percent((milestones.filter((milestone) => milestone.status === "completed").length / milestones.length) * 100);
  }

  if (goal.measurement_type === "binary") return goal.status === "completed" ? 100 : 0;
  if (goal.measurement_type === "qualitative") return percent(goal.manual_progress ?? 0);
  if (!habits.length) return 0;

  const logsByHabit = new Map<string, number>();
  for (const log of logs) {
    if (log.completed && log.logged_for <= today) logsByHabit.set(log.habit_id, (logsByHabit.get(log.habit_id) ?? 0) + 1);
  }

  let completedCount = 0;
  let expectedCount = 0;
  for (const habit of habits) {
    const start = habit.starts_on > (goal.starts_on ?? "0001-01-01") ? habit.starts_on : (goal.starts_on ?? habit.starts_on);
    const end = habit.ends_on && habit.ends_on < today ? habit.ends_on : today;
    const elapsedDays = daysInclusive(start, end);
    const periods = habit.frequency === "daily" ? elapsedDays : Math.ceil(elapsedDays / 7);
    expectedCount += periods * habit.target_per_period;
    completedCount += logsByHabit.get(habit.id) ?? 0;
  }

  return expectedCount > 0 ? percent((completedCount / expectedCount) * 100) : 0;
}

