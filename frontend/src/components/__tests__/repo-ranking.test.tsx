import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, it, expect } from "vitest";
import RepoRanking from "../RepoRanking";
import { repositoryUrl, type Board, type Repo } from "@/lib/github";

const repo: Repo = {full_name:"Octo/Planet", description:"Planet viewer", language:"Go", rank:1, stars:120, forks:1, gain:0};
const board: Board = {period:"day", metric: "stars_gained", updated_at:null, items:[repo, {...repo,full_name:"Octo/Moon",rank:2,gain:30}]};

describe("GitHub ranking index", () => {
  it("links each ranked row directly to its matching GitHub repository", () => {
    render(<RepoRanking board={board} period="day"/>);
    const rows = within(screen.getByRole("table")).getAllByRole("row");
    for (const [index, item] of board.items.entries()) {
      const row = within(rows[index + 1]);
      const link = row.getByRole("link", {name: `Mở ${item.full_name} trên GitHub`});
      expect(link.getAttribute("href")).toBe(`https://github.com/${item.full_name}`);
      expect(row.getAllByRole("link")).toHaveLength(1);
    }
    expect(within(rows[1]).getByText("+0")).toBeDefined();
    expect(screen.queryByRole("link", {name: "Xem từng repo"})).toBeNull();
  });
  it("opens only the selected row when clicking its rank, avatar or star count", () => {
    render(<RepoRanking board={board} period="day"/>);
    const rows = screen.getAllByRole("row").slice(1);
    const opened: string[] = [];
    for (const row of rows) {
      const link = within(row).getByRole("link");
      link.addEventListener("click", event => {
        event.preventDefault();
        opened.push(link.getAttribute("href")!);
      });
    }
    fireEvent.click(within(rows[0]).getByText("1"));
    fireEvent.click(rows[1].querySelector("img")!);
    fireEvent.click(within(rows[0]).getByText("+0"));
    expect(opened).toEqual([
      "https://github.com/Octo/Planet",
      "https://github.com/Octo/Moon",
      "https://github.com/Octo/Planet",
    ]);
  });
  it("limits legacy repository redirects to owner/repo names on GitHub", () => {
    expect(repositoryUrl("Octo/my.repo-v2")).toBe("https://github.com/Octo/my.repo-v2");
    for (const invalid of ["octo", "a/..", "a/b/c", "//example.com", "a/b?next=other"]) {
      expect(repositoryUrl(invalid)).toBeUndefined();
    }
  });
  it("shows annual star gains and offers the all-time board", () => {
    render(<RepoRanking board={{...board, period:"year"}} period="year"/>);
    expect(screen.getByRole("columnheader",{name:"Sao trong 365 ngày"}).getAttribute("aria-sort")).toBe("descending");
    expect(within(screen.getAllByRole("row")[2]).getByText("+30")).toBeDefined();
    expect(screen.getByRole("link",{name:"Tổng sao"}).getAttribute("href")).toBe("/github?period=all");
  });
  it("shows total stars once, without a gain prefix", () => {
    render(<RepoRanking board={{...board, period:"all", metric:"total_stars"}} period="all"/>);
    expect(screen.getAllByRole("columnheader",{name:"Tổng sao"})).toHaveLength(1);
    expect(within(screen.getAllByRole("row")[1]).getByText("120")).toBeDefined();
    expect(screen.queryByText("+0")).toBeNull();
  });
  it("keeps a retry action for the chosen period when the board is unavailable", () => {
    render(<RepoRanking board={null} period="month"/>);
    expect(screen.getByRole("link",{name:"Tải lại bảng"}).getAttribute("href")).toBe("/github?period=month");
    expect(screen.queryByRole("link",{name:"Xem từng repo"})).toBeNull();
  });
});
