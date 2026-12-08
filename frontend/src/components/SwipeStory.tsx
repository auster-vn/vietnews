import { useLayoutEffect, useRef, type ReactNode, type TouchEvent } from "react";

interface Props {
  id: string; lang: string; previousUrl: string | null; nextUrl: string | null; children: ReactNode;
  onNavigate: (url: string) => void;
}
interface Drag {
  finger: number; x: number; y: number; time: number; width: number; horizontal: boolean; animate: boolean; pose: string;
}

const allowsMotion = () => !window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export default function SwipeStory({ id, lang, previousUrl, nextUrl, children, onNavigate }: Props) {
  const canNavigate = Boolean(previousUrl || nextUrl);
  const card = useRef<HTMLElement>(null);
  const drag = useRef<Drag | null>(null);
  const frame = useRef<number | null>(null);
  const leaving = useRef<Animation | null>(null);
  const arrival = useRef<{ id: string | null; offset: number } | null>(null);

  useLayoutEffect(() => {
    drag.current = null;
    const entry = arrival.current;
    arrival.current = null;
    if (entry?.id === id && allowsMotion()) {
      card.current?.animate([
        { transform: `translateX(${entry.offset}px)`, opacity: 0.8 },
        { transform: "none", opacity: 1 },
      ], { duration: 170, easing: "ease-out" });
    }
    return () => {
      if (frame.current !== null) cancelAnimationFrame(frame.current);
      frame.current = null;
      leaving.current?.cancel();
      leaving.current = null;
    };
  }, [id]);

  function reset() {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = null;
    drag.current = null;
    if (card.current) {
      delete card.current.dataset.dragging;
      card.current.style.removeProperty("transform");
    }
  }

  function start(event: TouchEvent<HTMLElement>) {
    reset();
    const finger = event.touches[0];
    if (leaving.current || !canNavigate || event.touches.length !== 1 || (window.visualViewport?.scale ?? 1) > 1 ||
        finger.clientX < 24 || finger.clientX > window.innerWidth - 24 ||
        (event.target instanceof Element && event.target.closest("a, button, input, select, textarea, [contenteditable]")) ||
        window.getSelection()?.isCollapsed === false) return;
    drag.current = { finger: finger.identifier, x: finger.clientX, y: finger.clientY,
      width: event.currentTarget.clientWidth, time: event.timeStamp, horizontal: false, animate: allowsMotion(), pose: "none" };
  }

  function move(event: TouchEvent<HTMLElement>) {
    const d = drag.current;
    if (!d) return;
    const finger = event.touches[0];
    if (event.touches.length !== 1 || finger.identifier !== d.finger || window.getSelection()?.isCollapsed === false) {
      reset();
      return;
    }
    const dx = finger.clientX - d.x, dy = finger.clientY - d.y;
    if (!d.horizontal) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 10) return;
      if (Math.abs(dx) < Math.abs(dy) * 1.4) { reset(); return; }
      d.horizontal = true;
    }
    if (!d.animate) return;
    const available = dx < 0 ? nextUrl : previousUrl;
    const shift = Math.sign(dx) * Math.min(Math.abs(dx) * (available ? 0.55 : 0.12), d.width * 0.28);
    d.pose = `translate3d(${shift}px,0,0) rotate(${shift / d.width * 5}deg)`;
    if (frame.current === null) {
      frame.current = requestAnimationFrame(() => {
        frame.current = null;
        if (card.current && drag.current === d) {
          card.current.dataset.dragging = "true";
          card.current.style.transform = d.pose;
        }
      });
    }
  }

  function end(event: TouchEvent<HTMLElement>) {
    const d = drag.current;
    const finger = event.changedTouches[0];
    reset();
    if (!d || !finger || finger.identifier !== d.finger || event.touches.length ||
        window.getSelection()?.isCollapsed === false) return;
    const dx = finger.clientX - d.x, dy = finger.clientY - d.y;
    const distance = Math.abs(dx);
    const flick = distance >= 42 && distance / Math.max(1, event.timeStamp - d.time) >= 0.55;
    if (distance < Math.abs(dy) * 1.4 || (!flick && distance < Math.min(100, Math.max(54, d.width * 0.2)))) return;
    const url = dx < 0 ? nextUrl : previousUrl;
    if (url) {
      const navigate = () => {
        arrival.current = { id: new URL(url, window.location.origin).searchParams.get("story"), offset: dx < 0 ? 48 : -48 };
        onNavigate(url);
      };
      if (!d.animate) { navigate(); return; }
      const exit = Math.sign(dx) * Math.min(d.width * 0.6, 300);
      const animation = event.currentTarget.animate([
        { transform: d.pose, opacity: 1 },
        { transform: `translate3d(${exit}px,0,0) rotate(${Math.sign(dx) * 4}deg)`, opacity: 0.1 },
      ], { duration: 115, easing: "ease-in", fill: "forwards" });
      leaving.current = animation;
      animation.onfinish = navigate;
    }
  }

  return <article key={id} ref={card} lang={lang} className="story" data-swipe={canNavigate || undefined}
    onTouchStart={start} onTouchMove={move} onTouchEnd={end} onTouchCancel={reset}>
    {children}
  </article>;
}
