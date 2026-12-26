import type { Metadata } from "next";
import { Suspense } from "react";
import { Doto, Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });
const doto = Doto({ variable: "--font-doto", subsets: ["latin"], axes: ["ROND"] });

export const metadata: Metadata = {
  title: "Project Management System",
  description: "Docs, dev updates and issues for every client project, in one place.",
};

function Loading() {
  return (
    <div role="status" className="flex min-h-dvh items-center justify-center font-mono text-sm text-muted">
      <span className="sr-only">Loading</span>
      <span aria-hidden>
        [<span className="ascii-loader" />]
      </span>
    </div>
  );
}

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} ${doto.variable} h-full antialiased`}>
      <body className="min-h-full font-sans">
        <Suspense fallback={<Loading />}>{children}</Suspense>
      </body>
    </html>
  );
}
