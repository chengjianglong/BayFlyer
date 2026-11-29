// Tiny CORS proxy for live air traffic, for hosting BayFlyer's dist/ on a static server
// (the Vite dev/preview servers and the iOS app don't need it).
// Usage: node scripts/traffic-proxy.mjs [port]     then open BayFlyer with ?traffic=http://<host>:<port>
// Only /v2/... reads are relayed to api.adsb.lol, and results are cached for 4 s.
import http from "node:http";

const port = Number(process.argv[2] ?? process.env.PORT ?? 8787);
const cache = new Map();

http
  .createServer(async (req, res) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
    if (req.method === "OPTIONS") return res.end();
    if (req.method !== "GET" || !/^\/v2\/[\w/.\-]+$/.test(req.url ?? "")) {
      res.statusCode = 404;
      return res.end("not found");
    }
    const hit = cache.get(req.url);
    if (hit && Date.now() - hit.at < 4000) {
      res.setHeader("Content-Type", "application/json");
      return res.end(hit.body);
    }
    try {
      const r = await fetch(`https://api.adsb.lol${req.url}`, { headers: { "User-Agent": "BayFlyer traffic proxy" } });
      const body = await r.text();
      if (r.ok) cache.set(req.url, { at: Date.now(), body });
      res.statusCode = r.status;
      res.setHeader("Content-Type", "application/json");
      res.end(body);
    } catch (e) {
      res.statusCode = 502;
      res.end(String(e));
    }
  })
  .listen(port, () => console.log(`Traffic proxy on http://localhost:${port}`));
