"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import SwipeStory from "./SwipeStory";
import { canOptimizeImage } from "../../image-hosts.mjs";
import { ArrowLeft, ArrowRight, ArrowUpRight, ChevronDown, Globe2, ListFilter, Newspaper, Search } from "lucide-react";
import { categories, readerUrl, storyBrief, type Filters, type NewsSource, type Story } from "@/lib/reader";

const dateFormat = new Intl.DateTimeFormat("vi-VN", {
  day: "numeric", month: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit",
  hourCycle: "h23", timeZone: "Asia/Ho_Chi_Minh",
});

function StoryPhoto({ story, publisher }: { story: Story; publisher: string }) {
  const urls = [...new Set([story.reader_image, story.thumbnail_url, story.rendered_image_url].filter(
    (url): url is string => Boolean(url && (url.startsWith("https://") || url.startsWith("/uploads/")))))];
  const [index, setIndex] = useState(0);
  const ref = useRef<HTMLImageElement>(null);
  const attempts = urls.flatMap(url => canOptimizeImage(url) ? [{url, direct: false}, {url, direct: true}] : [{url, direct: true}]);
  const current = attempts[index];
  useEffect(() => {
    const image = ref.current;
    if (image?.complete && !image.naturalWidth) setIndex(index + 1);
  }, [index, current?.url, current?.direct]);
  if (!current) return <figure className="photo-unavailable"><Newspaper aria-hidden="true" strokeWidth={1.3}/>
    <figcaption>Bìa minh họa · {publisher}</figcaption></figure>;
  return <figure className="story-photo"><Image key={index} ref={ref} src={current.url} width={1200} height={750}
    sizes="(width < 34rem) 92vw, (width < 60rem) and (max-aspect-ratio: 11/10) min(92vw, 44rem), (width < 43rem) and (height >= 32rem) 92vw, (width <= 70rem) and (max-aspect-ratio: 4/5) min(92vw, 50rem), (width < 64rem) 42vw, (width < 80rem) 51vw, 620px" loading="eager" fetchPriority="high"
    unoptimized={current.direct} referrerPolicy="no-referrer" onError={() => setIndex(index + 1)}
    alt={current.url === story.reader_image && story.reader_image_alt ? story.reader_image_alt : `Hình trong bản tin của ${publisher}`}/></figure>;
}

interface Props {
  filters: Filters; sources: NewsSource[]; story: Story | null; failed: boolean; missingStory?: boolean;
  position: number; count: number; previousUrl: string | null; nextUrl: string | null; availableCategories: string[];
}

export default function MainFeed({ filters, sources, story, failed, missingStory, position, count,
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
  const brief = story ? storyBrief(story) : "";
  return (
    <main className="reader">
      <header className="masthead">
        <Link aria-label="VietNews, trang chủ" className="wordmark" href="/">Viet<span>News</span></Link>
        <nav className="editions" aria-label="Kênh tin">
          <Link href={readerUrl({language: "vi"})} aria-current={language === "vi" ? "page" : undefined}><Newspaper size={16}/> Báo Việt</Link>
          <Link href={readerUrl({language: "en"})} aria-current={language === "en" ? "page" : undefined}><Globe2 size={16}/> Thế giới <small>EN</small></Link>
        </nav>
        <div className="tools">
          <label className="publisher"><span className="sr-only">Chọn nguồn báo</span>
            <select value={source} onChange={event => window.location.assign(readerUrl({language, source: event.target.value}))}>
              <option value="">Tất cả nguồn</option>
              {publishers.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select><ChevronDown size={14} aria-hidden="true"/>
          </label>
          <details key={readerUrl(filters)} className="filter-panel">
            <summary aria-label="Tìm và lọc tin"><ListFilter size={18}/></summary>
            <div className="filter-popover"><form action="/" className="filters">
              <input type="hidden" name="language" value={language}/>
              {source && <input type="hidden" name="source" value={source}/>}
              <label><Search size={15}/><input type="search" name="q" defaultValue={q} placeholder="Tìm trong bản tin" aria-label="Tìm trong bản tin"/></label>
              <select aria-label="Chuyên mục" name="category" defaultValue={category}><option value="">Mọi chuyên mục</option>
                {availableCategories.map(key => <option key={key} value={key}>{categories[key]}</option>)}
              </select>
              <button type="submit">Áp dụng</button>
              {(q || category) && <Link href={readerUrl({language, source})}>Xóa bộ lọc</Link>}
            </form><Link href="/cong-cu">Tạo ảnh bản tin</Link></div>
          </details>
        </div>
      </header>
      {story ? <>
        <SwipeStory id={story.id} lang={language} previous={previous} next={next} canNavigate={Boolean(previousUrl || nextUrl)}>
          <div className="visual">
            <StoryPhoto story={story} publisher={publisher}/>
          </div>
          <div className="story-copy">
            <span className="source-stamp">{publisher}</span>
            <h1 ref={heading} tabIndex={-1} className={story.title.length > 95 ? "long-title" : undefined}>{story.title.normalize("NFC")}</h1>
            {brief && <p className="brief">{brief}</p>}
          </div>
          <footer className="story-footer" lang="vi">
            <div className="byline"><time dateTime={story.published_at}>{dateFormat.format(new Date(story.published_at))}</time>
              {categories[story.category] && story.category !== "other" && <><span aria-hidden="true">·</span><span>{categories[story.category]}</span></>}
            </div>
            <a className="read-original" href={story.source_url} target="_blank" rel="noopener noreferrer" lang="vi">
              Đọc chi tiết <ArrowUpRight size={16}/></a>
          </footer>
        </SwipeStory>
        <nav className="pager" aria-label="Chuyển bản tin">
          {previousUrl ? <Link ref={previous} href={previousUrl} aria-label="Tin trước" prefetch><ArrowLeft size={18}/> Tin trước</Link>
            : <button disabled aria-label="Tin trước"><ArrowLeft size={18}/> Tin trước</button>}
          <div className="pager-status"><span aria-live="polite">Tin {position} / {count}</span>
            {(previousUrl || nextUrl) && <small className="swipe-hint">Vuốt ngang</small>}
          </div>
          {nextUrl ? <Link ref={next} href={nextUrl} aria-label="Tin tiếp theo" prefetch>Tin tiếp <ArrowRight size={18}/></Link>
            : <button disabled aria-label="Tin tiếp theo">Tin tiếp <ArrowRight size={18}/></button>}
        </nav>
      </> : <div className="empty" role="status">
        <h1>{failed ? "Chưa tải được bản tin" : missingStory ? "Bản tin này không còn trong kênh" : q || category ? "Không tìm thấy tin phù hợp" : "Chưa có tin mới"}</h1>
        <a href={readerUrl({language, source: failed ? source : ""})}>{failed ? "Thử tải lại" : "Xem tất cả tin trong kênh"}</a>
      </div>}
    </main>
  );
}
