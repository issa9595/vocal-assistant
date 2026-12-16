// Harnais du banc de la dictée : sert BarreParler et Ecoute sans base ni connexion.
import path from "node:path";
const DEPOT = path.resolve(import.meta.dirname, "../../../..");
const config = {
  root: import.meta.dirname,
  resolve: {
    alias: [
      { find: "next/navigation", replacement: path.join(import.meta.dirname, "navigation.ts") },
      { find: /^@\//, replacement: DEPOT + "/src/" },
      { find: /^(react|react-dom)(\/.*)?$/, replacement: DEPOT + "/node_modules/$1$2" },
    ],
  },
  esbuild: { jsx: "automatic" },
  server: { port: 5199, strictPort: true, fs: { allow: [DEPOT] } },
  appType: "spa",
};
export default config;
