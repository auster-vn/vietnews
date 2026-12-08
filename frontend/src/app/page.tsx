import MainFeed, { type Edition, type NewsSource, type Story } from "@/components/MainFeed";

type Params = Promise<Record<string, string | string[] | undefined>>;

async function readApi<T>(path: string, cached = false): Promise<T | null> {
  const base = process.env.VIETNEWS_API_URL || process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
  try {
    const response = await fetch(new URL(path, base), {
      ...(cached ? { next: { revalidate: 3600 } } : { cache: "no-store" as const }),
      signal: AbortSignal.timeout(20000),
    });
    if (response.ok) return await response.json();
    console.error("Feed API", response.status, path);
  } catch (error) {
    console.error("Feed API unavailable", error);
  }
  return null;
}

export default async function Home({ searchParams }: { searchParams: Params }) {
  const params = await searchParams;
  const language: Edition = params.language === "en" ? "en" : "vi";
  const source = typeof params.source === "string" ? params.source : "";
  const query = new URLSearchParams({ language, limit: "100" });
  if (source) query.set("source", source);
  const [sources, articles] = await Promise.all([
    readApi<NewsSource[]>("/api/sources", true),
    readApi<Story[]>(`/api/articles?${query}`),
  ]);
  return <MainFeed key={query.toString()} language={language} source={source} sources={sources || []}
    articles={articles || []} failed={articles === null} />;
}
