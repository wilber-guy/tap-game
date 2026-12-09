import Link from "next/link";
import { signOutAction } from "@/app/actions";
import { spendToday } from "@/lib/server/admin";

const TABS = [
  { key: "puzzles", label: "Puzzles", href: "/admin/puzzles" },
  { key: "schedule", label: "Schedule", href: "/admin/schedule" },
  { key: "create", label: "Create", href: "/admin/create" },
  { key: "settings", label: "Settings", href: "/admin/settings" },
  { key: "players", label: "Players", href: "/admin/players" },
  { key: "costs", label: "Costs", href: "/admin/costs" },
];

export default async function AdminFrame({ tab, children }: { tab: string; children: React.ReactNode }) {
  const spend = await spendToday().catch(() => ({ usd: 0, calls: 0 }));
  return (
    <div className="admin">
      <header className="admin-head">
        <div className="admin-head-row">
          <Link className="admin-brand" href="/admin/puzzles">
            Word Tap admin
          </Link>
          <Link className="admin-spend" href="/admin/costs" title={`${spend.calls} model calls today`}>
            <strong>${spend.usd.toFixed(2)}</strong> today
          </Link>
          <span className="spacer" />
          <a href="/">Play</a>
          <form action={signOutAction}>
            <button>Sign out</button>
          </form>
        </div>
        <nav className="admin-tabs">
          {TABS.map((t) => (
            <Link key={t.key} href={t.href} className={t.key === tab ? "on" : ""}>
              {t.label}
            </Link>
          ))}
        </nav>
      </header>
      <main className="admin-page">{children}</main>
    </div>
  );
}
