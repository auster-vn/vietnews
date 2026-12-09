"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Image, { getImageProps } from "next/image";
import SwipeStory from "./SwipeStory";
import useStoryTranslation from "./useStoryTranslation";
import { canOptimizeImage } from "../../image-hosts.mjs";
import { ArrowLeft, ArrowRight, ArrowUpRight, ChevronDown, Globe2, Languages, ListFilter, Newspaper, Search } from "lucide-react";
import { categories, readerUrl, storyBrief, type Filters, type NewsSource, type Story } from "@/lib/reader";

const dateFormat = new Intl.DateTimeFormat("vi-VN", {
  day: "numeric", month: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit",
  hourCycle: "h23", timeZone: "Asia/Ho_Chi_Minh",
});

const photoSizes = "(width < 34rem) 92vw, (width < 60rem) and (max-aspect-ratio: 11/10) min(92vw, 44rem), (width < 43rem) and (height >= 32rem) 92vw, (width <= 70rem) and (max-aspect-ratio: 4/5) min(92vw, 50rem), (width < 64rem) 42vw, (width < 80rem) 51vw, 620px";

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
  if (!current) return null;
  return <figure className="story-photo"><Image key={index} ref={ref} src={current.url} width={1200} height={750}
    sizes={photoSizes} loading="eager" fetchPriority="high"
    unoptimized={current.direct} referrerPolicy="no-referrer" onError={() => setIndex(index + 1)}
    alt={current.url === story.reader_image && story.reader_image_alt ? story.reader_image_alt : `Hình trong bản tin của ${publisher}`}/></figure>;
}

interface Props {
  filters: Filters; sources: NewsSource[]; story: Story | null; failed: boolean; missingStory?: boolean;
  onNavigate: (url: string) => void; nextStory: Story | null;
  previousUrl: string | null; nextUrl: string | null; availableCategories: string[];
}

export default function MainFeed({ filters, sources, story, failed, missingStory,
  previousUrl, nextUrl, availableCategories, onNavigate, nextStory }: Props) {
  const {language, source, q, category} = filters;
  const publishers = sources.filter(item => item.language === language);
  const publisher = publishers.find(item => item.id === story?.source)?.name ||
    (story ? new URL(story.source_url).hostname.replace(/^www\./, "") : "");
  const menu = useRef<HTMLDetailsElement>(null);
  const lastStory = useRef(story?.id);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (lastStory.current !== story?.id) {
      lastStory.current = story?.id;
      heading.current?.focus({preventScroll: true});
      window.scrollTo(0, 0);
    }
  }, [story?.id]);
  const nextPhoto = nextStory?.reader_image || nextStory?.thumbnail_url || nextStory?.rendered_image_url;
  useEffect(() => {
    if (!nextPhoto || !/^(https:\/\/|\/uploads\/)/.test(nextPhoto)) return;
    const connection = (navigator as Navigator & {connection?: {saveData?: boolean}}).connection;
    if (connection?.saveData) return;
    const timer = window.setTimeout(() => {
      const {props} = getImageProps({src: nextPhoto, width: 1200, height: 750, sizes: photoSizes,
        unoptimized: !canOptimizeImage(nextPhoto), alt: ""});
      const preview = new window.Image();
      preview.referrerPolicy = "no-referrer";
      preview.fetchPriority = "low";
      if (props.sizes) preview.sizes = props.sizes;
      if (props.srcSet) preview.srcset = props.srcSet;
      preview.src = props.src;
    }, 180);
    return () => window.clearTimeout(timer);
  }, [nextPhoto]);
  useEffect(() => {
    const navigate = (event: KeyboardEvent) => {
      if (menu.current?.open) {
        if (event.key === "Escape") {
          event.preventDefault();
          menu.current.open = false;
          menu.current.querySelector("summary")?.focus();
        }
        return;
      }
      if (event.defaultPrevented || event.repeat || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
          (event.target instanceof Element && event.target.closest("input, textarea, select, [contenteditable=true]"))) return;
      const url = event.key === "ArrowLeft" ? previousUrl : event.key === "ArrowRight" ? nextUrl : null;
      if (url) { event.preventDefault(); onNavigate(url); }
    };
    function closeOnOutside(event: PointerEvent) {
      if (menu.current?.open && event.target instanceof Node && !menu.current.contains(event.target)) menu.current.open = false;
    }
    window.addEventListener("keydown", navigate);
    document.addEventListener("pointerdown", closeOnOutside);
    return () => {
      window.removeEventListener("keydown", navigate);
      document.removeEventListener("pointerdown", closeOnOutside);
    };
  }, [onNavigate, previousUrl, nextUrl]);
  const brief = story ? storyBrief(story) : "";
  const translation = useStoryTranslation(story, brief);
  const headline = translation.translated?.title ?? story?.title ?? "";
  const lead = translation.translated?.brief ?? brief;
  return (
    <main className="reader">
      <header className="masthead">
        <Link aria-label="VietNews, trang chủ" className="wordmark" href="/">Viet<span>News</span></Link>
        <nav className="editions" aria-label="Kênh tin">
          <Link href={readerUrl({language: "vi"})} aria-current={language === "vi" ? "page" : undefined}><Newspaper size={16}/> Báo Việt</Link>
          <Link href={readerUrl({language: "en"})} aria-current={language === "en" ? "page" : undefined}><Globe2 size={16}/> Thế giới <small>EN</small></Link>
        </nav>
        <div className="tools">
          {(previousUrl || nextUrl) && <nav className="desk-turns" aria-label="Chuyển bài bằng chuột">
            <button type="button" title="Tin trước (←)" aria-label="Tin trước" disabled={!previousUrl}
              onClick={() => previousUrl && onNavigate(previousUrl)}><ArrowLeft size={17}/></button>
            <button type="button" title="Tin tiếp (→)" aria-label="Tin tiếp" disabled={!nextUrl}
              onClick={() => nextUrl && onNavigate(nextUrl)}><ArrowRight size={17}/></button>
          </nav>}
          <label className="publisher"><span className="sr-only">Chọn nguồn báo</span>
            <select value={source} onChange={event => window.location.assign(readerUrl({language, source: event.target.value}))}>
              <option value="">Tất cả nguồn</option>
              {publishers.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select><ChevronDown size={14} aria-hidden="true"/>
          </label>
          <details ref={menu} key={readerUrl(filters, story?.id)} className="filter-panel">
            <summary aria-label="Tùy chọn bản tin"><ListFilter size={18}/></summary>
            <div className="filter-popover">
              {(previousUrl || nextUrl) && <nav className="story-menu-links" aria-label="Chuyển bản tin">
                {previousUrl && <Link href={previousUrl} prefetch={false} onNavigate={event => { event.preventDefault(); onNavigate(previousUrl); }} rel="prev"><ArrowLeft size={16}/> Tin trước</Link>}
                {nextUrl && <Link href={nextUrl} prefetch={false} onNavigate={event => { event.preventDefault(); onNavigate(nextUrl); }} rel="next">Tin tiếp <ArrowRight size={16}/></Link>}
              </nav>}
              <form action="/" className="filters">
                <input type="hidden" name="language" value={language}/>
                {source && <input type="hidden" name="source" value={source}/>}
                <label><Search size={15}/><input type="search" name="q" defaultValue={q} placeholder="Tìm trong bản tin" aria-label="Tìm trong bản tin"/></label>
                <select aria-label="Chuyên mục" name="category" defaultValue={category}><option value="">Mọi chuyên mục</option>
                  {availableCategories.map(key => <option key={key} value={key}>{categories[key]}</option>)}
                </select>
                <button type="submit">Áp dụng</button>
                {(q || category) && <Link href={readerUrl({language, source})}>Xóa bộ lọc</Link>}
              </form>
              {language === "en" && translation.pack !== "hidden" && <button type="button" className="language-pack"
                disabled={typeof translation.pack === "number"} onClick={translation.install}>
                {typeof translation.pack === "number" ? `Đang tải gói dịch · ${translation.pack}%` :
                  translation.pack === "failed" ? "Thử tải lại gói dịch Anh–Việt" : "Tải gói dịch Anh–Việt trên thiết bị"}
              </button>}
              <Link href="/cong-cu" prefetch={false}>Tạo ảnh bản tin</Link>
            </div>
          </details>
        </div>
      </header>
      {story ?
        <SwipeStory id={story.id} lang={translation.translated ? "vi" : language} previousUrl={previousUrl} nextUrl={nextUrl} onNavigate={onNavigate}>
          <div className="visual">
            <StoryPhoto story={story} publisher={publisher}/>
          </div>
          <div className="story-copy">
            {story.language === "en" ? <div className="story-language" lang="vi">
              <span className="source-stamp">{publisher}</span>
              <button type="button" onClick={translation.toggle} aria-pressed={translation.active}
                title="Chuyển ngôn ngữ của tiêu đề và tóm tắt">
                <Languages size={15} aria-hidden="true"/>{translation.active ? "Xem bản gốc" : "Dịch sang tiếng Việt"}
              </button>
            </div> : <span className="source-stamp">{publisher}</span>}
            {translation.active && <div className="translation-status" lang="vi" role="status">
              {translation.translated ? "Bản dịch máy" : translation.error ?
                <>{translation.error} <button type="button" onClick={translation.retry}>Thử lại</button></> : "Đang dịch sang tiếng Việt…"}
            </div>}
            <h1 ref={heading} tabIndex={-1} className={headline.length > 95 ? "long-title" : undefined}>{headline.normalize("NFC")}</h1>
            {lead && <p className="brief">{lead}</p>}
          </div>
          <footer className="story-footer" lang="vi">
            <div className="byline"><time dateTime={story.published_at}>{dateFormat.format(new Date(story.published_at))}</time>
              {categories[story.category] && story.category !== "other" && <><span aria-hidden="true">·</span><span>{categories[story.category]}</span></>}
            </div>
            {translation.active ?
              <Link className="read-original" href={`/doc/${story.id}${readerUrl(filters).slice(1)}`} prefetch={false} lang="vi">
                Đọc bản dịch <ArrowRight size={16}/></Link> :
              <a className="read-original" href={story.source_url} target="_blank" rel="noopener noreferrer" lang="vi">
                Đọc chi tiết <ArrowUpRight size={16}/></a>}
          </footer>
        </SwipeStory> : <div className="empty" role="status">
        <h1>{failed ? "Chưa tải được bản tin" : missingStory ? "Bản tin này không còn trong kênh" : q || category ? "Không tìm thấy tin phù hợp" : "Chưa có tin mới"}</h1>
        {failed ? <button type="button" onClick={() => window.location.reload()}>Thử tải lại</button> :
          q || category ? <Link href={readerUrl({language, source})}>Xóa bộ lọc</Link> :
          <Link href={readerUrl({language})}>Xem tất cả tin trong kênh</Link>}
      </div>}
    </main>
  );
}
