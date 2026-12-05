"use client";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { SECTIONS, type SectionId } from "@/lib/sections";

interface ScrollContextValue {
  /** Section requested from another page; the home page scrolls to it on mount. */
  pendingSection: SectionId | null;
  requestScroll: (id: SectionId) => void;
  clearPending: () => void;
  /** Section currently in view on the home page (scroll-observer driven). */
  activeSection: SectionId | null;
  /**
   * Smooth-scroll to a section, mark it active, and update the URL. Observers for other
   * sections are ignored until the scroll settles. `history: "replace"` is for deep links,
   * where the URL already names the section and no new history entry is wanted.
   */
  scrollToSection: (id: SectionId, options?: { history?: "push" | "replace"; closeMenu?: () => void }) => void;
  scrollToTop: (closeMenu?: () => void) => void;
  /** Attach section IntersectionObservers. Call from the home page on mount; returns a cleanup. */
  observeSections: () => () => void;
}

const noop = () => {};

const ScrollContext = createContext<ScrollContextValue>({
  pendingSection: null,
  requestScroll: noop,
  clearPending: noop,
  activeSection: null,
  scrollToSection: noop,
  scrollToTop: noop,
  observeSections: () => noop,
});

export function ScrollProvider({ children }: { children: React.ReactNode }) {
  const [pendingSection, setPendingSection] = useState<SectionId | null>(null);
  const [activeSection, setActiveSection] = useState<SectionId | null>(null);
  const isProgrammatic = useRef(false);
  const scrollTarget = useRef<SectionId | null>(null);
  const fallbackTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const requestScroll = useCallback((id: SectionId) => setPendingSection(id), []);
  const clearPending = useCallback(() => setPendingSection(null), []);

  const releaseLock = useCallback(() => {
    if (fallbackTimer.current) clearTimeout(fallbackTimer.current);

    const supportsScrollEnd = "onscrollend" in window;

    if (supportsScrollEnd) {
      const handler = () => {
        isProgrammatic.current = false;
        scrollTarget.current = null;
        window.removeEventListener("scrollend", handler);
      };
      window.addEventListener("scrollend", handler, { once: true });
      fallbackTimer.current = setTimeout(() => {
        isProgrammatic.current = false;
        scrollTarget.current = null;
        window.removeEventListener("scrollend", handler);
      }, 2500);
    } else {
      fallbackTimer.current = setTimeout(() => {
        isProgrammatic.current = false;
        scrollTarget.current = null;
      }, 2500);
    }
  }, []);

  const scrollToSection = useCallback<ScrollContextValue["scrollToSection"]>((id, options) => {
    const el = document.getElementById(id);
    if (!el) return;

    // Cancel any in-flight scroll lock first
    if (fallbackTimer.current) clearTimeout(fallbackTimer.current);
    isProgrammatic.current = true;
    scrollTarget.current = id;

    el.scrollIntoView({ behavior: "smooth" });
    setActiveSection(id);
    if (options?.history === "replace") {
      window.history.replaceState({ section: id }, "", `/${id}`);
    } else {
      window.history.pushState({ section: id }, "", `/${id}`);
    }
    options?.closeMenu?.();
    releaseLock();
  }, [releaseLock]);

  const scrollToTop = useCallback((closeMenu?: () => void) => {
    if (fallbackTimer.current) clearTimeout(fallbackTimer.current);
    isProgrammatic.current = true;
    scrollTarget.current = null;

    window.scrollTo({ top: 0, behavior: "smooth" });
    setActiveSection(null);
    window.history.pushState({ section: null }, "", "/");
    closeMenu?.();
    releaseLock();
  }, [releaseLock]);

  // IntersectionObserver — sync URL on manual scroll only
  const observeSections = useCallback(() => {
    const observers: IntersectionObserver[] = [];

    SECTIONS.forEach((id) => {
      const el = document.getElementById(id);
      if (!el) return;

      const obs = new IntersectionObserver(
        ([entry]) => {
          // During programmatic scroll, only allow the intended target through
          if (isProgrammatic.current && scrollTarget.current !== id) return;
          if (entry.isIntersecting) {
            setActiveSection(id);
            window.history.replaceState({ section: id }, "", `/${id}`);
          }
        },
        { threshold: 0.35 }
      );
      obs.observe(el);
      observers.push(obs);
    });

    const heroEl = document.getElementById("hero");
    if (heroEl) {
      const heroObs = new IntersectionObserver(
        ([entry]) => {
          if (isProgrammatic.current) return;
          if (entry.isIntersecting) {
            setActiveSection(null);
            window.history.replaceState({ section: null }, "", "/");
          }
        },
        { threshold: 0.5 }
      );
      heroObs.observe(heroEl);
      observers.push(heroObs);
    }

    return () => {
      observers.forEach((o) => o.disconnect());
      // Leaving the home page: no section is active elsewhere.
      setActiveSection(null);
    };
  }, []);

  // Handle browser back / forward
  useEffect(() => {
    function onPopState(e: PopStateEvent) {
      const id = e.state?.section as SectionId | null;
      if (fallbackTimer.current) clearTimeout(fallbackTimer.current);
      isProgrammatic.current = true;
      scrollTarget.current = id;

      if (id) {
        document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });
        setActiveSection(id);
      } else {
        window.scrollTo({ top: 0, behavior: "smooth" });
        setActiveSection(null);
      }
      releaseLock();
    }

    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [releaseLock]);

  return (
    <ScrollContext.Provider
      value={{
        pendingSection,
        requestScroll,
        clearPending,
        activeSection,
        scrollToSection,
        scrollToTop,
        observeSections,
      }}
    >
      {children}
    </ScrollContext.Provider>
  );
}

export function useScrollContext() {
  return useContext(ScrollContext);
}
