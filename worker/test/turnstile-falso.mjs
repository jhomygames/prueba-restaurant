/**
 * Turnstile falso para las pruebas locales: acepta una vez los tokens que
 * empiezan por "ok-" y rechaza el resto. El Worker lo usa si .dev.vars define
 * TURNSTILE_VERIFY_URL=http://127.0.0.1:8788/siteverify.
 */
import http from "node:http";

const usados = new Set();
http
  .createServer((req, res) => {
    let cuerpo = "";
    req.on("data", (c) => (cuerpo += c));
    req.on("end", () => {
      const m = cuerpo.match(/name="response"\r\n\r\n([^\r]*)/);
      const t = m ? m[1] : "";
      const ok = t.startsWith("ok-") && !usados.has(t);
      if (ok) usados.add(t);
      res.setHeader("Content-Type", "application/json");
      res.end(
        JSON.stringify(
          ok
            ? { success: true, hostname: "localhost", action: t.split("-")[1] }
            : { success: false, "error-codes": [usados.has(t) ? "timeout-or-duplicate" : "invalid-input-response"] }
        )
      );
    });
  })
  .listen(8788, "127.0.0.1", () => console.log("Turnstile falso en :8788"));
