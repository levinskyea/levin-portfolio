"use client";
import { useScrollContext } from "@/context/scroll-context";

export {
  SECTIONS,
  isHomePath,
  isSectionId,
  type SectionId,
} from "@/lib/sections";

/**
 * Active-section state and scroll helpers, shared through ScrollContext so the
 * navbar (consumer) and home page (observer owner) see the same value.
 */
export function useActiveSection() {
  const { activeSection, scrollToSection, scrollToTop, observeSections } =
    useScrollContext();
  return { activeSection, scrollToSection, scrollToTop, observeSections };
}
