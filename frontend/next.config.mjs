import { imageHosts } from "./image-hosts.mjs";

/** @type {import('next').NextConfig} */
const nextConfig = {
  images: {
    remotePatterns: imageHosts.map(hostname => ({protocol: "https", hostname, pathname: "/**"})),
  },
};

export default nextConfig;
