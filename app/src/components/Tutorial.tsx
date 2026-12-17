import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { t, tr, type Key } from "../lib/i18n";
import { reducedMotion } from "../lib/fx";

export type TourTab = "collection" | "duel" | "rank";

type Step = {
  /** First element found is highlighted; none found → a centered card. */
  targets: string[];
  /** Tab to show for this step (only when no duel is on screen). */
  tab?: TourTab;
  title: Key;
  body: Key;
};

export const TOUR_STEPS: Step[] = [
  { targets: ['[data-tour="funds"]', '[data-tour="pill"]'], title: "tour.1.title", body: "tour.1.body" },
  { targets: ['[data-tour="pack"]', '[data-tour="tab-collection"]'], tab: "collection", title: "tour.2.title", body: "tour.2.body" },
  { targets: ['[data-tour="builder"]', '[data-tour="live"]', '[data-tour="tab-duel"]'], tab: "duel", title: "tour.3.title", body: "tour.3.body" },
  { targets: ['[data-tour="live"]', '[data-tour="tab-duel"]'], tab: "duel", title: "tour.4.title", body: "tour.4.body" },
  { targets: ['[data-tour="cashout"]', '[data-tour="tab-rank"]'], title: "tour.5.title", body: "tour.5.body" },
];

const SEEN_KEY = "candle-clash:tutorial-seen";

export const tourSeen = (): boolean => {
  try {
    return localStorage.getItem(SEEN_KEY) === "1";
  } catch {
    return false; // private mode: show it, and just not remember
  }
};

export const markTourSeen = () => {
  try {
    localStorage.setItem(SEEN_KEY, "1");
  } catch {
    /* private mode */
  }
};

type Rect = { top: number; left: number; width: number; height: number };
const PAD = 6;
const GAP = 12;
const MARGIN = 12;

const findTarget = (sels: string[]): HTMLElement | null => {
  for (const s of sels) {
    const el = document.querySelector<HTMLElement>(s);
    if (el && el.offsetParent !== null) return el;
  }
  return null;
};

type Props = {
  onClose: (finished: boolean) => void;
  /** Ask the app to show a tab; the app ignores it while a duel is on screen. */
  onTab: (tab: TourTab) => void;
};

/**
 * Guided tour: dims the page, outlines one part of the UI and explains it in a
 * card placed above or below it (pinned to the top or bottom edge on phones).
 * Pure overlay: it never signs or sends anything.
 */
export function Tutorial({ onClose, onTab }: Props) {
  const [i, setI] = useState(0);
  const [rect, setRect] = useState<Rect | null>(null);
  const [cardPos, setCardPos] = useState<{ top: number; left: number; width: number } | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  const step = TOUR_STEPS[i];
  const last = i === TOUR_STEPS.length - 1;

  useLayoutEffect(() => {
    const dialog = dialogRef.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  // Show the step's tab, then bring its target into view.
  useEffect(() => {
    if (step.tab) onTab(step.tab);
    const id = setTimeout(() => {
      const el = findTarget(step.targets);
      if (!el) return;
      const r = el.getBoundingClientRect();
      const tall = r.height > window.innerHeight * 0.5;
      el.scrollIntoView({ block: tall ? "start" : "center", behavior: reducedMotion() ? "instant" : "smooth" });
    }, 60);
    nextRef.current?.focus({ preventScroll: true });
    return () => clearTimeout(id);
  }, [i, step, onTab]);

  // Follow the target: it moves with scrolling, resizing and data loading.
  const measure = useCallback(() => {
    const el = findTarget(step.targets);
    if (!el) return setRect(null);
    const r = el.getBoundingClientRect();
    setRect((old) => {
      const n = { top: r.top - PAD, left: r.left - PAD, width: r.width + 2 * PAD, height: r.height + 2 * PAD };
      return old && old.top === n.top && old.left === n.left && old.width === n.width && old.height === n.height
        ? old
        : n;
    });
  }, [step]);

  useEffect(() => {
    measure();
    const id = setInterval(measure, 250);
    window.addEventListener("scroll", measure, true);
    window.addEventListener("resize", measure);
    return () => {
      clearInterval(id);
      window.removeEventListener("scroll", measure, true);
      window.removeEventListener("resize", measure);
    };
  }, [measure]);

  // Place the card next to the target without covering it when there is room.
  useLayoutEffect(() => {
    const card = cardRef.current;
    if (!card) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const width = Math.min(360, vw - 2 * MARGIN);
    const h = card.offsetHeight;
    if (!rect) return setCardPos(null);
    let top: number;
    let left = Math.min(Math.max(rect.left, MARGIN), vw - width - MARGIN);
    const below = rect.top + rect.height + GAP;
    const above = rect.top - GAP - h;
    if (below + h <= vh - MARGIN) top = below;
    else if (above >= MARGIN) top = above;
    else {
      // Tall target (a whole panel on a phone): it is scrolled to the top, so
      // the card goes to the bottom edge (or the top one if the target starts low).
      top = rect.top < vh / 2 ? vh - h - MARGIN : MARGIN;
      if (vw <= 560) left = MARGIN;
    }
    setCardPos((old) =>
      old && old.top === top && old.left === left && old.width === width ? old : { top, left, width },
    );
  }, [rect, i]);

  const finish = useCallback((done: boolean) => onClose(done), [onClose]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") setI((n) => Math.min(n + 1, TOUR_STEPS.length - 1));
      else if (e.key === "ArrowLeft") setI((n) => Math.max(n - 1, 0));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <dialog ref={dialogRef} className="tour" aria-labelledby="tour-title" onCancel={() => finish(false)}>
      {rect ? <div className="tour__spot" style={rect} aria-hidden /> : <div className="tour__dim" aria-hidden />}
      <div
        ref={cardRef}
        className={`tour__card ${cardPos ? "" : "is-center"}`}
        style={cardPos ?? undefined}
      >
        <div className="tour__meta">
          <span className="tour__count">{t("tour.count", { i: i + 1, n: TOUR_STEPS.length })}</span>
          <div className="tour__dots" aria-hidden>
            {TOUR_STEPS.map((_, k) => (
              <span key={k} className={k === i ? "is-on" : ""} />
            ))}
          </div>
        </div>
        <h3 id="tour-title">{t(step.title)}</h3>
        <p>{tr(step.body)}</p>
        <div className="tour__actions">
          <button className="btn btn--link" onClick={() => finish(false)}>
            {t("tour.skip")}
          </button>
          <div className="tour__nav">
            {i > 0 && (
              <button className="btn btn--ghost" onClick={() => setI(i - 1)}>
                {t("tour.back")}
              </button>
            )}
            <button
              ref={nextRef}
              className="btn btn--primary"
              onClick={() => (last ? finish(true) : setI(i + 1))}
            >
              {last ? t("tour.done") : t("tour.next")}
            </button>
          </div>
        </div>
      </div>
    </dialog>
  );
}
