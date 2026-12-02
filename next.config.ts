import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The recorded atlas is bundled JSON. Live Jupiter quotes are fetched in
  // app/api/depth and paced in-process at the keyless limit. Cache Components
  // stay off so that route can do those request-time calls. Rate-limit
  // protection lives in lib/jupiter.ts, not in a framework cache that would
  // hide a 429 until a tag expires.
};

export default nextConfig;
