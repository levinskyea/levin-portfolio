"use client";
import { useTheme } from "next-themes";
import { Moon, Sun, Menu, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { isHomePath, useActiveSection, type SectionId } from "@/hooks/use-active-section";
import { useScrollContext } from "@/context/scroll-context";
import { cn } from "@/lib/utils";

const NAV_LINKS: { id: SectionId; label: string }[] = [
  { id: "projects", label: "Projects" },
  { id: "experience", label: "Experience" },
  { id: "skills", label: "Skills" },
  { id: "dashboard", label: "Dashboard" },
  { id: "etl-demo", label: "ETL Demo" },
  { id: "contact", label: "Contact" },
];

const MOBILE_MENU_ID = "mobile-menu";

export function Navbar() {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  // Active item is scroll-observer driven only, so server and client markup match.
  const { activeSection, scrollToSection, scrollToTop } = useActiveSection();
  const { requestScroll } = useScrollContext();
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    setMounted(true);
    const onScroll = () => setScrolled(window.scrollY > 20);
    window.addEventListener("scroll", onScroll);
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  function handleNavClick(id: SectionId, closeMenu?: () => void) {
    closeMenu?.();
    setMenuOpen(false);
    if (isHomePath(pathname)) {
      scrollToSection(id);
    } else {
      requestScroll(id);
      router.push("/");
    }
  }

  function handleLogoClick() {
    setMenuOpen(false);
    if (isHomePath(pathname)) {
      scrollToTop();
    } else {
      router.push("/");
    }
  }

  function isActive(id: SectionId) {
    return activeSection === id;
  }

  const isDark = resolvedTheme === "dark";

  return (
    <header
      className={cn(
        "fixed top-0 z-50 w-full transition-all duration-300",
        scrolled || menuOpen
          ? "border-b border-border/60 bg-background/95 backdrop-blur-md"
          : "bg-transparent",
      )}
    >
      <nav className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
        <button
          onClick={handleLogoClick}
          className="flex items-center gap-2 font-bold text-primary"
        >
          <span>levinskyea.</span>
        </button>

        {/* Desktop nav */}
        <ul className="hidden items-center gap-6 md:flex">
          {NAV_LINKS.map((l) => (
            <li key={l.id}>
              <button
                onClick={() => handleNavClick(l.id)}
                aria-current={isActive(l.id) ? "location" : undefined}
                className={cn(
                  "text-sm transition-colors hover:text-foreground",
                  isActive(l.id)
                    ? "font-bold text-foreground"
                    : "text-muted-foreground",
                )}
              >
                {l.label}
              </button>
            </li>
          ))}
        </ul>

        <div className="flex items-center gap-2">
          {mounted && (
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setTheme(isDark ? "light" : "dark")}
              aria-label="Toggle theme"
            >
              {isDark ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon"
            className="md:hidden"
            onClick={() => setMenuOpen((o) => !o)}
            aria-label="Toggle menu"
            aria-expanded={menuOpen}
            aria-controls={MOBILE_MENU_ID}
          >
            {menuOpen ? (
              <X className="h-4 w-4" />
            ) : (
              <Menu className="h-4 w-4" />
            )}
          </Button>
        </div>
      </nav>

      {/* Mobile menu: always in the DOM so aria-controls resolves; `hidden` when closed. */}
      <div
        id={MOBILE_MENU_ID}
        hidden={!menuOpen}
        className="border-t border-border/60 bg-background/95 px-6 pb-6 md:hidden"
      >
        <ul className="flex flex-col gap-4 pt-4">
          {NAV_LINKS.map((l) => (
            <li key={l.id}>
              <button
                onClick={() => handleNavClick(l.id, () => setMenuOpen(false))}
                aria-current={isActive(l.id) ? "location" : undefined}
                className={cn(
                  "w-full text-left text-sm transition-colors hover:text-foreground",
                  isActive(l.id)
                    ? "font-bold text-foreground"
                    : "text-muted-foreground",
                )}
              >
                {l.label}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </header>
  );
}
