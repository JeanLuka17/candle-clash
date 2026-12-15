import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  optimizeDeps: {
    include: ["@coral-xyz/anchor", "@solana/web3.js", "bn.js", "buffer"],
  },
  define: {
    "process.env": {},
    global: "globalThis",
  },
});
