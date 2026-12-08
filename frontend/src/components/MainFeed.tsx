"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { canOptimizeImage } from "../../image-hosts.mjs";
import { ArrowLeft, ArrowRight, ArrowUpRight, ChevronDown, Globe2, ListFilter, Newspaper, Search } from "lucide-react";
import { categories, readerUrl, type Detail, type Filters, type NewsSource, type Story } from "@/lib/reader";

const dateFormat = new Intl.DateTimeFormat("vi-VN", {
  day: "numeric", month: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit",
  hourCycle: "h23", timeZone: "Asia/Ho_Chi_Minh",
});
const dayFormat = new Intl.DateTimeFormat("vi-VN", {
  weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Ho_Chi_Minh",
});

function StoryPhoto({ story, detail, publisher }: { story: Story; detail: Detail | null; publisher: string }) {
  const urls = [...new Set([detail?.image, story.thumbnail_url, story.rendered_image_url].filter(
    (url): url is string => Boolean(url && (url.startsWith("https://") || url.startsWith("/uploads/")))))];
  const [index, setIndex] = useState(0);
  const ref = useRef<HTMLImageElement>(null);
  const attempts = urls.flatMap(url => canOptimizeImage(url) ? [{url, direct: false}, {url, direct: true}] : [{url, direct: true}]);
  const current = attempts[index];
  useEffect(() => {
    const image = ref.current;
    if (image?.complete && !image.naturalWidth) setIndex(index + 1);
  }, [index, current?.url, current?.direct]);
  if (!current) return <figure className="photo-unavailable"><Newspaper aria-hidden="true" size={28}/>
    <figcaption>{publisher} · Chưa có ảnh cho bài này</figcaption></figure>;
  return <figure className="story-photo"><Image key={index} ref={ref} src={current.url} width={1200} height={675}
    sizes="(max-width: 792px) calc(100vw - 32px), 760px" loading="eager" fetchPriority="high"
    unoptimized={current.direct} referrerPolicy="no-referrer" onError={() => setIndex(index + 1)}
    alt={current.url === detail?.image && detail.image_alt ? detail.image_alt : `Hình trong bản tin của ${publisher}`}/></figure>;
}

interface Props {
  filters: Filters; sources: NewsSource[]; story: Story | null; detail: Detail | null; failed: boolean;
  position: number; count: number; previousUrl: string | null; nextUrl: string | null; availableCategories: string[];
}

export default function MainFeed({ filters, sources, story, detail, failed, position, count,
  previousUrl, nextUrl, availableCategories }: Props) {
  const {language, source, q, category} = filters;
  const publishers = sources.filter(item => item.language === language);
  const publisher = publishers.find(item => item.id === story?.source)?.name ||
    (story ? new URL(story.source_url).hostname.replace(/^www\./, "") : "");
  const lastStory = useRef(story?.id);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (lastStory.current !== story?.id) {
      lastStory.current = story?.id;
      heading.current?.focus({preventScroll: true});
      window.scrollTo(0, 0);
    }
  }, [story?.id]);
  const previous = useRef<HTMLAnchorElement>(null);
  const next = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    const navigate = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
          (event.target instanceof Element && event.target.closest("input, textarea, select, [contenteditable=true]"))) return;
      const link = event.key === "ArrowLeft" ? previous.current : event.key === "ArrowRight" ? next.current : null;
      if (link) { event.preventDefault(); link.click(); }
    };
    window.addEventListener("keydown", navigate);
    return () => window.removeEventListener("keydown", navigate);
  }, []);
  const intro = (detail?.intro || story?.summary || "").normalize("NFC");
  const blocks = (detail?.blocks || []).filter(block => block.text.normalize("NFC") !== intro);
  const hasFilter = Boolean(q || category);
  return (
    <main className="reader">
      <header className="masthead">
        <Link aria-label="VietNews, trang chủ" className="wordmark" href="/">Viet<span>News</span></Link>
        <span className="masthead-date">{dayFormat.format(new Date())}</span>
      </header>
      <div className="edition-bar">
        <nav aria-label="Kênh tin">
          <Link href={readerUrl({language: "vi"})} aria-current={language === "vi" ? "page" : undefined}><Newspaper size={16}/> Báo Việt</Link>
          <Link href={readerUrl({language: "en"})} aria-current={language === "en" ? "page" : undefined}><Globe2 size={16}/> Thế giới <small>EN</small></Link>
        </nav>
        <label className="publisher"><span className="sr-only">Chọn nguồn báo</span>
          <select value={source} onChange={event => window.location.assign(readerUrl({language, source: event.target.value}))}>
            <option value="">Tất cả nguồn</option>
            {publishers.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select><ChevronDown size={15} aria-hidden="true"/>
        </label>
      </div>

      <section className="stream" aria-label="Trình đọc bản tin">
        <div className="toolbar">
          <details key={readerUrl(filters)} className="filter-panel">
            <summary aria-label="Tìm và lọc tin"><ListFilter size={17}/> Lọc tin{hasFilter ? " •" : ""}</summary>
            <form action="/" className="filters">
              <input type="hidden" name="language" value={language}/>
              {source && <input type="hidden" name="source" value={source}/>}
              <label><Search size={16}/><input type="search" name="q" defaultValue={q} placeholder="Tìm trong bản tin" aria-label="Tìm trong bản tin"/></label>
              <select aria-label="Chuyên mục" name="category" defaultValue={category}><option value="">Mọi chuyên mục</option>
                {availableCategories.map(key => <option key={key} value={key}>{categories[key]}</option>)}
              </select>
              <button type="submit">Áp dụng</button>
              {hasFilter && <Link href={readerUrl({language, source})}>Xóa bộ lọc</Link>}
            </form>
          </details>
          {story && <nav className="pager" aria-label="Chuyển bản tin">
            {previousUrl ? <Link ref={previous} href={previousUrl} aria-label="Tin trước" scroll prefetch><ArrowLeft size={20}/></Link>
              : <button disabled aria-label="Tin trước"><ArrowLeft size={20}/></button>}
            <span aria-live="polite">Tin {position} / {count}</span>
            {nextUrl ? <Link ref={next} href={nextUrl} aria-label="Tin tiếp theo" scroll prefetch><ArrowRight size={20}/></Link>
              : <button disabled aria-label="Tin tiếp theo"><ArrowRight size={20}/></button>}
          </nav>}
        </div>
        {story ? <article key={story.id} className="story" lang={language}>
          <div className="byline"><strong>{publisher}</strong><span aria-hidden="true">·</span>
            <time lang="vi" dateTime={story.published_at}>{dateFormat.format(new Date(story.published_at))}</time></div>
          <h1 ref={heading} tabIndex={-1}>{story.title.normalize("NFC")}</h1>
          {intro && <p className="intro">{intro}</p>}
          <StoryPhoto story={story} detail={detail} publisher={publisher}/>
          <div className="story-body">{blocks.map((block, i) => block.kind === "heading"
            ? <h2 key={i}>{block.text}</h2> : <p key={i}>{block.text}</p>)}</div>
          <div className="story-end" lang="vi">
            <a href={story.source_url} target="_blank" rel="noopener noreferrer">Đọc bài gốc trên {publisher} <ArrowUpRight size={16}/></a>
            {nextUrl && <Link href={nextUrl} prefetch={false}>Tin tiếp theo <ArrowRight size={17}/></Link>}
          </div>
        </article> : <div className="empty" role="status">
          <h1>{failed ? "Chưa tải được bản tin" : hasFilter ? "Không tìm thấy tin phù hợp" : "Chưa có tin mới"}</h1>
          <a href={readerUrl({language, source: failed ? source : ""})}>{failed ? "Thử tải lại" : "Xem tất cả tin trong kênh"}</a>
        </div>}
      </section>
      <footer><span>VietNews</span><Link href="/cong-cu">Tạo ảnh bản tin</Link></footer>
    </main>
  );
}
