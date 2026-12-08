import AdminFrame from "@/components/admin/AdminFrame";
import RulesCard from "@/components/admin/RulesCard";
import SiteCard from "@/components/admin/SiteCard";
import { hasApiKey } from "@/lib/server/ai";
import { adminGate } from "@/lib/server/admin-gate";
import { getSettings } from "@/lib/server/settings";
import { CREATION_DEFS, GAMEPLAY_DEFS } from "@/lib/settings-defs";

export const dynamic = "force-dynamic";
export const metadata = { title: "Word Tap admin", robots: { index: false, follow: false } };

export default async function SettingsPage() {
  const gate = await adminGate("/admin/settings");
  if (gate) return gate;
  const s = await getSettings();
  return (
    <AdminFrame tab="settings">
      <h1>Settings</h1>
      <p className="admin-lead">Every number in the design doc, changeable without a deploy. A game in progress keeps the rules it started with.</p>
      <div className="settings-grid">
        <RulesCard
          which="gameplay"
          title="Gameplay"
          lead="Read when a game starts. Applies to every puzzle the next time it is played, archive puzzles included."
          defs={GAMEPLAY_DEFS}
          saved={s.gameplay as unknown as Record<string, unknown>}
        />
        <div style={{ display: "grid", gap: 12, alignContent: "start" }}>
          <SiteCard saved={s.site} betaPasswordSet={!!process.env.BETA_PASSWORD} apiKeySet={hasApiKey()} />
          <RulesCard
            which="creation"
            title="Puzzle creation"
            lead="Read when a puzzle is built. Grid size and round count are stored with each puzzle."
            defs={CREATION_DEFS}
            saved={s.creation as unknown as Record<string, unknown>}
          />
        </div>
      </div>
    </AdminFrame>
  );
}
