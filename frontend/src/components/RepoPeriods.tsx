import Link from "next/link";
import { boardUrl, periods, type Period } from "@/lib/github";

export default function RepoPeriods({period}: {period: Period}) {
  return <nav className="period-tabs" aria-label="Kỳ xếp hạng">
    {(Object.keys(periods) as Period[]).map(p => <Link key={p} href={boardUrl(p)}
      aria-current={p === period ? "page" : undefined}>{periods[p]}</Link>)}
  </nav>;
}
