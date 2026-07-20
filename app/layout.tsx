import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { headers } from "next/headers";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export async function generateMetadata(): Promise<Metadata> {
  const requestHeaders = await headers();
  const host = requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host");
  const protocol = requestHeaders.get("x-forwarded-proto") ?? "https";
  const pageUrl = host ? `${protocol}://${host}` : "https://rngbench.adamholter.chatgpt.site";
  const imageUrl = `${pageUrl}/og.png?v=20260720`;
  return {
    title: "RNGBench — How random are flagship models?",
    description:
      "Explore 700 random-number picks from seven flagship AI models, including distributions, favorite numbers, costs, and the cost-performance Pareto frontier.",
    icons: {
      icon: [{ url: "/favicon.png", type: "image/png", sizes: "128x128" }],
      shortcut: "/favicon.png",
    },
    openGraph: {
      title: "RNGBench",
      description: "Seven flagship models. Seven hundred attempts to pick a random number.",
      type: "website",
      url: pageUrl,
      siteName: "RNGBench",
      images: [
        {
          url: imageUrl,
          width: 1200,
          height: 630,
          alt: "RNGBench homepage showing model mean responses against the target of 50",
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: "RNGBench",
      description: "Seven flagship models. Seven hundred attempts to pick a random number.",
      images: [imageUrl],
    },
  };
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className={`${geistSans.variable} ${geistMono.variable}`}>
        {children}
      </body>
    </html>
  );
}
