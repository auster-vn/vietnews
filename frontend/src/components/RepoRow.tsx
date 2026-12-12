"use client";

import type { MouseEvent, ReactNode } from "react";

function openRepository(event: MouseEvent<HTMLTableRowElement>) {
  // The project link handles its own native clicks, including context menus.
  if (event.defaultPrevented || event.button > 1 || event.altKey ||
      (event.target instanceof Element && event.target.closest("a")) ||
      window.getSelection()?.isCollapsed === false) return;

  const link = event.currentTarget.querySelector<HTMLAnchorElement>("a[href]");
  if (!link) return;
  if (event.button === 1 || event.ctrlKey || event.metaKey || event.shiftKey) {
    window.open(link.href, "_blank", "noopener,noreferrer");
  } else {
    link.click();
  }
}

export default function RepoRow({id, children}: {id: string; children: ReactNode}) {
  return <tr id={id} onClick={openRepository} onAuxClick={openRepository}>{children}</tr>;
}
