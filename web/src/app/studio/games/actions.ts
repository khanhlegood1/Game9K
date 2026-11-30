"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

const categories = new Set(["general", "math", "science", "language", "logic", "coding", "arts", "history"]);
const ageRatings = new Set(["all", "3+", "6+", "9+", "12+", "16+"]);

function readGameFields(formData: FormData, errorPath: string) {
  const title = String(formData.get("title") ?? "").trim();
  const slugInput = String(formData.get("slug") ?? "").trim().toLowerCase();
  const slug = (slugInput || title)
    .normalize("NFKD")
    .replace(/[\\u0300-\\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  const shortDescription = String(formData.get("short_description") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();
  const category = String(formData.get("category") ?? "general");
  const ageRating = String(formData.get("age_rating") ?? "all");
  const learningObjectives = String(formData.get("learning_objectives") ?? "")
    .split("\\n").map((item) => item.trim()).filter(Boolean).slice(0, 10);

  if (title.length < 1 || title.length > 100) redirect(`${errorPath}?error=title`);
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length > 80) redirect(`${errorPath}?error=slug`);
  if (!categories.has(category) || !ageRatings.has(ageRating)) redirect(`${errorPath}?error=metadata`);

  return {
    title, slug, short_description: shortDescription.slice(0, 180),
    description: description.slice(0, 10000), category, age_rating: ageRating,
    learning_objectives: learningObjectives
  };
}

async function requireDeveloper() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: roles, error } = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", user.id);
  if (error) redirect("/studio?error=access-check");
  if (!roles?.some(({ role }) => role === "developer" || role === "admin")) {
    redirect("/studio?error=developer-access");
  }
  return { supabase, user };
}

export async function createGame(formData: FormData) {
  const { supabase, user } = await requireDeveloper();
  const fields = readGameFields(formData, "/studio/games/new");
  const { data, error } = await supabase.from("games").insert({
    ...fields, owner_id: user.id, status: "draft", published_version_id: null
  }).select("id").single();

  if (error) {
    if (error.code === "23505") redirect("/studio/games/new?error=slug-taken");
    redirect("/studio/games/new?error=save");
  }

  revalidatePath("/studio");
  revalidatePath("/studio/games");
  redirect(`/studio/games/${data.id}?created=1`);
}

export async function updateGame(formData: FormData) {
  const { supabase, user } = await requireDeveloper();
  const id = String(formData.get("id") ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(id)) redirect("/studio/games?error=invalid-id");
  const fields = readGameFields(formData, `/studio/games/${id}`);
  const { data, error } = await supabase.from("games")
    .update(fields)
    .eq("id", id)
    .eq("owner_id", user.id)
    .select("id")
    .maybeSingle();

  if (error) {
    if (error.code === "23505") redirect(`/studio/games/${id}?error=slug-taken`);
    redirect(`/studio/games/${id}?error=save`);
  }
  if (!data) redirect("/studio/games?error=not-editable");

  revalidatePath("/studio");
  revalidatePath("/studio/games");
  revalidatePath(`/studio/games/${id}`);
  redirect(`/studio/games/${id}?saved=1`);
}
