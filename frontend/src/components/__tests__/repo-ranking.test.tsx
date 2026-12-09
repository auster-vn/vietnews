import { render, screen, within } from "@testing-library/react";
import { describe, it, expect } from "vitest";
import RepoRanking from "../RepoRanking";
import { repositoryUrl, type Board, type Repo } from "@/lib/github";

const repo: Repo = {full_name:"Octo/Planet", description:"Planet viewer", language:"Go", rank:1, stars:120, forks:1, gain:0, days:4};
const board: Board = {period:"day", observed_days: null, updated_at:null, items:[repo, {...repo,full_name:"Octo/Moon",rank:2,gain:30,days:2}]};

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
  it("limits legacy repository redirects to owner/repo names on GitHub", () => {
    expect(repositoryUrl("Octo/my.repo-v2")).toBe("https://github.com/Octo/my.repo-v2");
    for (const invalid of ["octo", "a/..", "a/b/c", "//example.com", "a/b?next=other"]) {
      expect(repositoryUrl(invalid)).toBeUndefined();
    }
  });
  it("uses distinct days and shows coverage for the yearly ranking", () => {
    render(<RepoRanking board={{...board, period:"year", observed_days:7}} period="year"/>);
    expect(screen.getByText("Đã ghi nhận 7/365 ngày")).toBeDefined();
    expect(screen.getByRole("columnheader",{name:"Ngày Trending"})).toBeDefined();
    expect(within(screen.getAllByRole("row")[1]).getByText("4")).toBeDefined();
  });
  it("keeps a retry action for the chosen period when the board is unavailable", () => {
    render(<RepoRanking board={null} period="month"/>);
    expect(screen.getByRole("link",{name:"Tải lại bảng"}).getAttribute("href")).toBe("/github?period=month");
    expect(screen.queryByRole("link",{name:"Xem từng repo"})).toBeNull();
  });
});
