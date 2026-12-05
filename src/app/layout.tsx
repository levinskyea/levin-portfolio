import type { Metadata } from "next";
import { Montserrat } from "next/font/google";
import "./globals.css";
import { ThemeProvider } from "@/components/theme-provider";
import { Navbar } from "@/components/navbar";
import { Footer } from "@/components/footer";
import { ScrollProvider } from "@/context/scroll-context";

import { SITE_URL } from "@/lib/site";

const montserrat = Montserrat({ subsets: ["latin"] });

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "Levin Skye Aligway",
    template: "%s | Levin Skye Aligway",
  },
  description:
    "Portfolio of Levin Skye Aligway — IT Support Engineer, Software Engineer, and Software QA Specialist. Specializing in SQL, PostgreSQL, Oracle, OpenSearch, Grafana, automation, troubleshooting, and data-driven solutions.",
  keywords: [ 
    "Levin Skye Aligway",
    "IT Support Engineer",
    "Software Engineer",
    "Software QA Specialist",
    "SQL",
    "PostgreSQL",
    "Oracle",
    "OpenSearch",
    "Grafana",
    "automation",
    "software testing",
    "application support",
    "system monitoring",
    "database management",
    "technical support",

  ],
  authors: [{ name: "Levin Skye Aligway" }],
  creator: "Levin Skye Aligway",
  openGraph: {
    type: "website",
    locale: "en_US",
    url: "https://www.levinskye.com",
    title: "Levin Skye Aligway",
    description:
      "IT Support Engineer, Software Engineer, and Software QA Specialist with expertise in SQL, databases, monitoring, automation, and problem-solving.",
    siteName: "Levin Skye Aligway Portfolio",
  },
  twitter: {
    card: "summary_large_image",
    title: "Levin Skye Aligway",
    description:
      "IT Support Engineer, Software Engineer, and Software QA Specialist specializing in SQL, PostgreSQL, Oracle, OpenSearch, Grafana, and automation.",
  },
  // Home page and every section alias (/skills, /etl-demo, ...) share one canonical URL.
  // Project pages override this in generateMetadata. Icons come from app/icon.png and app/apple-icon.png.
  alternates: { canonical: "/" },
  robots: { index: true, follow: true },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={montserrat.className}>
        <ThemeProvider attribute="class" defaultTheme="dark" enableSystem>
          <ScrollProvider>
            <Navbar />
            <main>{children}</main>
            <Footer />
          </ScrollProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
