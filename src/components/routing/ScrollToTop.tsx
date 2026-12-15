import { useEffect } from "react";
import { useLocation } from "react-router";

/**
 * Reset both the document scroll and the dashboard's internal content scroller
 * whenever the active route changes. Public/auth pages continue to use normal
 * document scrolling; workspace pages scroll inside .lgs-content.
 */
export default function ScrollToTop() {
  const { pathname } = useLocation();

  useEffect(() => {
    const workspaceScroller = document.querySelector<HTMLElement>(".lgs-content");

    if (workspaceScroller) {
      workspaceScroller.scrollTo({ top: 0, left: 0, behavior: "auto" });
    }

    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
  }, [pathname]);

  return null;
}
