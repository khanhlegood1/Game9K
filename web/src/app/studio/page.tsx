import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { signOut } from "@/app/login/actions";

export default async function StudioPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  const displayName = typeof user.user_metadata.display_name === "string"
    ? user.user_metadata.display_name
    : user.email ?? "Creator";

  return (
    <main className="site-shell" style={{ paddingTop: 48, paddingBottom: 80 }}>
      <header className="topbar">
        <Link className="brand" href="/"><span className="brand-mark">9K</span><span>GAME<span className="mint">9K</span></span></Link>
        <form action={signOut}><button className="button secondary" type="submit">Sign out</button></form>
      </header>
      <section className="culture-panel" style={{ marginTop: 48 }}>
        <p className="eyebrow">CREATOR WORKSPACE · EARLY ACCESS</p>
        <h2>Welcome, {displayName}.</h2>
        <p>Your account is authenticated. Game creation and uploads will be enabled after the ownership and version APIs are implemented.</p>
        <p><strong>Next:</strong> create your first game record, then upload an immutable build for isolated review.</p>
      </section>
    </main>
  );
}
