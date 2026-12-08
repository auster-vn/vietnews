// The publisher CDNs used for reader photographs. Other publishers' URLs load directly.
export const imageHosts = [
  "media.vietnamplus.vn", "img.vietnamplus.vn", "cdn.tuoitre.vn", "cdn2.tuoitre.vn",
  "*.vnecdn.net", "ichef.bbci.co.uk", "static.dw.com", "res.cloudinary.com",
];

export function canOptimizeImage(url) {
  if (!url.startsWith("https://")) return false;
  try {
    const { hostname } = new URL(url);
    return imageHosts.some(host => host.startsWith("*.") ? hostname.endsWith(host.slice(1)) : hostname === host);
  } catch {
    return false;
  }
}
