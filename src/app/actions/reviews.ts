"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { requireWorkspaceContext } from "@/lib/workspace-context";

const reviewSchema = z.object({
  reviewType: z.enum(["monthly", "annual"]),
  year: z.coerce.number().int().min(2000).max(2200),
  month: z.coerce.number().int().min(1).max(12).optional(),
  accomplishments: z.string().trim().min(1).max(5000),
  biggestAchievement: z.string().trim().max(3000).default(""),
  goalsProgress: z.string().trim().max(3000).default(""),
  struggles: z.string().trim().max(3000).default(""),
  lessonsLearned: z.string().trim().max(3000).default(""),
  improvements: z.string().trim().max(3000).default(""),
  nextPriorities: z.string().trim().max(3000).default(""),
});

export async function saveReviewAction(formData: FormData) {
  const parsed = reviewSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) redirect("/reviews?error=invalid");
  const month = parsed.data.reviewType === "monthly" ? parsed.data.month : 1;
  if (!month) redirect("/reviews?error=invalid");
  const periodStart = parsed.data.reviewType === "annual"
    ? `${parsed.data.year}-01-01`
    : `${parsed.data.year}-${String(month).padStart(2, "0")}-01`;
  const lastDay = parsed.data.reviewType === "annual"
    ? `${parsed.data.year}-12-31`
    : `${parsed.data.year}-${String(month).padStart(2, "0")}-${String(new Date(Date.UTC(parsed.data.year, month, 0)).getUTCDate()).padStart(2, "0")}`;

  const { supabase, workspaceId } = await requireWorkspaceContext();
  const { error } = await supabase.rpc("save_review", {
    target_workspace: workspaceId,
    target_review_type: parsed.data.reviewType,
    target_period_start: periodStart,
    target_period_end: lastDay,
    answer_accomplishments: parsed.data.accomplishments,
    answer_biggest_achievement: parsed.data.biggestAchievement,
    answer_goals_progress: parsed.data.goalsProgress,
    answer_struggles: parsed.data.struggles,
    answer_lessons_learned: parsed.data.lessonsLearned,
    answer_improvements: parsed.data.improvements,
    answer_next_priorities: parsed.data.nextPriorities,
  });
  if (error) redirect("/reviews?error=save");
  redirect(`/reviews?type=${parsed.data.reviewType}&year=${parsed.data.year}&month=${month}&saved=1`);
}
