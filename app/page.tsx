import { PlayPage } from "@/lib/server/play-page";
import { todayET } from "@/lib/time";

export const dynamic = "force-dynamic";

export default async function Home() {
  return <PlayPage day={todayET()} path="/" />;
}
