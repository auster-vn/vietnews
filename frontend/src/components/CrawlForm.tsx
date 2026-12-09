"use client";

import { useState, type FormEvent } from "react";
import { ArrowUpRight, Copy } from "lucide-react";
import type { Article } from "./Banner";

function articleUrl(input: string) {
  try {
    const url = new URL(input.trim());
    if (["https:", "http:"].includes(url.protocol) && ["vietnamplus.vn", "www.vietnamplus.vn"].includes(url.hostname)
        && !url.username && !url.password && !url.port && url.pathname !== "/") return url.href;
  } catch { /* Show the same field error for malformed and unsupported links. */ }
  return null;
}

export default function CrawlForm() {
  const [url, setUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [fieldError, setFieldError] = useState("");
  const [article, setArticle] = useState<Article | null>(null);
  const [copyMessage, setCopyMessage] = useState("");
  const image = article?.rendered_image_url;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (loading) return;
    const link = articleUrl(url);
    setFieldError("");
    setError("");
    setArticle(null);
    setCopyMessage("");
    if (!link) {
      setFieldError("Hãy dán liên kết đến một bài viết trên vietnamplus.vn.");
      return;
    }
    setLoading(true);
    try {
      const api = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
      const response = await fetch(new URL("/api/articles/crawl-now", api).href, {
        method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify({url: link}),
      });
      if (response.ok) {
        setArticle(await response.json());
      } else {
        setError([404, 422].includes(response.status)
          ? "Chưa đọc được bài viết. Hãy kiểm tra liên kết hoặc chọn bài khác."
          : "Chưa tạo được ảnh. Hãy thử lại sau.");
      }
    } catch {
      setError("Chưa kết nối được với máy chủ. Hãy thử lại.");
    } finally {
      setLoading(false);
    }
  }

  async function copyImage() {
    if (!image) return;
    try {
      await navigator.clipboard.writeText(new URL(image, window.location.href).href);
      setCopyMessage("Đã sao chép liên kết ảnh.");
    } catch {
      setCopyMessage("Hãy chọn “Mở ảnh PNG” để sao chép địa chỉ từ trình duyệt.");
    }
  }

  return <>
    <form className="tool-form" onSubmit={submit} noValidate>
      <label htmlFor="article-url">Liên kết bài viết VietnamPlus</label>
      <div className="tool-fields">
        <input id="article-url" type="url" inputMode="url" autoCapitalize="none" spellCheck={false}
          placeholder="https://www.vietnamplus.vn/…" value={url} readOnly={loading}
          aria-invalid={Boolean(fieldError)} aria-describedby={fieldError ? "link-error" : undefined}
          onChange={event => { setUrl(event.target.value); setFieldError(""); }}/>
        <button className="tool-primary" type="submit" disabled={loading}>{loading ? "Đang tạo ảnh…" : "Tạo ảnh PNG"}</button>
      </div>
      {fieldError && <p id="link-error" className="tool-error" role="alert">{fieldError}</p>}
      {error && <p className="tool-error" role="alert">{error}</p>}
    </form>
    <p className="sr-only" role="status">{loading ? "Đang tạo ảnh bản tin" : article && image ? "Ảnh PNG đã sẵn sàng" : ""}</p>
    {article && <section className="tool-result" aria-label="Kết quả tạo ảnh">
      {image && <a href={image} target="_blank" rel="noopener noreferrer" aria-label="Xem ảnh PNG ở kích thước gốc">
        <img src={image} alt={`Ảnh bản tin: ${article.title}`}/>
      </a>}
      <div>
        <h2>{article.title}</h2>
        {article.summary && <p className="tool-summary">{article.summary}</p>}
        {image ? <div className="tool-actions">
          <a href={image} target="_blank" rel="noopener noreferrer">Mở ảnh PNG <ArrowUpRight size={15}/></a>
          <button type="button" onClick={copyImage}><Copy size={15}/> Sao chép liên kết ảnh</button>
        </div> : <p role="status">Đã đọc được bài viết. Ảnh PNG chưa sẵn sàng, bạn có thể bấm tạo lại.</p>}
        <p role="status" className="tool-feedback">{copyMessage}</p>
        <a className="tool-original" href={article.source_url} target="_blank" rel="noopener noreferrer">Đọc bài gốc <ArrowUpRight size={14}/></a>
        <button className="tool-dismiss" onClick={() => {setArticle(null); setCopyMessage(""); document.getElementById("article-url")?.focus();}}>Đóng xem trước</button>
      </div>
    </section>}
  </>;
}
