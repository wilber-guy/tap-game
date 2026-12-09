import AdminFrame from "@/components/admin/AdminFrame";
import DraftPanel from "@/components/admin/DraftPanel";
import { newBlankPuzzleAction } from "@/app/admin/actions";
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
        Make new puzzles here. Everything you create starts as a draft; review and accept it on the Puzzles tab, then schedule it. Drafts never run on their own.
      </p>
      <DraftPanel
        defaultDate={addDays(todayET(), 1)}
        defaultModel={site.draft_model}
        defaultEffort={site.draft_effort}
        apiKeySet={hasApiKey()}
        bufferDays={creation.puzzle_buffer_days}
      />
      <form className="acard" action={newBlankPuzzleAction}>
        <h2>Make one by hand</h2>
        <div className="tiles-row">
          <label className="field" style={{ flex: 2 }}>
            <span>Theme</span>
            <input name="theme" placeholder="New puzzle" maxLength={120} />
          </label>
          <label className="field">
            <span>Made for (optional)</span>
            <input type="date" name="targetDate" />
          </label>
        </div>
        <label className="field">
          <span>Categories, one per line (optional; {creation.rounds_per_puzzle} placeholders if empty)</span>
          <textarea name="categories" rows={4} placeholder={"Animals\nThings in a kitchen\n…"} />
        </label>
        <div className="actions">
          <button className="abtn">Start the puzzle</button>
          <span className="muted small">Opens the editor, where you add words and fit scores.</span>
        </div>
      </form>
    </AdminFrame>
  );
}
