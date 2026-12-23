import express, { type Express } from "express";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import pinoHttp from "pino-http";
import router from "./routes";
import { logger } from "./lib/logger";
import { webDirectory } from "./paths";
import { clerkMiddleware } from "@clerk/express";
import { publishableKeyFromHost } from "@clerk/shared/keys";
import { CLERK_PROXY_PATH, clerkProxyMiddleware, getClerkProxyHost } from "./middlewares/clerkProxyMiddleware";

const app: Express = express();

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);
app.disable("x-powered-by");
// Optional sign-in. Without both keys the app has no accounts, and public data
// never depends on them. Same-origin client; no public mutation endpoint.
if (process.env.CLERK_SECRET_KEY && process.env.CLERK_PUBLISHABLE_KEY) {
  app.use(CLERK_PROXY_PATH, clerkProxyMiddleware());
  // API only: page loads must not wait for, or be redirected to, Clerk.
  app.use(
    "/api",
    clerkMiddleware((req) => ({
      publishableKey: publishableKeyFromHost(
        getClerkProxyHost(req) ?? "",
        process.env.CLERK_PUBLISHABLE_KEY,
      ),
    })),
  );
}
app.use("/api", router);
app.use("/api", (_req, res) => {
  res.status(404).json({ error: "Unknown API route" });
});

// Production serves UI + API from one origin. Vite proxies /api in development.
if (process.env.NODE_ENV === "production" && existsSync(webDirectory)) {
  app.use(express.static(fileURLToPath(webDirectory), { index: false }));
  const clientRoutes = [
    "/", "/directory", "/bodies", "/domains", "/governments", "/analysis", "/sources",
    "/account", "/sign-in", "/sign-in/*path", "/sign-up", "/sign-up/*path",
  ];
  app.get(clientRoutes, (_req, res) => {
    res.setHeader("Cache-Control", "no-cache");
    res.sendFile(fileURLToPath(new URL("index.html", webDirectory)));
  });
}

export default app;
