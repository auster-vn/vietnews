import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowUpRight } from "lucide-react";
import OwnerImage from "@/components/OwnerImage";
import { readApiResponse } from "@/lib/api";
import { boardUrl, date, number, periods, periodOf, rankingRowUrl, detailUrl, type Repo } from "@/lib/github";
import "../../trending.css";

interface Detail extends Repo {
  observed_at: string; observed_days: number; recent_daily_ranks: {day: string; rank: number}[];
}
interface Metadata { license: {name: string} | null; created_at: string; pushed_at: string; topics: string[]; archived: boolean }

async function projectMetadata(name: string): Promise<Metadata | null> {
  try {
    const response = await fetch("https://api.github.com/repos/" + name, {next: {revalidate: 21600},
      headers: {Accept: "application/vnd.github+json", "User-Agent": "VietNews"}, signal: AbortSignal.timeout(3500)});
    return response.ok ? await response.json() : null;
  } catch { return null; }
}

export default async function RepositoryPage({params,searchParams}: {
  params: Promise<{owner: string; repo: string}>; searchParams: Promise<{period?: string; from?: string}>;
}) {
  const {owner,repo} = await params;
  if (!/^[a-z\d-]+$/i.test(owner) || !/^[\w.-]+$/.test(repo) || repo === "." || repo === "..") notFound();
  const query = await searchParams;
  const fromCard = query.from === "card";
  const period = periodOf(query.period);
  const name = owner + "/" + repo;
  const response = await readApiResponse("/api/github/repos/" + name, 120);
  if (response?.status === 404) notFound();
  const data: Detail | null = response?.ok ? await response.json() : null;
  const meta = data ? await projectMetadata(data.full_name) : null;
  const url = "https://github.com/" + name;
  return <main className="repo-detail">
    <nav className="article-nav">
      {fromCard ? <Link href={boardUrl(period, name)}><ArrowLeft size={16}/> Về thẻ repo</Link> :
        <a href={rankingRowUrl(period, name)}><ArrowLeft size={16}/> Bảng {periods[period].toLowerCase()}</a>}
      <a href={url} target="_blank" rel="noopener noreferrer">Mở GitHub <ArrowUpRight size={16}/></a>
    </nav>
    {data ? <article>
      <header className="repo-detail-head"><OwnerImage owner={owner}/><div>
        <p>{owner}</p><h1>{data.full_name.split("/")[1]}</h1>
      </div></header>
      {data.description && <p className="repo-description" dir="auto">{data.description}</p>}
      <dl className="repo-facts">
        <div><dt>Ngôn ngữ chính</dt><dd>{data.language || "Chưa xác định"}</dd></div>
        <div><dt>Tổng số sao</dt><dd>{number(data.stars)}</dd></div>
        <div><dt>Lượt fork</dt><dd>{number(data.forks)}</dd></div>
        {meta?.license && <div><dt>Giấy phép</dt><dd>{meta.license.name}</dd></div>}
        {meta?.created_at && <div><dt>Ngày tạo</dt><dd>{date(meta.created_at)}</dd></div>}
        {meta?.pushed_at && <div><dt>Lần đẩy mã gần nhất</dt><dd>{date(meta.pushed_at)}</dd></div>}
      </dl>
      {meta?.archived && <p>Dự án đã được chủ sở hữu lưu trữ.</p>}
      {!!meta?.topics?.length && <p className="repo-topics">Chủ đề · {meta.topics.join(", ")}</p>}
      <h2>Lịch sử Trending</h2>
      <p>VietNews ghi nhận repo trong bảng ngày {number(data.observed_days)} ngày trong 365 ngày gần nhất.</p>
      {!!data.recent_daily_ranks.length && <dl className="repo-history" aria-label="Các lần xuất hiện gần nhất">
        {data.recent_daily_ranks.map(r => <div key={r.day}><dt>{date(r.day)}</dt><dd>Hạng {r.rank}</dd></div>)}
      </dl>}
      <footer><span>Số liệu Trending ghi nhận ngày {date(data.observed_at)}</span>
        <a href={url + "#readme"} target="_blank" rel="noopener noreferrer">Đọc README <ArrowUpRight size={15}/></a></footer>
    </article> : <section className="empty"><h1>Chưa tải được chi tiết repo</h1><a href={detailUrl(period, name, fromCard)}>Thử lại</a></section>}
  </main>;
}
