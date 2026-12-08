import MainFeed from "@/components/MainFeed";
import { selectStory, type Filters, type NewsSource, type Story } from "@/lib/reader";

type Params = Promise<Record<string, string | string[] | undefined>>;
const string = (value: string | string[] | undefined) => typeof value === "string" ? value : "";

async function readApi<T>(path: string, seconds: number): Promise<T | null> {
  const base = process.env.VIETNEWS_API_URL || process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
  try {
    const response = await fetch(new URL(path, base), {
      next: { revalidate: seconds }, signal: AbortSignal.timeout(20000),
    });
    if (response.ok) return await response.json();
    console.error("Reader API", response.status, path);
  } catch (error) {
    console.error("Reader API unavailable", error);
  }
  return null;
}

export default async function Home({ searchParams }: { searchParams: Params }) {
  const params = await searchParams;
  const filters: Filters = {
    language: params.language === "en" ? "en" : "vi",
    source: string(params.source), q: string(params.q).trim(), category: string(params.category),
  };
  const query = new URLSearchParams({ language: filters.language, limit: "100" });
  if (filters.source) query.set("source", filters.source);
  const [sources, articles] = await Promise.all([
    readApi<NewsSource[]>("/api/sources", 3600), readApi<Story[]>(`/api/articles?${query}`, 60),
  ]);
  const storyId = string(params.story).toLowerCase();
  let page = articles;
  if (storyId && articles && !articles.some(article => article.id === storyId)) {
    const validId = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(storyId);
    query.set("around", storyId);
    page = validId ? await readApi<Story[]>(`/api/articles?${query}`, 60) : [];
  }
  const selected = selectStory(page || [], filters, storyId);
  return <MainFeed filters={filters} sources={sources || []} {...selected} failed={page === null}
    missingStory={Boolean(storyId && page && !page.length)}/>;
}
