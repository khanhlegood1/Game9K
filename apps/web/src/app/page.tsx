import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import HomeDashboard from "./HomeDashboard";
import "./home-dashboard.css";

export const dynamic = "force-dynamic";

type GameRow = {
  id: string; slug: string; title: string; short_description: string | null;
  category: string | null; age_rating: string | null; learning_objectives: unknown;
};
type PathRow = {
  id: string; slug: string; title: string; description: string | null;
  topic: string | null; level: string | null;
};
type ProgramRow = { id: string; slug: string; title: string; summary: string | null };
type MilestoneRow = { id: string; program_id: string; status: string; starts_at: string; ends_at: string };

export default async function HomePage() {
  let games: {
    id: string; slug: string; title: string; description: string;
    category: string; ageRating: string; objectives: string[];
  }[] = [];
  let learningPaths: {
    id: string; slug: string; title: string; description: string;
    topic: string; level: string; steps: number;
  }[] = [];
  let launchpadPrograms: {
    id: string; slug: string; title: string; summary: string;
    milestones: number; openMilestones: number;
  }[] = [];
  let viewer = { authenticated: false, name: "Player" };

  try {
    const admin = createAdminClient();
    const [gameResult, pathResult, programResult] = await Promise.all([
      admin.from("games").select("id,slug,title,short_description,category,age_rating,learning_objectives")
        .eq("status", "published").not("published_version_id", "is", null)
        .order("updated_at", { ascending: false }).limit(60),
      admin.from("learning_paths").select("id,slug,title,description,topic,level")
        .eq("status", "published").order("created_at", { ascending: false }).limit(40),
      admin.from("launchpad_programs").select("id,slug,title,summary")
        .eq("status", "published").order("starts_at", { ascending: false }).limit(12)
    ]);

    games = ((gameResult.data || []) as GameRow[]).map((game) => ({
      id: game.id, slug: game.slug, title: game.title,
      description: game.short_description || "",
      category: game.category || "other", ageRating: game.age_rating || "",
      objectives: Array.isArray(game.learning_objectives)
        ? game.learning_objectives.filter((item): item is string => typeof item === "string").slice(0, 4)
        : []
    }));

    const paths = (pathResult.data || []) as PathRow[];
    const pathIds = paths.map((path) => path.id);
    const stepResult = pathIds.length
      ? await admin.from("learning_path_steps").select("path_id").in("path_id", pathIds)
      : { data: [] as { path_id: string }[] };
    const stepCounts = new Map<string, number>();
    for (const step of stepResult.data || []) stepCounts.set(step.path_id, (stepCounts.get(step.path_id) || 0) + 1);
    learningPaths = paths.map((path) => ({
      id: path.id, slug: path.slug, title: path.title,
      description: path.description || "", topic: path.topic || "Learning",
      level: path.level || "Beginner", steps: stepCounts.get(path.id) || 0
    }));

    const programs = (programResult.data || []) as ProgramRow[];
    const programIds = programs.map((program) => program.id);
    const milestoneResult = programIds.length
      ? await admin.from("launchpad_milestones").select("id,program_id,status,starts_at,ends_at")
        .in("program_id", programIds).in("status", ["open", "closed", "completed"])
      : { data: [] as MilestoneRow[] };

    // The dashboard's core catalog must not depend on the optional Launchpad clock RPC.
    // This is a request-scoped Server Component; the fallback is intentionally evaluated per request.
    // eslint-disable-next-line react-hooks/purity
    let now = Date.now();
    try {
      const clockResult = await admin.rpc("launchpad_server_time");
      const serverTime = Date.parse(String(clockResult.data || ""));
      if (!clockResult.error && Number.isFinite(serverTime)) now = serverTime;
      else console.warn("GAME9K Launchpad clock unavailable; hiding time-sensitive open counts");
    } catch (error) {
      console.warn("GAME9K Launchpad clock request failed; hiding time-sensitive open counts", error);
    }

    const milestones = (milestoneResult.data || []) as MilestoneRow[];
    launchpadPrograms = programs.map((program) => {
      const own = milestones.filter((milestone) => milestone.program_id === program.id);
      return {
        id: program.id, slug: program.slug, title: program.title,
        summary: program.summary || "",
        milestones: own.length,
        openMilestones: now === null ? 0 : own.filter((milestone) =>
          milestone.status === "open" && Date.parse(milestone.starts_at) <= now && Date.parse(milestone.ends_at) >= now
        ).length
      };
    });
  } catch (error) {
    console.error("GAME9K dashboard data could not be loaded", error);
  }

  try {
    const session = await createClient();
    const { data: { user } } = await session.auth.getUser();
    if (user) {
      const displayName = typeof user.user_metadata.display_name === "string"
        ? user.user_metadata.display_name
        : user.email || "Player";
      viewer = { authenticated: true, name: displayName };
    }
  } catch {
    // The public dashboard remains available when optional authentication is not configured.
  }

  return <HomeDashboard games={games} learningPaths={learningPaths} launchpadPrograms={launchpadPrograms} viewer={viewer} />;
}
