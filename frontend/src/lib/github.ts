export const periods = {day: "Ngày", month: "Tháng", year: "Năm"} as const;
export type Period = keyof typeof periods;
export function periodOf(value: unknown): Period {
  return value === "month" || value === "year" ? value : "day";
}
export interface Repo {
  full_name: string; language: string; description: string; stars: number | null; forks: number | null;
  rank: number; gain: number | null; days?: number;
}
export interface Board { period: Period; updated_at: string | null; observed_days: number | null; items: Repo[] }
export function boardUrl(period: Period, name?: string) {
  const q = new URLSearchParams({period});
  if (name) q.set("story", name);
  return "/github?" + q.toString();
}
export const rowId = (name: string) => "repo-" + name.toLowerCase().replace("/", ".");
export const rankingRowUrl = (period: Period, name: string) => boardUrl(period) + "#" + encodeURIComponent(rowId(name));
export function detailUrl(period: Period, name: string, fromCard = false) {
  return "/github/" + name.split("/").map(encodeURIComponent).join("/") + "?period=" + period + (fromCard ? "&from=card" : "");
}
export const number = (v: number | null | undefined) => v == null ? "—" : v.toLocaleString("vi-VN");
export const date = (s: string) => new Intl.DateTimeFormat("vi-VN", {dateStyle:"short", timeZone:"Asia/Ho_Chi_Minh"}).format(new Date(s));
