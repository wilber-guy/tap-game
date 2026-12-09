import { permanentRedirect } from "next/navigation";

// The archive is now the dateless "All puzzles" list.
export default function Archive() {
  permanentRedirect("/puzzles");
}
