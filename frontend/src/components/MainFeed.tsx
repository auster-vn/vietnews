"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronDown, Globe2, ListFilter, Newspaper, Search, X } from "lucide-react";

export type Edition = "vi" | "en";
export interface NewsSource { id: string; name: string; language: Edition }
export interface Story {
  id: string; title: string; summary: string; source_url: string; published_at: string;
  thumbnail_url?: string | null; source: string; language: Edition; category: string;
}

const categories: Record<string, string> = {
  "chinh-tri": "Chính trị", "kinh-te": "Kinh tế", "the-gioi": "Thế giới",
  "xa-hoi": "Xã hội", "the-thao": "Thể thao", "khoa-hoc": "Khoa học", "van-hoa": "Văn hóa",
};
const dayFormat = new Intl.DateTimeFormat("vi-VN", {
  weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Ho_Chi_Minh",
});
const timeFormat = new Intl.DateTimeFormat("vi-VN", {
  hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Asia/Ho_Chi_Minh",
});

function editionUrl(language: Edition, source = "") {
  const query = new URLSearchParams({ language });
  if (source) query.set("source", source);
  return "/?" + query.toString();
}

export default function MainFeed({ language, source, sources, articles, failed }: {
  language: Edition; source: string; sources: NewsSource[]; articles: Story[]; failed: boolean;
}) {
  const [filterOpen, setFilterOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [limit, setLimit] = useState(12);
  const publishers = sources.filter(item => item.language === language);
  const currentSource = publishers.find(item => item.id === source);
  const names = new Map(publishers.map(item => [item.id, item.name]));
  const editionStories = articles.filter(item => item.language === language && (!source || item.source === source));
  const stories = editionStories.filter(item => (!category || item.category === category) &&
    (item.title + " " + item.summary).toLocaleLowerCase("vi").includes(query.trim().toLocaleLowerCase("vi")));
  const visible = stories.slice(0, limit);
  const filtering = Boolean(query || category);

  return (
    <main className="reader">
      <header className="masthead">
        <Link aria-label="VietNews, trang chủ" className="wordmark" href="/">Viet<span>News</span></Link>
        <span className="masthead-date">{dayFormat.format(new Date())}</span>
      </header>
      <div className="edition-bar">
        <nav aria-label="Kênh tin">
          <Link href={editionUrl("vi")} aria-current={language === "vi" ? "page" : undefined}><Newspaper size={16}/> Báo Việt</Link>
          <Link href={editionUrl("en")} aria-current={language === "en" ? "page" : undefined}><Globe2 size={16}/> Thế giới <small>EN</small></Link>
        </nav>
        <label className="publisher">
          <span className="sr-only">Chọn nguồn báo</span>
          <select value={source} onChange={event => window.location.assign(editionUrl(language, event.target.value))}>
            <option value="">Tất cả nguồn</option>
            {publishers.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            {source && !currentSource && <option value={source}>{source}</option>}
          </select><ChevronDown size={15} aria-hidden="true"/>
        </label>
      </div>
      <section className="stream" aria-labelledby="stream-title">
        <div className="stream-head">
          <h1 id="stream-title">{currentSource?.name || (language === "en" ? "Tin thế giới" : "Tin mới nhất")}</h1>
          <button className="icon-button" onClick={() => setFilterOpen(!filterOpen)} aria-expanded={filterOpen}
            aria-controls="story-filters" aria-label="Tìm và lọc tin">{filterOpen ? <X size={19}/> : <ListFilter size={19}/>}</button>
        </div>
        <div id="story-filters" hidden={!filterOpen}>
          <div className="filters">
            <label><Search size={16}/><input type="search" placeholder="Tìm trong bản tin" aria-label="Tìm trong bản tin"
              value={query} onChange={e => { setQuery(e.target.value); setLimit(12); }}/></label>
            <select aria-label="Chuyên mục" value={category} onChange={e => { setCategory(e.target.value); setLimit(12); }}>
              <option value="">Mọi chuyên mục</option>
              {Object.entries(categories).filter(([key]) => editionStories.some(item => item.category === key))
                .map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </div>
        </div>
        {filtering && <button className="clear-filter" onClick={() => { setQuery(""); setCategory(""); }}>Xóa bộ lọc</button>}
        {visible.map((item, index) => {
          const date = new Date(item.published_at);
          const day = dayFormat.format(date);
          const startsDay = index === 0 || day !== dayFormat.format(new Date(visible[index - 1].published_at));
          const name = names.get(item.source) || new URL(item.source_url).hostname.replace(/^www\./, "");
          return <div key={item.id}>
            {startsDay && <h2 className="day-line">{day}</h2>}
            <article className={index === 0 ? "story first-story" : "story"}>
              <div className="story-copy">
                <div className="byline"><span>{name}</span><i aria-hidden="true">·</i><time dateTime={item.published_at}>{timeFormat.format(date)}</time></div>
                <h3 lang={language}><a href={item.source_url} target="_blank" rel="noopener noreferrer">{item.title}</a></h3>
                {item.summary && <p lang={language}>{item.summary}</p>}
              </div>
              {index === 0 && item.thumbnail_url && <img className="story-photo" src={item.thumbnail_url} alt="" hidden
                referrerPolicy="no-referrer" ref={img => { if (img) img.hidden = !img.naturalWidth; }}
                onLoad={e => { e.currentTarget.hidden = false; }} onError={e => { e.currentTarget.hidden = true; }}/>}
            </article>
          </div>;
        })}
        {!visible.length && <div className="empty" role="status">
          <p>{failed ? "Chưa tải được bản tin." : filtering ? "Không tìm thấy tin phù hợp." : "Nguồn này chưa có tin trong ba ngày qua."}</p>
          {failed ? <a href={editionUrl(language, source)}>Thử tải lại</a> : source && <Link href={editionUrl(language)}>Xem tất cả nguồn</Link>}
        </div>}
        {visible.length < stories.length && <button className="more" onClick={() => setLimit(limit + 12)}>Xem thêm tin <ChevronDown size={16}/></button>}
      </section>
      <footer><span>VietNews</span><Link href="/cong-cu">Tạo ảnh bản tin</Link></footer>
    </main>
  );
}
