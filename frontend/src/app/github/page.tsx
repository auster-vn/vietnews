import { readApi } from "@/lib/api";
import { type Board, periodOf } from "@/lib/github";
import RepoRanking from "@/components/RepoRanking";
import RepoDeck from "@/components/RepoDeck";
import "./trending.css";

export const metadata = {title: "GitHub Trending · VietNews"};

export default async function GitHubPage({searchParams}: {searchParams: Promise<{period?: string; story?: string}>}) {
  const query = await searchParams;
  const period = periodOf(query.period);
  const board = await readApi<Board>(`/api/github/trending?period=${period}`, 120);
  if (!query.story) return <RepoRanking period={period} board={board}/>;
  return <RepoDeck period={period} board={board}/>;
}
