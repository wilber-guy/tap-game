// The game's name and placeholder logo in one place, so a rename is a one-file change.
// The logo is drawn by components/Logo.tsx from these values.

export const BRAND = {
  name: "Word Tap",
  /** One or two letters shown on the logo tile. */
  mark: "W",
  tagline: "A daily category game: tap every word that fits before the bar runs out.",
} as const;
