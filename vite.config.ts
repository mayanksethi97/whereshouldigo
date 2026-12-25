import { defineConfig } from "vite";
export default defineConfig({
  server: { host: "127.0.0.1" },
  plugins: [
    {
      name: "local-sample",
      apply: "serve",
      configureServer(server) {
        server.middlewares.use("/sample-data", async (req, res) => {
          if (
            req.headers.host?.split(":")[0] !== "127.0.0.1" ||
            req.headers["x-trip"] !== "1" ||
            req.method !== "POST"
          ) {
            res.end();
            return;
          }
          try {
            let raw = "";
            for await (const part of req) raw += part;
            const b = JSON.parse(raw);
            const { cities, resolve, plan } =
              await server.ssrLoadModule("/server/data.mjs");
            const result =
              b.action === "cities"
                ? await cities(b.q)
                : await plan(await resolve(b.city), b.start, b.count, b.mode);
            res.setHeader("Content-Type", "application/json");
            res.end(JSON.stringify(result));
          } catch {
            res.statusCode = 503;
            res.end('{"error":"Travel source unavailable"}');
          }
        });
      },
    },
  ],
});
