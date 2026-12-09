import React from "react";
import {cleanup, fireEvent, render, screen} from "@testing-library/react";
import {afterEach, expect, it, vi} from "vitest";
import ArticleTranslation, {type Passage} from "../ArticleTranslation";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("translates the article in reading order, leaves the source visible on failure and can resume", async () => {
  const passages: Passage[] = [{kind: "title", text: "The title"}, {kind: "heading", text: "More news"},
    {kind: "paragraph", text: "The last paragraph."}];
  const ok = (text: string) => Response.json({responseStatus: 200, responseData: {translatedText: text}});
  const fetcher = vi.fn().mockResolvedValueOnce(ok("Tiêu đề")).mockResolvedValueOnce(ok("Tin khác"))
    .mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(ok("Đoạn cuối."));
  vi.stubGlobal("fetch", fetcher);
  render(<ArticleTranslation publisher="DW" passages={passages}/>);
  await screen.findByRole("heading", {name: "Tiêu đề"});
  await screen.findByRole("heading", {name: "Tin khác"});
  fireEvent.click(await screen.findByRole("button", {name: "Thử lại"}));
  expect((await screen.findByText("Đoạn cuối.")).lang).toBe("vi");
  expect(fetcher).toHaveBeenCalledTimes(4);
  fireEvent.click(screen.getByRole("button", {name: "Xem tiếng Anh"}));
  expect(screen.getByText("The last paragraph.").lang).toBe("en");
});

it("requests each passage when it enters the reading area", async () => {
  let enter!: (index: number) => void;
  const elements: Element[] = [];
  class Observer {
    constructor(callback: (entries: Partial<IntersectionObserverEntry>[]) => void) {
      enter = index => callback([{target: elements[index], isIntersecting: true}]);
    }
    observe(element: Element) { elements.push(element); }
    disconnect() {}
  }
  vi.stubGlobal("IntersectionObserver", Observer);
  const fetcher = vi.fn(async (url: string) => Response.json({responseStatus: 200,
    responseData: {translatedText: new URL(url).searchParams.get("q") === "First visible" ? "Đầu bài" : "Cuối bài"}}));
  vi.stubGlobal("fetch", fetcher);
  render(<ArticleTranslation publisher="BBC News" passages={[{kind: "title", text: "First visible"},
    {kind: "paragraph", text: "Further down"}]}/>);
  expect(fetcher).not.toHaveBeenCalled();
  enter(0);
  await screen.findByRole("heading", {name: "Đầu bài"});
  expect(fetcher).toHaveBeenCalledTimes(1);
  enter(1);
  await screen.findByText("Cuối bài");
  expect(fetcher).toHaveBeenCalledTimes(2);
});
