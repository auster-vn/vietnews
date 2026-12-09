"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, ArrowRight, ChevronDown, GitFork, Star } from "lucide-react";
import ReaderHeader from "./ReaderHeader";
import OwnerImage from "./OwnerImage";
import SwipeStory from "./SwipeStory";
import { boardUrl, detailUrl, periods, date, number, type Board, type Period } from "@/lib/github";

function openCard(url: string) { window.history.pushState(null, "", url); }

export default function RepoDeck({board, period}: {board: Board | null; period: Period}) {
  const slug = useSearchParams().get("story");
  const rows = board?.items ?? [];
  const index = slug ? rows.findIndex(r => r.full_name.toLowerCase() === slug.toLowerCase()) : 0;
  const repo = rows[index];
  const [owner, name] = repo?.full_name.split("/") ?? [];
  const previous = rows[index - 1] ? boardUrl(period, rows[index - 1].full_name) : null;
  const next = repo && rows[index + 1] ? boardUrl(period, rows[index + 1].full_name) : null;
  const title = useRef<HTMLHeadingElement>(null);
  const last = useRef(repo?.full_name);
  useEffect(() => {
    if (last.current !== repo?.full_name) {
      last.current = repo?.full_name;
      title.current?.focus({preventScroll: true});
      window.scrollTo(0, 0);
    }
  }, [repo?.full_name]);
  useEffect(() => {
    function press(event: KeyboardEvent) {
      if (event.defaultPrevented || event.repeat || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey ||
        (event.target instanceof Element && event.target.closest("select, input, textarea, [contenteditable=true]"))) return;
      const url = event.key === "ArrowLeft" ? previous : event.key === "ArrowRight" ? next : null;
      if (url) { event.preventDefault(); openCard(url); }
    }
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  }, [previous, next]);
  const gain = period === "year" ? repo?.days : repo?.gain;
  const desc = repo?.description || "";
  const brief = desc.length > 200 ? desc.slice(0, 200).replace(/\s+\S*$/, "") + "…" : desc;

  return <main className="reader repo-reader">
    <ReaderHeader edition="github"><div className="tools">
      {(previous || next) && <nav className="desk-turns" aria-label="Chuyển repo">
        <button aria-label="Repo trước" title="Repo trước" disabled={!previous} onClick={() => previous && openCard(previous)}><ArrowLeft size={17}/></button>
        <button aria-label="Repo tiếp" title="Repo tiếp" disabled={!next} onClick={() => next && openCard(next)}><ArrowRight size={17}/></button>
      </nav>}
      <nav className="period-tabs" aria-label="Kỳ xếp hạng">
        {(Object.keys(periods) as Period[]).map(p => <Link key={p} href={boardUrl(p)} aria-current={p === period ? "page" : undefined}>{periods[p]}</Link>)}
      </nav>
    </div></ReaderHeader>
    {repo ? <SwipeStory id={repo.full_name} lang="vi" previousUrl={previous} nextUrl={next} onNavigate={openCard}>
      <div className="visual repo-plate">
        <div className="plate-caption"><GitFork size={18} aria-hidden="true"/> GitHub Trending</div>
        <div className="plate-metric">
          <strong>{period !== "year" && gain != null ? "+" : ""}{number(gain)}</strong>
          <span>{period === "day" ? "sao hôm nay" : period === "month" ? "sao trong tháng" : "ngày vào Trending"}</span>
        </div>
        <OwnerImage key={owner} owner={owner}/>
      </div>
      <div className="story-copy">
        <div className="repo-source">
          <label className="rank-select">
            <span aria-hidden="true">Hạng {repo.rank} / {rows.length} <ChevronDown size={13}/></span>
            <select aria-label="Chọn repo theo thứ hạng" value={repo.full_name} onChange={e => openCard(boardUrl(period,e.target.value))}>
              {rows.map(r => <option value={r.full_name} key={r.full_name}>{r.rank}. {r.full_name}</option>)}
            </select>
          </label>
          <span className="repo-owner">{owner}</span>
        </div>
        <h1 tabIndex={-1} ref={title}>{name}</h1>
        {brief && <p className="brief" dir="auto">{brief}</p>}
        <p className="repo-numbers">{repo.language && <span>{repo.language}</span>}
          <span><Star size={14}/>{number(repo.stars)} sao</span><span><GitFork size={14}/>{number(repo.forks)} fork</span></p>
      </div>
      <footer className="story-footer">
        <div className="byline">{period === "year" ? `Đã ghi nhận ${board?.observed_days}/365 ngày` : board?.updated_at && `Cập nhật ${date(board.updated_at)}`}</div>
        <Link className="read-original" href={detailUrl(period, repo.full_name)}>Chi tiết repo <ArrowRight size={16}/></Link>
      </footer>
    </SwipeStory> : <div className="empty">
      <h1>{!board ? "Chưa tải được bảng xếp hạng" : index < 0 ? "Repo đã rời bảng xếp hạng" : "Đang chờ dữ liệu GitHub"}</h1>
      {index < 0 && slug && /^[\w-]+\/[\w.-]+$/.test(slug) && <p><Link href={detailUrl(period,slug)}>Xem chi tiết repo</Link></p>}
      <a href={boardUrl(period)}>{index < 0 ? "Về đầu bảng" : "Tải lại bảng"}</a>
    </div>}
  </main>;
}
