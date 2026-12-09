import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import CrawlForm from "@/components/CrawlForm";
import "./tool.css";

export const metadata = { title: "Tạo ảnh bản tin · VietNews" };

export default function ArticleTool() {
  return <main className="image-tool">
    <header className="tool-header">
      <Link className="wordmark" href="/" aria-label="VietNews, trang chủ">Viet<span>News</span></Link>
      <Link href="/" className="tool-back"><ArrowLeft size={16}/> Trở về bản tin</Link>
    </header>
    <section className="tool-content">
      <h1>Tạo ảnh bản tin</h1>
      <p className="tool-intro">Tạo ảnh PNG từ tiêu đề và tóm tắt của một bài trên VietnamPlus.</p>
      <CrawlForm />
    </section>
  </main>;
}
