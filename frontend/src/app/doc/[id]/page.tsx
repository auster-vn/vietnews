import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowUpRight } from "lucide-react";
import { readApi } from "@/lib/api";
import { readerUrl, type Story } from "@/lib/reader";
import ArticleTranslation, { type Passage } from "@/components/ArticleTranslation";

export default async function ArticlePage({params, searchParams}: {
  params: Promise<{id: string}>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const {id} = await params;
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) notFound();
  const query = await searchParams;
  const str = (v: string | string[] | undefined) => typeof v === "string" ? v : "";
  const filters = {language: "en" as const, source: str(query.source), q: str(query.q), category: str(query.category)};
  const cards = await readApi<Story[]>(`/api/articles?language=en&limit=1&around=${id}`, 60);
  const card = cards?.find(row => row.id === id.toLowerCase() && row.language === "en");
  if (!card && cards) notFound();
  const detail = card ? await readApi<{intro: string; blocks: Passage[]}>(`/api/articles/${id}/reader`, 900) : null;
  const lead = detail?.intro || card?.reader_intro || card?.summary || "";
  const blocks = (detail?.blocks || []).filter(b => b.text?.trim() && b.text !== lead && b.text !== card?.title);
  const passages: Passage[] = card ? [{kind: "title", text: card.title},
    ...(lead && lead !== card.title ? [{kind: "intro" as const, text: lead}] : []), ...blocks] : [];
  return <main className="translated-article" lang="vi">
    <nav className="article-nav">
      <Link href={readerUrl(filters, id)}><ArrowLeft size={16}/> Bản tin</Link>
      {card && <a href={card.source_url} target="_blank" rel="noopener noreferrer">Đọc bài gốc <ArrowUpRight size={16}/></a>}
    </nav>
    {card ? <><ArticleTranslation passages={passages} publisher={card.source === "bbc" ? "BBC News" : card.source === "dw" ? "DW" : new URL(card.source_url).hostname}/>
      {!blocks.length && <p className="article-note">Hiện chỉ có phần giới thiệu. Bạn có thể đọc tiếp tại báo nguồn.</p>}</> :
      <p className="article-note">Chưa tải được bài viết. <a href={`/doc/${id}${readerUrl(filters).slice(1)}`}>Thử lại</a></p>}
  </main>;
}
