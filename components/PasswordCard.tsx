"use client";

import { useActionState } from "react";
import { signInAction } from "@/app/actions";
import { BRAND } from "@/lib/brand";

export default function PasswordCard({ scope, next, status }: { scope: "beta" | "admin"; next: string; status: "needs-password" | "not-configured" }) {
  const [state, action, pending] = useActionState(signInAction, null);
  if (status === "not-configured") {
    return (
      <div className="card-screen">
        <div className="card">
          <h1 className="title">{BRAND.name}</h1>
          <p>
            This site is locked because no password has been set for it yet. The owner needs to add <code>ADMIN_PASSWORD</code> in the hosting settings and redeploy.
          </p>
        </div>
      </div>
    );
  }
  return (
    <div className="card-screen">
      <form className="card" action={action}>
        <h1 className="title">{scope === "admin" ? `${BRAND.name} admin` : BRAND.name}</h1>
        <p>{scope === "admin" ? "Enter the admin password." : "This beta is private. Enter the password you were sent."}</p>
        <input type="hidden" name="scope" value={scope} />
        <input type="hidden" name="next" value={next} />
        <label className="field">
          <span>Password</span>
          <input name="password" type="password" autoFocus autoComplete="current-password" />
        </label>
        <button className="primary" disabled={pending}>
          {pending ? "Checking…" : scope === "admin" ? "Sign in" : "Let's play"}
        </button>
        <p className="bad" aria-live="polite">
          {state?.message}
        </p>
      </form>
    </div>
  );
}
