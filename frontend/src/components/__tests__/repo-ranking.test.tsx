import { render, screen, within } from "@testing-library/react";
import { describe, it, expect } from "vitest";
import RepoRanking from "../RepoRanking";
import { rankingRowUrl, type Board, type Repo } from "@/lib/github";

const repo: Repo = {full_name:"Octo/Planet", description:"Planet viewer", language:"Go", rank:1, stars:120, forks:1, gain:0, days:4};
const board: Board = {period:"day", observed_days: null, updated_at:null, items:[repo, {...repo,full_name:"Octo/Moon",rank:2,gain:30,days:2}]};

describe("GitHub ranking index", () => {
  it("keeps source order, opens details directly and exposes the swipe deck separately", () => {
    render(<RepoRanking board={board} period="day"/>);
    const rows = within(screen.getByRole("table")).getAllByRole("row");
    const link = within(rows[1]).getByRole("link", {name:"Chi tiết Octo/Planet"});
    expect(link.getAttribute("href")).toBe("/github/Octo/Planet?period=day");
    expect(within(rows[1]).getByText("+0")).toBeDefined();
    expect(within(rows[2]).getByRole("link").textContent).toBe("Moon");
    expect(screen.getByRole("link",{name:"Xem từng repo"}).getAttribute("href")).toBe("/github?period=day&story=Octo%2FPlanet");
    expect(rankingRowUrl("day",repo.full_name)).toBe("/github?period=day#" + rows[1].id);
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
