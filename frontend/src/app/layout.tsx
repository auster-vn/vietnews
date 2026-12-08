import type { Metadata } from "next";
import "@fontsource-variable/inter/wght.css";
import "@fontsource-variable/lora/wght.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "VietNews • Đọc nhanh",
  description: "Đọc từng bản tin tiếng Việt và tiếng Anh, với ảnh, nội dung và đường dẫn đến tòa soạn.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="vi"><body>{children}</body></html>;
}
