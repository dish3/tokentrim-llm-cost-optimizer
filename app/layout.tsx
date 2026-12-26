import type { ReactNode } from "react";
import "./globals.css";

export const metadata = { title: "TokenTrim: cut your LLM API bill", description: "See what your LLM workload costs and where you can pay less." };

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:wght@700;800&display=swap" />
      </head>
      <body>{children}</body>
    </html>
  );
}
