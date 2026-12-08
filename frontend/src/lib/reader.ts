export type Edition = "vi" | "en";
export interface NewsSource { id: string; name: string; language: Edition }
export interface Story {
  id: string; title: string; summary: string; source_url: string; published_at: string;
  thumbnail_url?: string | null; rendered_image_url?: string | null;
  reader_intro?: string | null; reader_image?: string | null; reader_image_alt?: string | null;
  source: string; language: Edition; category: string;
}
/** Prefer whole sentences from the publisher's lead. Leave the full copy in storage. */
export function storyBrief(story: Story): string {
  const limit = 208;
  const candidates = [story.reader_intro, story.summary].map(value => (value || "").normalize("NFC").trim())
    .filter(value => value && value !== story.title.normalize("NFC"));
  const segmenter = new Intl.Segmenter(story.language, {granularity: "sentence"});
  for (const text of candidates) {
    if (text.length <= limit) return text;
    let brief = "";
    for (const {segment} of segmenter.segment(text)) {
      const next = (brief + " " + segment.trim()).trim();
      if (next.length > limit) break;
      brief = next;
    }
    if (brief) return brief;
  }
  const lead = candidates[0];
  if (!lead) return "";
  const words = lead.slice(0, limit - 1).replace(/\s+\S*$/, "").trimEnd();
  return (words || lead.slice(0, limit - 1)) + "…";
}

export interface Filters { language: Edition; source: string; q: string; category: string }
export const categories: Record<string, string> = {
  "chinh-tri": "Chính trị", "kinh-te": "Kinh tế", "the-gioi": "Thế giới",
  "xa-hoi": "Xã hội", "the-thao": "Thể thao", "khoa-hoc": "Khoa học", "van-hoa": "Văn hóa", "other": "Khác",
};

export function readerUrl(filters: Partial<Filters>, story?: string) {
  const params = new URLSearchParams({language: filters.language || "vi"});
  if (filters.source) params.set("source", filters.source);
  if (filters.q) params.set("q", filters.q);
  if (filters.category) params.set("category", filters.category);
  if (story) params.set("story", story);
  return "/?" + params.toString();
}

export function filterStories(articles: Story[], filters: Filters) {
  const edition = articles.filter(item => item.language === filters.language && (!filters.source || item.source === filters.source));
  const query = filters.q.normalize("NFC").trim().toLowerCase();
  const matches = edition.filter(item => (!filters.category || item.category === filters.category) &&
    (item.title + " " + item.summary).normalize("NFC").toLowerCase().includes(query));
  const availableCategories = [...new Set(edition.map(item => item.category))].filter(key => categories[key]);
  return {matches, availableCategories};
}

export function selectCard(matches: Story[], filters: Filters, id?: string) {
  const index = Math.max(0, matches.findIndex(item => item.id === id));
  return {
    story: matches[index] || null, nextStory: matches[index + 1] || null,
    previousUrl: index > 0 ? readerUrl(filters, matches[index - 1].id) : null,
    nextUrl: index + 1 < matches.length ? readerUrl(filters, matches[index + 1].id) : null,
  };
}
