import ReaderHeader from "./ReaderHeader";
import OwnerImage from "./OwnerImage";
import RepoRow from "./RepoRow";
import RepoPeriods from "./RepoPeriods";
import { boardUrl, date, number, periods, repositoryUrl, rowId, type Board, type Period } from "@/lib/github";

const metrics = {
  day: {label: "Sao trong ngày", source: "GitHub Trending", url: "https://github.com/trending?since=daily"},
  month: {label: "Sao trong tháng", source: "GitHub Trending", url: "https://github.com/trending?since=monthly"},
  year: {label: "Sao trong 365 ngày", source: "TrendRepo", url: "https://trendrepo.dev/?sort=gained&w=1y"},
  all: {label: "Tổng sao", source: "GitHub Search", url: "https://github.com/search?q=stars%3A%3E10000+fork%3Atrue&type=repositories&s=stars&o=desc"},
};

export default function RepoRanking({board, period}: {board: Board | null; period: Period}) {
  const total = period === "all";
  const rows = board?.metric === (total ? "total_stars" : "stars_gained") ? board.items : [];
  const metric = metrics[period];
  return <main className="reader repo-reader ranking-page">
    <ReaderHeader edition="github"/>
    <section className="ranking-sheet" aria-labelledby="ranking-title">
      <header className="ranking-heading">
        <div><h1 id="ranking-title">Bảng xếp hạng GitHub</h1>
        {board && <p className="ranking-meta">
          <span>{number(rows.length)} repo</span>
          <a href={metric.url}>{metric.source}</a>
          {board.updated_at && <time dateTime={board.updated_at}>Cập nhật {date(board.updated_at)}</time>}
        </p>}</div>
        <RepoPeriods period={period}/>
      </header>
      {rows.length ? <table className="ranking-table">
        <caption className="sr-only">{`Bảng xếp hạng GitHub theo ${periods[period].toLowerCase()}`}</caption>
        <thead><tr>
          <th scope="col" className="rank-col">Hạng</th><th scope="col">Repo</th>
          <th scope="col" className="lang-col">Ngôn ngữ</th>{!total && <th scope="col" className="total-col">Tổng sao</th>}
          <th scope="col" className="metric-col" aria-sort="descending">{metric.label}</th>
        </tr></thead>
        <tbody>{rows.map(repo => {
          const [owner, name] = repo.full_name.split("/");
          return <RepoRow key={repo.full_name} id={rowId(repo.full_name)}>
            <td className="rank-col">{repo.rank}</td>
            <th scope="row">
              <a className="rank-project" href={repositoryUrl(repo.full_name)}
                aria-label={`Mở ${repo.full_name} trên GitHub`}>
                <OwnerImage owner={owner}/>
                <span className="rank-project-copy">
                  <span className="rank-owner">{owner}</span>
                  <span className="rank-project-link">{name}</span>
                  {repo.description && <span className="rank-desc" dir="auto">{repo.description}</span>}
                </span>
              </a>
            </th>
            <td className="lang-col">{repo.language || "—"}</td>{!total && <td className="total-col">{number(repo.stars)}</td>}
            <td className="metric-col">{total ? number(repo.stars) : `+${number(repo.gain)}`}</td>
          </RepoRow>;
        })}</tbody>
      </table> : <div className="ranking-empty" role="status">
        <p>{board ? "Đang chờ dữ liệu cho kỳ này." : "Chưa tải được bảng xếp hạng."}</p>
        <a href={boardUrl(period)}>Tải lại bảng</a>
      </div>}
    </section>
  </main>;
}
