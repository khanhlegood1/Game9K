import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { updatePassword } from "@/app/login/actions";

type ResetPasswordPageProps = {
  searchParams: Promise<{ error?: string }>;
};

export default async function ResetPasswordPage({ searchParams }: ResetPasswordPageProps) {
  const params = await searchParams;
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();

  if (error || !user) redirect("/login?error=reset-session-expired");

  return (
    <main className="site-shell" style={{ maxWidth: 520, paddingTop: 80, paddingBottom: 80 }}>
      <Link className="brand" href="/"><span className="brand-mark">9K</span><span>GAME<span className="mint">9K</span></span></Link>
      <section className="culture-panel" style={{ marginTop: 40 }}>
        <p className="eyebrow">GAME9K ACCOUNT</p>
        <h2>Choose a new password</h2>
        {params.error === "invalid-password" && <p role="alert">Passwords must contain at least 10 characters and match.</p>}
        {params.error === "password-update-failed" && <p role="alert">Could not update your password. Request a new recovery email and try again.</p>}
        <form action={updatePassword} style={{ display: "grid", gap: 12 }}>
          <label htmlFor="new-password">New password</label>
          <input id="new-password" name="password" type="password" minLength={10} autoComplete="new-password" required />
          <label htmlFor="confirm-password">Confirm new password</label>
          <input id="confirm-password" name="confirm_password" type="password" minLength={10} autoComplete="new-password" required />
          <button className="button primary" type="submit">Update password</button>
        </form>
      </section>
    </main>
  );
}
