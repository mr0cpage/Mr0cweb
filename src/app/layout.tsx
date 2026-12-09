import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = { title: "MR0C License Manager", description: "Admin license key management" };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="vi"><body>{children}</body></html>;
}
