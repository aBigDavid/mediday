import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
const types = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".webmanifest": "application/manifest+json", ".png": "image/png", ".json": "application/json", ".svg": "image/svg+xml" };
createServer(async (req, res) => {
  let path = req.url.split("#")[0].split("?")[0];
  if (path === "/") path = "/index.html";
  try {
    const body = await readFile(new URL(`.${path}`, import.meta.url));
    res.writeHead(200, { "content-type": types[path.slice(path.lastIndexOf("."))] || "application/octet-stream" });
    res.end(body);
  } catch { res.writeHead(404); res.end("not found"); }
}).listen(8788, () => console.log("MediDay at http://localhost:8788"));
