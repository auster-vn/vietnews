"use client";

import { useEffect, useRef, useState } from "react";
import { canInstallLanguagePack, translatePassage, TranslationQuotaError } from "@/lib/translation";

export interface Passage {kind: "title" | "intro" | "heading" | "paragraph"; text: string}

export default function ArticleTranslation({passages, publisher}: {passages: Passage[]; publisher: string}) {
  const container = useRef<HTMLElement>(null);
  const [vietnamese, setVietnamese] = useState(true);
  const [results, setResults] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => { canInstallLanguagePack().catch(() => {}); }, []);
  useEffect(() => {
    if (!vietnamese || !container.current) return;
    const queue = new Set<number>();
    const finished = new Set<number>();
    let request: AbortController | undefined;
    let closed = false, running = false, failed = false;

    async function drain() {
      if (running || failed || closed) return;
      running = true;
      try {
        for (const index of queue) {
          queue.delete(index);
          if (closed || finished.has(index)) continue;
          const text = passages[index].text;
          request = new AbortController();
          const timeout = window.setTimeout(() => request?.abort(), 30000);
          try {
            const result = await translatePassage(text, request.signal);
            if (closed) return;
            finished.add(index);
            setResults(previous => ({...previous, [text]: result}));
          } finally { window.clearTimeout(timeout); }
        }
      } catch (cause) {
        if (!closed) {
          failed = true;
          setError(cause instanceof TranslationQuotaError ? "Tạm hết lượt dịch. Bạn vẫn có thể đọc bản gốc." : "Chưa dịch được đoạn này.");
        }
      } finally { running = false; }
    }
    // Translate the visible paragraphs first, with a small look-ahead while scrolling.
    let observer: IntersectionObserver | undefined;
    if (typeof IntersectionObserver === "function") {
      observer = new IntersectionObserver(entries => {
        for (const entry of entries) {
          const index = Number((entry.target as HTMLElement).dataset.passage);
          if (entry.isIntersecting && !finished.has(index)) queue.add(index);
          else queue.delete(index);
        }
        void drain();
      }, {rootMargin: "120px 0px"});
      container.current.querySelectorAll("[data-passage]").forEach(el => observer!.observe(el));
    } else {
      passages.forEach((_, i) => queue.add(i));
      void drain();
    }
    return () => { closed = true; request?.abort(); observer?.disconnect(); };
  }, [vietnamese, passages, attempt]);

  return <article ref={container}>
    <header className="article-language">
      <span className="source-stamp">{publisher}</span>
      <button type="button" aria-pressed={vietnamese} onClick={() => { setError(""); setVietnamese(!vietnamese); }}>
        {vietnamese ? "Xem tiếng Anh" : "Xem tiếng Việt"}
      </button>
    </header>
    {vietnamese && <p className="article-note" role="status">{error ? <>{error} <button type="button" onClick={() => {
      setError(""); setAttempt(n => n + 1);
    }}>Thử lại</button></> : "Bản dịch máy · Từng đoạn được dịch khi bạn đọc."}</p>}
    {passages.map(({kind, text}, index) => {
      const Tag = kind === "title" ? "h1" : kind === "heading" ? "h2" : "p";
      const result = vietnamese && Object.hasOwn(results, text) ? results[text] : "";
      return <Tag data-passage={index} key={index} className={kind === "intro" ? "article-lead" : undefined}
        lang={result ? "vi" : "en"}>{result || text}</Tag>;
    })}
  </article>;
}
