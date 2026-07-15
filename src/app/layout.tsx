import type { Metadata } from "next";
import { Montserrat } from "next/font/google";
import "./globals.css";
import { ThemeProvider } from "@/components/theme-provider";
import { Navbar } from "@/components/navbar";
import { Footer } from "@/components/footer";
import { ScrollProvider } from "@/context/scroll-context";

const montserrat = Montserrat({ subsets: ["latin"] });

export const metadata: Metadata = {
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
  icons: {
    icon: [
      { url: "/favicon.png", sizes: "32x32", type: "image/png" },
      { url: "/favicon.png", sizes: "192x192", type: "image/png" },
      { url: "/favicon.png", sizes: "512x512", type: "image/png" }
    ],
    shortcut: "/favicon.png",
    apple: [{ url: "/favicon.png", sizes: "180x180", type: "image/png" }]
  },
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
