import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { db, schema } from "../db/client.ts";

// Dollars per million tokens. Unknown models price at 0 rather than guessing.
const PRICES: Record<string, { input: number; output: number }> = {
  "claude-opus-5-5": { input: 4, output: 20 },
  "claude-sonnet-5-5": { input: 2, output: 10 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5 },
};

export function priceUsd(model: string, inputTokens: number, outputTokens: number): number {
  const p = PRICES[model];
  if (!p) return 0;
  return (inputTokens * p.input + outputTokens * p.output) / 1_000_000;
}

let client: Anthropic | null = null;
export function anthropic(): Anthropic {
  if (!client) client = new Anthropic();
  return client;
}

export function hasApiKey(): boolean {
  return !!(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
}

export class ModelFailure extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

export function describeError(e: unknown): ModelFailure {
  if (e instanceof ModelFailure) return e;
  if (e instanceof Anthropic.AuthenticationError) return new ModelFailure("No working Anthropic credentials. Add ANTHROPIC_API_KEY in the Vercel project settings and redeploy.", 503);
  if (e instanceof Anthropic.RateLimitError) return new ModelFailure("Rate limited. Try again in a moment.", 429);
  if (e instanceof Anthropic.APIError) return new ModelFailure(`Anthropic API error ${e.status}: ${e.message}`, 502);
  return new ModelFailure(e instanceof Error ? e.message : String(e), 500);
}

/** Write the ledger row for a paid call. Always called before anything else can fail. */
export async function recordUsage(row: {
  purpose: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  ms: number;
  puzzleId?: number | null;
  jobId?: string | null;
}) {
  const usd = priceUsd(row.model, row.inputTokens, row.outputTokens);
  await db()
    .insert(schema.usageLedger)
    .values({ ...row, usd: usd.toFixed(6) });
  return usd;
}
