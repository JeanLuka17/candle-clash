import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  optimizeDeps: {
    include: ["@coral-xyz/anchor", "@solana/web3.js", "@noble/curves/ed25519", "bn.js", "buffer"],
  },
  define: {
    "process.env": {},
    global: "globalThis",
  },
  build: {
    // No source maps in production: the bundle is all there is to inspect.
    sourcemap: false,
    // Solana + Anchor libraries in their own chunk: they change less often than
    // the app, so returning visitors keep them cached.
    chunkSizeWarningLimit: 700,
    rollupOptions: {
      output: {
        manualChunks: {
          solana: ["@solana/web3.js", "@coral-xyz/anchor", "bn.js", "buffer"],
          react: ["react", "react-dom"],
        },
      },
    },
  },
});
