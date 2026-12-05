"use client";
import { useEffect } from "react";
import { Hero } from "@/components/hero";
import { Projects } from "@/components/projects";
import { EtlDemo } from "@/components/etl-demo";
import { Dashboard } from "@/components/dashboard";
import { Skills } from "@/components/skills";
import { Experience } from "@/components/experience";
import { Contact } from "@/components/contact";
import { isSectionId, useActiveSection } from "@/hooks/use-active-section";
import { useScrollContext } from "@/context/scroll-context";

export default function Home() {
  const { pendingSection, clearPending } = useScrollContext();
  const { observeSections, scrollToSection } = useActiveSection();

  // Attach section observers on every home-page mount, including after client navigation.
  useEffect(() => observeSections(), [observeSections]);

  // Section requested from another page (navbar click on a project/404 page).
  // Uses the scroll lock so neighbouring sections (e.g. Contact below ETL Demo) can't steal active state.
  useEffect(() => {
    if (!pendingSection) return;
    if (document.getElementById(pendingSection)) {
      scrollToSection(pendingSection, { history: "replace" });
      clearPending();
    }
  }, [pendingSection, clearPending, scrollToSection]);

  // Direct load of a section alias (/skills, /etl-demo, ...).
  useEffect(() => {
    const path = window.location.pathname.slice(1);
    if (isSectionId(path)) {
      const t = setTimeout(() => scrollToSection(path, { history: "replace" }), 100);
      return () => clearTimeout(t);
    }
  }, [scrollToSection]);

  return (
    <>
      <Hero />
      <Projects />
      <Experience />
      <Skills />
      <Dashboard />
      <EtlDemo />
      <Contact />
    </>
  );
}
