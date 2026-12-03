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
         // Only the CPU files for Linux x64 (what Vercel runs on). The folder also has
         // NVIDIA GPU add-ons (libonnxruntime_providers_cuda.so, ~260 MB) that are never
         // used and would push the function past Vercel's size limit.
         "node_modules/onnxruntime-node/bin/napi-v6/linux/x64/onnxruntime_binding.node",
         "node_modules/onnxruntime-node/bin/napi-v6/linux/x64/libonnxruntime.so.1",
         "node_modules/onnxruntime-node/bin/napi-v6/linux/x64/libonnxruntime_providers_shared.so",
         // onnxruntime-node loads onnxruntime-common with require(), which uses its
         // CommonJS build (dist/cjs). Tracing only finds the ESM build, so include both.
         "node_modules/onnxruntime-common/package.json",
         "node_modules/onnxruntime-common/dist/**/*",
      ],
   },
   outputFileTracingExcludes: {
      "/api/chat": [
         "**/node_modules/onnxruntime-node/bin/napi-v6/win32/**/*",
         "**/node_modules/onnxruntime-node/bin/napi-v6/darwin/**/*",
         "**/node_modules/onnxruntime-node/bin/napi-v6/linux/arm64/**/*",
         "**/node_modules/@img/sharp-win32-*/**/*",
         "**/node_modules/@img/sharp-darwin-*/**/*",
         // Image library builds for Alpine Linux and WebAssembly. Vercel uses neither.
         "**/node_modules/@img/sharp-linuxmusl-*/**/*",
         "**/node_modules/@img/sharp-libvips-linuxmusl-*/**/*",
         "**/node_modules/@img/sharp-wasm32/**/*",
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