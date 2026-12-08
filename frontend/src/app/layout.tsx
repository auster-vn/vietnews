import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";

const geist = localFont({ src: "./fonts/GeistVF.woff", variable: "--font-geist", display: "swap" });

export const metadata: Metadata = {
  title: "VietNews • Đọc nhanh",
  description: "Lướt tin mới từ báo Việt Nam và đọc tin thế giới bằng tiếng Anh theo nguồn bạn chọn.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="vi"><body className={geist.variable}>{children}</body></html>;
}
