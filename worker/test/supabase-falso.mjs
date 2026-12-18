/**
 * Pone la ruta /rest/v1 de Supabase delante de un PostgREST local, para que
 * src/services/supabaseClient.js funcione igual que contra Supabase.
 *   PGRST_PORT (54321) → puerto de PostgREST; PORT (54322) → este proxy.
 */
import http from "node:http";

const DESTINO = Number(process.env.PGRST_PORT || 54321);
http
  .createServer((req, res) => {
    const ruta = req.url.replace(/^\/rest\/v1/, "") || "/";
    const p = http.request({ host: "127.0.0.1", port: DESTINO, path: ruta, method: req.method, headers: req.headers }, (r) => {
      res.writeHead(r.statusCode, r.headers);
      r.pipe(res);
    });
    p.on("error", (e) => {
      res.writeHead(502);
      res.end(String(e));
    });
    req.pipe(p);
  })
  .listen(Number(process.env.PORT || 54322), "127.0.0.1", () => console.log("Supabase falso en :54322"));
