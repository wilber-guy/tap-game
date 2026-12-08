import AdminFrame from "@/components/admin/AdminFrame";
import DraftPanel from "@/components/admin/DraftPanel";
import { hasApiKey } from "@/lib/server/ai";
import { adminGate } from "@/lib/server/admin-gate";
import { getSettings } from "@/lib/server/settings";
import { addDays, todayET } from "@/lib/time";

export const dynamic = "force-dynamic";
// Drafting runs after the response inside this route's function, so give it room.
export const maxDuration = 300;
export const metadata = { title: "Word Tap admin", robots: { index: false, follow: false } };

export default async function CreatePage() {
  const gate = await adminGate("/admin/create");
  if (gate) return gate;
  const { site, creation } = await getSettings();
  return (
    <AdminFrame tab="create">
      <h1>Create</h1>
      <p className="admin-lead">
        The model picks categories and words from the current creation settings, scores every word against every category, and saves a draft for you to review. Drafting never publishes on its own; an unreviewed draft only runs if its date arrives with nothing approved.
      </p>
      <DraftPanel
        defaultDate={addDays(todayET(), 1)}
        defaultModel={site.draft_model}
        defaultEffort={site.draft_effort}
        apiKeySet={hasApiKey()}
        bufferDays={creation.puzzle_buffer_days}
      />
    </AdminFrame>
  );
}
