import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

// Connects next-intl to i18n/request.ts (language for each page).
const withNextIntl = createNextIntlPlugin();

const nextConfig: NextConfig = {
   /* config options here */
   cacheComponents: true,
   partialPrefetching: true,
   serverExternalPackages: ["@huggingface/transformers", "onnxruntime-node"],
   outputFileTracingIncludes: {
      "/api/chat": [
         "node_modules/onnxruntime-node/package.json",
         "node_modules/onnxruntime-node/dist/**/*",
         "node_modules/onnxruntime-node/bin/napi-v6/linux/x64/**/*",
      ],
   },
   outputFileTracingExcludes: {
      "/api/chat": [
         "**/node_modules/onnxruntime-node/bin/napi-v6/win32/**/*",
         "**/node_modules/onnxruntime-node/bin/napi-v6/darwin/**/*",
         "**/node_modules/onnxruntime-node/bin/napi-v6/linux/arm64/**/*",
         "**/node_modules/@img/sharp-win32-*/**/*",
         "**/node_modules/@img/sharp-darwin-*/**/*",
      ],
   },
   experimental: {
      agentUpgrade: "security",
   },
   turbopack: {
      rules: {
         "*.css": {
            loaders: ["@tailwindcss/turbopack"],
            as: "*.css",
         },
      },
   },
};

export default withNextIntl(nextConfig);