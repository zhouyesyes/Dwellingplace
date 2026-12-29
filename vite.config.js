import { readFileSync } from "node:fs";
import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";

// 开场随首页返回，不再等一次脚本请求。主样式先并行下载，加载完成再应用，避免阻塞画布首帧。
const intro = {
  name: "qisuo-intro",
  transformIndexHtml: {
    order: "post",
    handler(html) {
      const script = readFileSync(new URL("./src/intro.js", import.meta.url), "utf8");
      return html.replace("<!-- inline-intro -->", () => `<script>${script}</script>`)
        .replace(/<link rel="stylesheet"([^>]*)>/g, (_, attrs) =>
          `<link rel="preload" as="style"${attrs}>\n  <link rel="stylesheet" data-qisuo-style media="print" onload="this.media='all'" onerror="this.media='all'"${attrs}>`);
    },
  },
};

export default defineConfig({
  base: "./",
  plugins: [vue(), intro],
});
