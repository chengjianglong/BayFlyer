import { defineConfig } from "vite";
import { viteStaticCopy } from "vite-plugin-static-copy";
import { readFileSync } from "node:fs";

const { version } = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")) as { version: string };

// Live air traffic: adsb.lol has no CORS headers, so the dev/preview servers relay it.
const adsbProxy = {
  target: "https://api.adsb.lol",
  changeOrigin: true,
  rewrite: (p: string) => p.replace(/^\/adsb/, ""),
};

const cesiumBuild = "node_modules/cesium/Build/Cesium";

export default defineConfig({
  base: "./",
  define: { __APP_VERSION__: JSON.stringify(version) },
  plugins: [
    viteStaticCopy({
      targets: ["Workers", "ThirdParty", "Assets", "Widgets"].map((dir) => ({
        src: `${cesiumBuild}/${dir}`,
        dest: "cesium",
        rename: { stripBase: 4 }, // node_modules/cesium/Build/Cesium/X -> cesium/X
      })),
    }),
  ],
  build: {
    chunkSizeWarningLimit: 6000,
  },
  server: {
    port: 5173,
    proxy: { "/adsb": adsbProxy },
  },
  preview: {
    proxy: { "/adsb": adsbProxy },
  },
});
