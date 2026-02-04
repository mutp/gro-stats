import "./globals.css";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "gro-stats",
  description: "Minimal PlayFab metrics board"
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="bg-zinc-950 text-zinc-100">
        <div className="mx-auto max-w-6xl px-4 py-6">{children}</div>
      </body>
    </html>
  );
}

