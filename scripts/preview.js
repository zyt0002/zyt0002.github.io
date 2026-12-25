const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const port = Number(process.env.PORT || 4173);
const types = {
  ".html": "text/html", ".css": "text/css", ".js": "text/javascript",
  ".xml": "application/xml", ".txt": "text/plain", ".png": "image/png",
  ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif",
  ".svg": "image/svg+xml", ".webp": "image/webp", ".avif": "image/avif",
  ".woff": "font/woff", ".woff2": "font/woff2", ".ttf": "font/ttf"
};

http.createServer((req, res) => {
  try {
    const url = new URL(req.url, "http://127.0.0.1");
    const pathname = decodeURIComponent(url.pathname);
    const file = path.resolve(root, "." + pathname + (pathname.endsWith("/") ? "index.html" : ""));
    const type = types[path.extname(file).toLowerCase()];
    if (!file.startsWith(root + path.sep) || !/^\/(?:index\.html|robots\.txt|sitemap\.xml|(?:archive|stats|assets|css|js|data|content|posts)\/.*)?$/.test(pathname)) {
      throw new Error();
    }
    if (fs.statSync(file).isDirectory()) {
      res.writeHead(301, { Location: url.pathname + "/" + url.search }).end();
      return;
    }
    if (!type || !fs.realpathSync(file).startsWith(root + path.sep)) throw new Error();
    res.writeHead(200, { "Content-Type": type, "Cache-Control": "no-store" });
    fs.createReadStream(file).on("error", () => res.destroy()).pipe(res);
  } catch {
    res.writeHead(404).end("Not found");
  }
}).listen(port, "127.0.0.1", () => console.log("http://127.0.0.1:" + port + "/#blog"));
