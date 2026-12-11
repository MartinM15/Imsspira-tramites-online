import type { NextConfig } from "next";

const config: NextConfig = {
  // @imsspira/core y @imsspira/db se publican como TypeScript fuente dentro del monorepo.
  transpilePackages: ["@imsspira/core", "@imsspira/db"],
  poweredByHeader: false,
  // OCR local: estos paquetes cargan archivos (wasm, modelo de idioma, worker) que el trazado automático no ve.
  serverExternalPackages: ["tesseract.js", "sharp", "@react-pdf/renderer", "onnxruntime-web"],
  outputFileTracingIncludes: {
    "/s/**": [
      "../../node_modules/tesseract.js/**/*",
      "../../node_modules/tesseract.js-core/**/*",
      "../../node_modules/@tesseract.js-data/spa/4.0.0_best_int/**/*",
      "../../node_modules/@tesseract.js-data/spa/package.json",
      "./lib/pdf/logo.png", // logo de los PDF
      "../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.mjs", // comparación facial (WASM)
      "../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm",
    ],
  },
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
