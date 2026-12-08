import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { betaPasswordOn } from "./settings.ts";

export type Scope = "beta" | "admin";
export type GateStatus = "allowed" | "needs-password" | "not-configured";

const APP = "wordtap";
const cookieName = (scope: Scope) => `${APP}_${scope}`;

function passwordFor(scope: Scope): string | undefined {
  const v = scope === "admin" ? process.env.ADMIN_PASSWORD : process.env.BETA_PASSWORD;
  return v && v.length ? v : undefined;
}

export function tokenFor(scope: Scope, password: string): string {
  return createHash("sha256").update(`${APP}-gate:${scope}:${password}`).digest("hex");
}

function safeEqual(a: string, b: string): boolean {
  const x = createHash("sha256").update(a).digest();
  const y = createHash("sha256").update(b).digest();
  return timingSafeEqual(x, y);
}

const hosted = () => !!process.env.VERCEL;

async function hasCookie(scope: Scope): Promise<boolean> {
  const pw = passwordFor(scope);
  if (!pw) return false;
  const v = (await cookies()).get(cookieName(scope))?.value;
  return !!v && safeEqual(v, tokenFor(scope, pw));
}

export async function adminStatus(): Promise<GateStatus> {
  if (!passwordFor("admin")) return hosted() ? "not-configured" : "allowed";
  return (await hasCookie("admin")) ? "allowed" : "needs-password";
}

export async function isAdmin(): Promise<boolean> {
  return (await adminStatus()) === "allowed";
}

export async function playStatus(): Promise<GateStatus> {
  if (await isAdmin()) return "allowed";
  if (!(await betaPasswordOn())) return "allowed";
  if (!passwordFor("beta")) {
    if (!hosted()) return "allowed";
    return passwordFor("admin") ? "needs-password" : "not-configured";
  }
  return (await hasCookie("beta")) ? "allowed" : "needs-password";
}

export async function requireAdmin() {
  if (!(await isAdmin())) throw new Error("Admin sign-in required.");
}

/** Check a password and set the cookie. Returns the scope it opened, or null. */
export async function signIn(scope: Scope, password: string): Promise<boolean> {
  const tryScopes: Scope[] = scope === "admin" ? ["admin"] : ["beta", "admin"];
  for (const s of tryScopes) {
    const pw = passwordFor(s);
    if (pw && safeEqual(password, pw)) {
      (await cookies()).set(cookieName(s), tokenFor(s, pw), {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        maxAge: 60 * 60 * 24 * 30,
        path: "/",
      });
      return true;
    }
  }
  await new Promise((r) => setTimeout(r, 600));
  return false;
}

export async function signOut(scope: Scope) {
  (await cookies()).delete(cookieName(scope));
}
