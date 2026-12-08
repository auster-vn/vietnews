import Link from "next/link";
import CrawlForm from "@/components/CrawlForm";

export default function ArticleTool() {
  return <main className="min-h-screen bg-slate-950 px-4 py-8 text-white">
    <div className="max-w-4xl mx-auto"><Link href="/">← Trở về bản tin</Link></div>
    <CrawlForm />
  </main>;
}
