import Link from "next/link";
import { GitFork, Globe2, Newspaper } from "lucide-react";
import { readerUrl } from "@/lib/reader";
import type { ReactNode } from "react";

export default function ReaderHeader({edition, children}: { edition: "vi" | "en" | "github"; children?: ReactNode }) {
  return <header className="masthead">
    <Link aria-label="VietNews, trang chủ" className="wordmark" href="/">Viet<span>News</span></Link>
    <nav className="editions" aria-label="Kênh tin">
      <Link href={readerUrl({language: "vi"})} aria-current={edition === "vi" ? "page" : undefined}><Newspaper size={16}/> Báo Việt</Link>
      <Link href={readerUrl({language: "en"})} aria-current={edition === "en" ? "page" : undefined}><Globe2 size={16}/> Thế giới <small>EN</small></Link>
      <Link href="/github" aria-current={edition === "github" ? "page" : undefined}><GitFork size={16}/> GitHub</Link>
    </nav>
    {children}
  </header>;
}
