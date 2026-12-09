"use client";

import { useEffect, useRef, useState } from "react";
import { cachedTranslation, canInstallLanguagePack, installLanguagePack, translateCard, TranslationQuotaError } from "@/lib/translation";
import type { Story } from "@/lib/reader";

const preference = "vietnews.world-language";

export default function useStoryTranslation(story: Story | null, brief: string) {
  const [enabled, setEnabled] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [failure, setFailure] = useState<{key: string; message: string} | null>(null);
  const [, refresh] = useState(0);
  const [pack, setPack] = useState<"hidden" | "offer" | "failed" | number>("hidden");
  const download = useRef<AbortController | null>(null);
  const world = story?.language === "en";
  const active = world && enabled;
  const title = story?.title || "";
  const key = JSON.stringify([story?.id, title, brief, attempt]);
  const translated = active ? cachedTranslation(title, brief) : null;

  useEffect(() => {
    try { setEnabled(localStorage.getItem(preference) === "vi"); } catch { /* Optional preference. */ }
  }, []);

  useEffect(() => {
    let present = true;
    setPack("hidden");
    if (world) canInstallLanguagePack().then(available => {
      if (present && available) setPack("offer");
    }).catch(() => {});
    return () => { present = false; download.current?.abort(); download.current = null; };
  }, [world]);

  async function install() {
    if (download.current) return;
    const controller = new AbortController();
    download.current = controller;
    setPack(0);
    try {
      await installLanguagePack(controller.signal, percent => {
        if (!controller.signal.aborted) setPack(percent);
      });
      if (!controller.signal.aborted) { setPack("hidden"); setAttempt(v => v + 1); }
    } catch {
      if (!controller.signal.aborted) setPack("failed");
    } finally {
      if (download.current === controller) download.current = null;
    }
  }

  useEffect(() => {
    if (!active || cachedTranslation(title, brief)) return;
    const controller = new AbortController();
    let cancelled = false;
    const timeout = window.setTimeout(() => controller.abort(), 18000);
    // A quick swipe past a card should not spend the reader's translation quota.
    const start = window.setTimeout(() => {
      translateCard(title, brief, controller.signal).then(() => {
        if (!cancelled) refresh(v => v + 1);
      }).catch(error => {
        if (!cancelled) setFailure({key, message: error instanceof TranslationQuotaError
          ? "Tạm hết lượt dịch thẻ tin." : "Chưa dịch được thẻ tin."});
      }).finally(() => window.clearTimeout(timeout));
    }, 120);
    return () => {
      cancelled = true;
      window.clearTimeout(start);
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [active, key, title, brief]);

  function toggle() {
    setEnabled(!enabled);
    setFailure(null);
    try { localStorage.setItem(preference, enabled ? "en" : "vi"); } catch { /* Use current tab. */ }
  }

  return {active, translated, toggle, pack, install, error: active && !translated && failure?.key === key ? failure.message : null,
    retry: () => { setFailure(null); setAttempt(v => v + 1); }};
}
