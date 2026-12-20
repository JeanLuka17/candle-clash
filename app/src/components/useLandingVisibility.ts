import { useEffect, useRef, useState } from "react";

// Stop market polling and preview playback off screen, including background tabs.
export function useLandingVisibility() {
  const ref = useRef<HTMLElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    let inView = !window.IntersectionObserver;
    const sync = () => setVisible(inView && !document.hidden);
    const observer = window.IntersectionObserver && new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      sync();
    });
    observer?.observe(ref.current!);
    document.addEventListener("visibilitychange", sync);
    sync();
    return () => {
      observer?.disconnect();
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);
  return [ref, visible] as const;
}
