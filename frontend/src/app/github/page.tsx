import { permanentRedirect } from "next/navigation";
import { readApi } from "@/lib/api";
import { type Board, periodOf, repositoryUrl } from "@/lib/github";
import RepoRanking from "@/components/RepoRanking";
import "@fontsource/be-vietnam-pro/400.css";
import "@fontsource/be-vietnam-pro/600.css";
import "@fontsource/be-vietnam-pro/700.css";
import "./trending.css";

export const metadata = {title: "GitHub Trending · VietNews"};

export default async function GitHubPage({searchParams}: {searchParams: Promise<{period?: string; story?: string | string[]}>}) {
  const query = await searchParams;
  const legacyRepo = typeof query.story === "string" && repositoryUrl(query.story);
  if (legacyRepo) permanentRedirect(legacyRepo);
  const period = periodOf(query.period);
  const board = await readApi<Board>(`/api/github/trending?period=${period}`, 120);
  return <RepoRanking period={period} board={board}/>;
}
