"use client";

import { useSearchParams } from "next/navigation";
import { selectCard, type Filters, type NewsSource, type Story } from "@/lib/reader";
import MainFeed from "./MainFeed";

function openCard(url: string) {
  if (location.pathname + location.search !== url) window.history.pushState(null, "", url);
}

export default function ReaderDeck({cards, filters, sources, failed, missingStory, availableCategories}: {
  cards: Story[]; filters: Filters; sources: NewsSource[]; failed: boolean; missingStory: boolean; availableCategories: string[];
}) {
  // Next synchronizes native history with useSearchParams, including browser back/forward.
  const id = useSearchParams().get("story")?.toLowerCase();
  return <MainFeed {...selectCard(cards, filters, id)} filters={filters} sources={sources}
    availableCategories={availableCategories} failed={failed} missingStory={missingStory} onNavigate={openCard}/>;
}
