"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

function callbackUrl(next: string) {
  const origin = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
  const url = new URL("/auth/callback", origin);
  url.searchParams.set("next", next);
  return url.toString();
}

function emailValue(formData: FormData) {
  return String(formData.get("email") ?? "").trim().toLowerCase();
}

export async function signIn(formData: FormData) {
  const email = emailValue(formData);
  const password = String(formData.get("password") ?? "");
  if (!email || !password) redirect("/login?error=missing-fields");

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) redirect("/login?error=invalid-credentials");
  redirect("/studio");
}

export async function signUp(formData: FormData) {
  const email = emailValue(formData);
  const password = String(formData.get("password") ?? "");
  const displayName = String(formData.get("display_name") ?? "").trim().slice(0, 60);
  if (!email || password.length < 10) redirect("/login?error=invalid-signup");

  const supabase = await createClient();
  const { error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { display_name: displayName },
      emailRedirectTo: callbackUrl("/studio")
    }
  });

  if (error) redirect("/login?error=signup-failed");
  redirect("/login?message=check-email");
}

export async function signInWithGoogle() {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: callbackUrl("/studio") }
  });
  if (error || !data.url) redirect("/login?error=oauth-unavailable");
  redirect(data.url);
}

export async function sendMagicLink(formData: FormData) {
  const email = emailValue(formData);
  if (!email) redirect("/login?error=missing-fields");

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: {
      emailRedirectTo: callbackUrl("/studio"),
      shouldCreateUser: false
    }
  });
  if (error) redirect("/login?error=magic-link-failed");
  redirect("/login?message=check-magic-link");
}

export async function requestPasswordReset(formData: FormData) {
  const email = emailValue(formData);
  if (!email) redirect("/login?error=missing-fields");

  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: callbackUrl("/account/reset-password")
  });
  if (error) redirect("/login?error=password-reset-failed");
  // Keep the response generic so the UI does not disclose account existence.
  redirect("/login?message=check-reset-email");
}

export async function updatePassword(formData: FormData) {
  const password = String(formData.get("password") ?? "");
  const confirmation = String(formData.get("confirm_password") ?? "");
  if (password.length < 10 || password !== confirmation) {
    redirect("/account/reset-password?error=invalid-password");
  }

  const supabase = await createClient();
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) redirect("/login?error=reset-session-expired");

  const { error } = await supabase.auth.updateUser({ password });
  if (error) redirect("/account/reset-password?error=password-update-failed");
  redirect("/studio?message=password-updated");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/");
}
