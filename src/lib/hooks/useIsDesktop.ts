"use client";

import { useEffect, useState } from "react";

export const DESKTOP_MEDIA_QUERY = "(min-width: 768px)";

/** True at the md breakpoint and up. Defaults to true until mounted so SSR markup is stable. */
export function useIsDesktop(): boolean {
  const [isDesktop, setIsDesktop] = useState(true);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const media = window.matchMedia(DESKTOP_MEDIA_QUERY);
    const update = () => setIsDesktop(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  return isDesktop;
}
