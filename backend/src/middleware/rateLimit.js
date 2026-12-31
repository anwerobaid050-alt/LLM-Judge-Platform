function positiveIntegerFromEnv(name, defaultValue) {
  const configuredValue = process.env[name];
  if (configuredValue === undefined || configuredValue === "") {
    return defaultValue;
  }

  const value = Number(configuredValue);
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new Error(`${name} must be a positive integer.`);
  }

  return value;
}

export function createRateLimiter({ windowMs, maxRequests }) {
  const requestsByClient = new Map();

  return (req, res, next) => {
    const now = Date.now();
    const client = req.ip || req.socket.remoteAddress || "unknown";
    let limit = requestsByClient.get(client);

    if (!limit || limit.resetAt <= now) {
      limit = { count: 0, resetAt: now + windowMs };
      requestsByClient.set(client, limit);
    }

    res.set("RateLimit-Limit", String(maxRequests));
    res.set(
      "RateLimit-Remaining",
      String(Math.max(0, maxRequests - limit.count - 1))
    );
    res.set(
      "RateLimit-Reset",
      String(Math.ceil((limit.resetAt - now) / 1000))
    );

    if (limit.count >= maxRequests) {
      res.set(
        "Retry-After",
        String(Math.max(1, Math.ceil((limit.resetAt - now) / 1000)))
      );
      return res.status(429).json({
        error: "Too many AI requests. Please wait a moment before trying again."
      });
    }

    limit.count += 1;
    if (requestsByClient.size > 1000) {
      for (const [key, value] of requestsByClient) {
        if (value.resetAt <= now) requestsByClient.delete(key);
      }
    }

    return next();
  };
}

export const judgeRateLimit = createRateLimiter({
  windowMs: positiveIntegerFromEnv("JUDGE_RATE_LIMIT_WINDOW_MS", 60000),
  maxRequests: positiveIntegerFromEnv("JUDGE_RATE_LIMIT_MAX", 10)
});
