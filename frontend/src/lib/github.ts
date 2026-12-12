export const periods = {day: "Ngày", month: "Tháng", year: "Năm", all: "Tổng sao"} as const;
export type Period = keyof typeof periods;
export function periodOf(value: unknown): Period {
  return value === "month" || value === "year" || value === "all" ? value : "day";
}
export interface Repo {
  full_name: string; language: string; description: string; stars: number | null; forks: number | null;
  rank: number; gain: number | null;
}
export interface Board { period: Period; updated_at: string | null; metric: "stars_gained" | "total_stars"; items: Repo[] }
export const boardUrl = (period: Period) => `/github?period=${period}`;
export const rowId = (name: string) => "repo-" + name.toLowerCase().replace("/", ".");

export function repositoryUrl(fullName: string): string | undefined {
  const match = /^([a-z0-9-]+)\/([\w.-]+)$/i.exec(fullName);
  if (!match || match[2] === "." || match[2] === "..") return undefined;
  return `https://github.com/${match[1]}/${match[2]}`;
}

export const number = (v: number | null | undefined) => v == null ? "—" : v.toLocaleString("vi-VN");
export const date = (s: string) => new Intl.DateTimeFormat("vi-VN", {dateStyle:"short", timeZone:"Asia/Ho_Chi_Minh"}).format(new Date(s));
