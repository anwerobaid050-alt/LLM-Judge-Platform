import express from "express";
import healthRouter from "./routes/health.js";
import judgeRouter from "./routes/judge.js";

const app = express();
const frontendOrigin = process.env.FRONTEND_ORIGIN?.trim();
const configuredProxyHops = process.env.TRUST_PROXY_HOPS;
const proxyHops =
  configuredProxyHops === undefined || configuredProxyHops === ""
    ? 0
    : Number(configuredProxyHops);

if (!Number.isSafeInteger(proxyHops) || proxyHops < 0) {
  throw new Error("TRUST_PROXY_HOPS must be a non-negative integer.");
}

app.set("trust proxy", proxyHops);

if (frontendOrigin) {
  let parsedOrigin;
  try {
    parsedOrigin = new URL(frontendOrigin);
  } catch {
    throw new Error("FRONTEND_ORIGIN must be a valid HTTP(S) origin.");
  }

  if (
    !["http:", "https:"].includes(parsedOrigin.protocol) ||
    parsedOrigin.origin !== frontendOrigin
  ) {
    throw new Error(
      "FRONTEND_ORIGIN must be an HTTP(S) origin without a path."
    );
  }
}

app.use((req, res, next) => {
  res.vary("Origin");
  const allowedOrigin =
    Boolean(frontendOrigin) && req.get("Origin") === frontendOrigin;

  if (allowedOrigin) {
    res.set("Access-Control-Allow-Origin", frontendOrigin);
  }

  if (req.method === "OPTIONS") {
    if (allowedOrigin) {
      res.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
      res.set("Access-Control-Allow-Headers", "Content-Type");
    }
    return res.sendStatus(204);
  }

  return next();
});

app.use(express.json({ limit: process.env.REQUEST_BODY_LIMIT || "1mb" }));
app.use("/api", healthRouter);
app.use("/api/judge", judgeRouter);

app.use((req, res) => {
  res.status(404).json({
    error: "The requested endpoint was not found."
  });
});

app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);

  if (error.type === "entity.too.large" || error.status === 413) {
    return res.status(413).json({
      error: "This request is too large. Reduce its size and try again."
    });
  }

  if (error.type === "entity.parse.failed" || error.status === 400) {
    return res.status(400).json({
      error: "The request body must contain valid JSON."
    });
  }

  console.error("Unexpected backend error:", error);
  return res.status(500).json({
    error: "An unexpected server error occurred. Please try again."
  });
});

export default app;
