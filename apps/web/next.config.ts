import type { NextConfig } from "next";

const config: NextConfig = {
  // @imsspira/core y @imsspira/db se publican como TypeScript fuente dentro del monorepo.
  transpilePackages: ["@imsspira/core", "@imsspira/db"],
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "no-referrer" },
          // Cámara y micrófono solo en la propia app (selfie y video del firmante).
          { key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=()" },
        ],
      },
    ];
  },
};

export default config;
