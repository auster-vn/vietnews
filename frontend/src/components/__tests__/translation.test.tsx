import React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import MainFeed from "../MainFeed";
import { translationChunks } from "@/lib/translation";
import type { Story } from "@/lib/reader";

const article: Story = {id: "a", title: "Rail project", summary: "Work begins today.", language: "en", source: "bbc",
  source_url: "https://www.bbc.com/news/test?ref=world&x=1", category: "the-gioi", published_at: "2026-12-09T00:00:00Z"};
function reader(story: Story) {
  return <MainFeed story={story} failed={false} sources={[]} availableCategories={[]} onNavigate={() => {}}
    previousUrl={null} nextUrl={null} nextStory={null} filters={{language: story.language, source: "", category: "", q: ""}}/>;
}
function response(translation: string) {
  return Response.json({responseStatus: 200, responseData: {translatedText: translation}});
}
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe("World edition translation", () => {
  it("translates only on request, reuses a translation and opens the Vietnamese article reader", async () => {
    const fetcher = vi.fn(async (url: string) => response(new URL(url).searchParams.get("q") === article.title
      ? "Dự án đường sắt" : "Khởi công hôm nay."));
    vi.stubGlobal("fetch", fetcher);
    const view = render(reader(article));
    expect(fetcher).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", {name: "Dịch sang tiếng Việt"}));
    await screen.findByRole("heading", {name: "Dự án đường sắt"});
    expect(screen.getByText("Khởi công hôm nay.")).toBeDefined();
    expect(screen.getByRole("article").lang).toBe("vi");
    const link = new URL(screen.getByRole("link", {name: "Đọc bản dịch"}).getAttribute("href")!, "https://example.test");
    expect(link.pathname).toBe("/doc/" + article.id);
    expect(link.searchParams.get("language")).toBe("en");
    view.unmount();
    render(reader(article));
    await screen.findByRole("heading", {name: "Dự án đường sắt"});
    expect(fetcher).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByRole("button", {name: "Xem bản gốc"}));
    expect(screen.getByRole("heading").textContent).toBe(article.title);
    expect(screen.getByRole("link", {name: "Đọc chi tiết"}).getAttribute("href")).toBe(article.source_url);
  });

  it("does not display a late result on another card and restores after a failed request", async () => {
    let resolveFirst!: (value: Response) => void;
    const fetcher = vi.fn()
      .mockImplementationOnce(() => new Promise<Response>(resolve => { resolveFirst = resolve; }))
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(response("Bài thứ hai"));
    vi.stubGlobal("fetch", fetcher);
    const first = {...article, title: "First slow story", summary: ""};
    const view = render(reader(first));
    fireEvent.click(screen.getByRole("button", {name: "Dịch sang tiếng Việt"}));
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1));
    view.rerender(reader({...first, id: "b", title: "Second story"}));
    await screen.findByRole("button", {name: "Thử lại"});
    await act(async () => resolveFirst(response("Bài cũ")));
    expect(screen.getByRole("heading").textContent).toBe("Second story");
    fireEvent.click(screen.getByRole("button", {name: "Thử lại"}));
    await screen.findByRole("heading", {name: "Bài thứ hai"});
    view.rerender(reader({...article, title: "Tiêu đề Việt", language: "vi"}));
    expect(screen.queryByRole("button", {name: /Dịch sang|Xem bản gốc/})).toBeNull();
    expect(screen.getByRole("heading").textContent).toBe("Tiêu đề Việt");
  });

  it("uses an installed browser translator and decodes online entities on native failure", async () => {
    const destroy = vi.fn();
    const translate = vi.fn().mockResolvedValueOnce("Thời tiết").mockRejectedValueOnce(new Error("lost model"));
    vi.stubGlobal("Translator", {availability: async () => "available", create: async () => ({translate, destroy})});
    const fetcher = vi.fn().mockResolvedValueOnce(response("Mưa &amp; gió"));
    vi.stubGlobal("fetch", fetcher);
    const view = render(reader({...article, title: "Weather", summary: "Rain & wind"}));
    fireEvent.click(screen.getByRole("button", {name: "Dịch sang tiếng Việt"}));
    await screen.findByRole("heading", {name: "Thời tiết"});
    expect(screen.getByText("Mưa & gió")).toBeDefined();
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(destroy).toHaveBeenCalledOnce();
    view.rerender(reader({...article, title: "Weather", summary: ""}));
    expect(screen.getByRole("heading").textContent).toBe("Thời tiết");
  });

  it("splits long Unicode text at the provider byte limit without losing characters", () => {
    const text = "Global markets ".repeat(45) + "📰".repeat(145);
    const chunks = translationChunks(text);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.every(chunk => new TextEncoder().encode(chunk).length <= 500)).toBe(true);
    expect(chunks.join("").replaceAll(" ", "")).toBe(text.replaceAll(" ", ""));
  });

  it("starts a native language pack download only when the reader selects it", async () => {
    let installed = false;
    const create = vi.fn(async () => {
      installed = true;
      return {translate: async () => "Bản tin ngoại tuyến", destroy() {}};
    });
    vi.stubGlobal("Translator", {availability: async () => installed ? "available" : "downloadable", create});
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    render(reader({...article, title: "Offline edition", summary: ""}));
    fireEvent.click(screen.getByLabelText("Tùy chọn bản tin"));
    const install = await screen.findByRole("button", {name: "Tải gói dịch Anh–Việt trên thiết bị"});
    expect(create).not.toHaveBeenCalled();
    fireEvent.click(install);
    await waitFor(() => expect(screen.queryByText("Đang tải gói dịch · 0%")).toBeNull());
    fireEvent.click(screen.getByRole("button", {name: "Dịch sang tiếng Việt"}));
    await screen.findByRole("heading", {name: "Bản tin ngoại tuyến"});
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("can translate while the browser's language-pack availability check is stalled", async () => {
    vi.stubGlobal("Translator", {availability: () => new Promise(() => {}), create: vi.fn()});
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response("Tin đã dịch")));
    render(reader({...article, title: "Slow component manager", summary: ""}));
    fireEvent.click(screen.getByRole("button", {name: "Dịch sang tiếng Việt"}));
    await screen.findByRole("heading", {name: "Tin đã dịch"});
  });

  it("reports an exhausted quota, keeps the original and offers full article translation", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({quotaFinished: true, responseStatus: 429})));
    render(reader({...article, title: "A different headline", summary: ""}));
    fireEvent.click(screen.getByRole("button", {name: "Dịch sang tiếng Việt"}));
    await screen.findByText("Tạm hết lượt dịch thẻ tin.");
    expect(screen.getByRole("heading").textContent).toBe("A different headline");
    expect(screen.getByRole("link", {name: "Đọc bản dịch"})).toBeDefined();
  });
});
