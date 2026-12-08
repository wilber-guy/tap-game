"use server";

import { redirect } from "next/navigation";
import { signIn, signOut, type Scope } from "@/lib/server/gate";

export async function signInAction(_prev: { message: string } | null, form: FormData): Promise<{ message: string }> {
  const scope = (form.get("scope") === "admin" ? "admin" : "beta") as Scope;
  const password = String(form.get("password") ?? "");
  const next = String(form.get("next") ?? "/");
  if (!password) return { message: "Enter the password." };
  const ok = await signIn(scope, password);
  if (!ok) return { message: "That password is not right." };
  redirect(next.startsWith("/") ? next : "/");
}

export async function signOutAction() {
  await signOut("admin");
  redirect("/");
}
