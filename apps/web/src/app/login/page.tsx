import Link from "next/link";
import { signIn, signUp } from "./actions";

type LoginPageProps = {
  searchParams: Promise<{ error?: string; message?: string }>;
};

const messages: Record<string, string> = {
  "missing-fields": "Enter your email and password.",
  "invalid-credentials": "Email or password is incorrect.",
  "invalid-signup": "Enter an email and a password with at least 10 characters.",
  "signup-failed": "Could not create the account. Check the email and try again.",
  "check-email": "Check your inbox to confirm your email before signing in."
};

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const params = await searchParams;
  return (
    <main className="site-shell" style={{ maxWidth: 520, paddingTop: 80, paddingBottom: 80 }}>
      <Link className="brand" href="/"><span className="brand-mark">9K</span><span>GAME<span className="mint">9K</span></span></Link>
      <section className="culture-panel" style={{ marginTop: 40 }}>
        <p className="eyebrow">GAME9K ACCOUNT</p>
        <h2>Welcome back.</h2>
        {params.error && <p role="alert">{messages[params.error] ?? "Something went wrong."}</p>}
        {params.message && <p role="status">{messages[params.message] ?? "Success."}</p>}
        <form action={signIn} style={{ display: "grid", gap: 12 }}>
          <label htmlFor="signin-email">Email</label>
          <input id="signin-email" name="email" type="email" autoComplete="email" required />
          <label htmlFor="signin-password">Password</label>
          <input id="signin-password" name="password" type="password" autoComplete="current-password" required />
          <button className="button primary" type="submit">Sign in</button>
        </form>
        <hr style={{ borderColor: "var(--line)", margin: "28px 0" }} />
        <h3>Create an account</h3>
        <form action={signUp} style={{ display: "grid", gap: 12 }}>
          <label htmlFor="signup-name">Display name</label>
          <input id="signup-name" name="display_name" type="text" maxLength={60} autoComplete="name" />
          <label htmlFor="signup-email">Email</label>
          <input id="signup-email" name="email" type="email" autoComplete="email" required />
          <label htmlFor="signup-password">Password (at least 10 characters)</label>
          <input id="signup-password" name="password" type="password" minLength={10} autoComplete="new-password" required />
          <button className="button secondary" type="submit">Create account</button>
        </form>
      </section>
    </main>
  );
}
