import "server-only";
import PasswordCard from "@/components/PasswordCard";
import { adminStatus } from "./gate";

/** Every admin page starts with: const gate = await adminGate(path); if (gate) return gate; */
export async function adminGate(path: string) {
  const s = await adminStatus();
  if (s === "allowed") return null;
  return <PasswordCard scope="admin" next={path} status={s} />;
}
