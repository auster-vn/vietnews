import Link from "next/link";
import { Layers } from "lucide-react";
import ReaderHeader from "./ReaderHeader";
import OwnerImage from "./OwnerImage";
import RepoPeriods from "./RepoPeriods";
import { boardUrl, date, detailUrl, number, periods, rowId, type Board, type Period } from "@/lib/github";

const metricLabel = {day: "Sao hôm nay", month: "Sao trong tháng", year: "Ngày Trending"};

export default function RepoRanking({board, period}: {board: Board | null; period: Period}) {
  const rows = board?.items ?? [];
  return <main className="reader repo-reader ranking-page">
    <ReaderHeader edition="github"><div className="tools"><RepoPeriods period={period}/></div></ReaderHeader>
    <section className="ranking-sheet" aria-labelledby="ranking-title">
      <header className="ranking-heading">
        <div><h1 id="ranking-title">GitHub Trending</h1>
          {board && <p className="ranking-meta">
            <span>{number(rows.length)} repo</span>
            {period === "year" && <span>Đã ghi nhận {number(board.observed_days)}/365 ngày</span>}
            {board.updated_at && <time dateTime={board.updated_at}>Cập nhật {date(board.updated_at)}</time>}
          </p>}
        </div>
        {rows.length > 0 && <Link className="ranking-read" href={boardUrl(period, rows[0].full_name)}><Layers size={16} aria-hidden="true"/> Xem từng repo</Link>}
      </header>
      {rows.length ? <table className="ranking-table">
        <caption className="sr-only">{`Bảng xếp hạng GitHub theo ${periods[period].toLowerCase()}`}</caption>
        <thead><tr>
          <th scope="col" className="rank-col">Hạng</th><th scope="col">Repo</th>
          <th scope="col" className="lang-col">Ngôn ngữ</th><th scope="col" className="total-col">Tổng sao</th>
          <th scope="col" className="metric-col">{metricLabel[period]}</th>
        </tr></thead>
        <tbody>{rows.map(repo => {
          const [owner, name] = repo.full_name.split("/");
          const metric = period === "year" ? repo.days : repo.gain;
          return <tr key={repo.full_name} id={rowId(repo.full_name)} tabIndex={-1}>
            <td className="rank-col">{repo.rank}</td>
            <th scope="row">
              <div className="rank-project">
                <OwnerImage owner={owner} compact/>
                <div className="rank-project-copy">
                  <span className="rank-owner">{owner}</span>
                  <Link prefetch={false} className="rank-project-link" href={detailUrl(period,repo.full_name)}
                    aria-label={`Chi tiết ${repo.full_name}`}>{name}</Link>
                  {repo.description && <span className="rank-desc" dir="auto">{repo.description}</span>}
                </div>
              </div>
            </th>
            <td className="lang-col">{repo.language || "—"}</td><td className="total-col">{number(repo.stars)}</td>
            <td className="metric-col">{period !== "year" && metric != null ? "+" : ""}{number(metric)}</td>
          </tr>;
        })}</tbody>
      </table> : <div className="ranking-empty" role="status">
        <p>{board ? "Đang chờ dữ liệu cho kỳ này." : "Chưa tải được bảng xếp hạng."}</p>
        <a href={boardUrl(period)}>Tải lại bảng</a>
      </div>}
    </section>
  </main>;
}
