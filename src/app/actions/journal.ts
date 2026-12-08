"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { requireWorkspaceContext } from "@/lib/workspace-context";

const journalSchema = z.object({
  title: z.string().trim().min(2).max(160),
  content: z.string().trim().min(1).max(10000),
  entryType: z.enum(["daily", "gratitude", "spiritual", "weekly", "monthly", "lesson", "note"]),
  entryDate: z.iso.date(),
  mood: z.union([z.coerce.number().int().min(1).max(5), z.literal("")]).optional(),
  tags: z.string().trim().max(500).default(""),
});

function parseEntry(formData: FormData) {
  const parsed = journalSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return null;
  const tags = [...new Set(parsed.data.tags.split(",").map((tag) => tag.trim().toLocaleLowerCase()).filter(Boolean))];
  if (tags.length > 12 || tags.some((tag) => tag.length > 32)) return null;
  return { ...parsed.data, mood: parsed.data.mood === "" ? null : parsed.data.mood ?? null, tags };
}

export async function createJournalEntryAction(formData: FormData) {
  const entry = parseEntry(formData);
  if (!entry) redirect("/journal?error=invalid");
  const { supabase, userId, workspaceId } = await requireWorkspaceContext();
  const { error } = await supabase.from("journal_entries").insert({
    workspace_id: workspaceId,
    owner_id: userId,
    title: entry.title,
    content: entry.content,
    entry_type: entry.entryType,
    entry_date: entry.entryDate,
    mood: entry.mood,
    tags: entry.tags,
  });
  if (error) redirect("/journal?error=save");
  redirect("/journal?created=1");
}

export async function updateJournalEntryAction(formData: FormData) {
  const entryId = z.uuid().safeParse(formData.get("entryId"));
  const entry = parseEntry(formData);
  if (!entryId.success || !entry) redirect("/journal?error=invalid");
  const { supabase, userId, workspaceId } = await requireWorkspaceContext();
  const { data, error } = await supabase.from("journal_entries").update({
    title: entry.title,
    content: entry.content,
    entry_type: entry.entryType,
    entry_date: entry.entryDate,
    mood: entry.mood,
    tags: entry.tags,
  }).eq("id", entryId.data).eq("workspace_id", workspaceId).eq("owner_id", userId).select("id").maybeSingle();
  if (error || !data) redirect("/journal?error=save");
  redirect("/journal?updated=1");
}

export async function deleteJournalEntryAction(formData: FormData) {
  const entryId = z.uuid().safeParse(formData.get("entryId"));
  if (!entryId.success) redirect("/journal?error=invalid");
  const { supabase, userId, workspaceId } = await requireWorkspaceContext();
  const { data, error } = await supabase.from("journal_entries").delete().eq("id", entryId.data)
    .eq("workspace_id", workspaceId).eq("owner_id", userId).select("id").maybeSingle();
  if (error || !data) redirect("/journal?error=save");
  redirect("/journal?deleted=1");
}
