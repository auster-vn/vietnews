import { readApi } from "@/lib/api";
import { type Board, periodOf } from "@/lib/github";
import RepoDeck from "@/components/RepoDeck";
import "./trending.css";

export const metadata = {title: "GitHub Trending · VietNews"};

export default async function GitHubPage({searchParams}: {searchParams: Promise<{period?: string}>}) {
  const period = periodOf((await searchParams).period);
  const board = await readApi<Board>(`/api/github/trending?period=${period}`, 120);
  return <RepoDeck period={period} board={board}/>;
}
