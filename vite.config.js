import { defineConfig } from "vite";
import fs from "node:fs";
import path from "node:path";

function missingMedia404() {
  function attach(server, roots) {
    server.middlewares.use(function (req, res, next) {
      const url = (req.url || "").split("?")[0];
      if (!url.startsWith("/audio/") && !url.startsWith("/tts/")) return next();
      const rel = url.replace(/^\//, "");
      const found = roots.some(function (root) {
        try { return fs.existsSync(path.join(root, rel)); } catch (e) { return false; }
      });
      if (found) return next();
      res.statusCode = 404;
      res.setHeader("Content-Type", "text/plain; charset=utf-8");
      res.end("Not found");
    });
  }
  return {
    name: "missing-media-404",
    configureServer(server) {
      attach(server, [path.join(process.cwd(), "public")]);
    },
    configurePreviewServer(server) {
      attach(server, [path.join(process.cwd(), "dist"), path.join(process.cwd(), "public")]);
    },
  };
}

export default defineConfig({
  base: "./",
  plugins: [missingMedia404()],
  server: { port: 5173, host: "127.0.0.1" },
  preview: { port: 4173, host: "127.0.0.1" },
});
