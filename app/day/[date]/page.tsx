import { notFound } from "next/navigation";
import { PlayPage } from "@/lib/server/play-page";
import { isDay } from "@/lib/time";

export const dynamic = "force-dynamic";

export default async function DayPage({ params }: { params: Promise<{ date: string }> }) {
  const { date } = await params;
  if (!isDay(date)) notFound();
  return <PlayPage day={date} path={`/day/${date}`} />;
}
