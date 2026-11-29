import { defineConfig } from "vite";
import { viteStaticCopy } from "vite-plugin-static-copy";

const cesiumBuild = "node_modules/cesium/Build/Cesium";

export default defineConfig({
  base: "./",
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
  },
});
