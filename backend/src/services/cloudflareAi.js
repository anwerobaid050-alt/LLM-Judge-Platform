const MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
const TEST_PROMPT = "Reply with a short greeting confirming you are ready.";
const DEFAULT_TIMEOUT_MS = 120000;
const MAX_OUTPUT_TOKENS = 4096;
const CRITERIA = ["accuracy", "relevance", "completeness", "clarity"];

function createEvaluationResponseFormat(answerCount) {
  const scoreProperties = Object.fromEntries(
    CRITERIA.map((criterion) => [
      criterion,
      { type: "number", minimum: 0, maximum: 10 }
    ])
  );
  const explanationProperties = Object.fromEntries(
    CRITERIA.map((criterion) => [
      criterion,
      { type: "string", minLength: 1 }
    ])
  );

  return {
    type: "json_schema",
    json_schema: {
      type: "object",
      properties: {
        evaluations: {
          type: "array",
          minItems: answerCount,
          maxItems: answerCount,
          items: {
            type: "object",
            properties: {
              answerNumber: {
                type: "integer",
                minimum: 1,
                maximum: answerCount
              },
              verdict: {
                type: "string",
                enum: ["correct", "partially_correct", "incorrect"]
              },
              scores: {
                type: "object",
                properties: scoreProperties,
                required: CRITERIA,
                additionalProperties: false
              },
              explanations: {
                type: "object",
                properties: explanationProperties,
                required: CRITERIA,
                additionalProperties: false
              }
            },
            required: ["answerNumber", "verdict", "scores", "explanations"],
            additionalProperties: false
          }
        }
      },
      required: ["evaluations"],
      additionalProperties: false
    }
  };
}

function getRequestTimeoutMs() {
  const configuredTimeout = process.env.CLOUDFLARE_TIMEOUT_MS;
  if (configuredTimeout === undefined || configuredTimeout === "") {
    return DEFAULT_TIMEOUT_MS;
  }

  const timeoutMs = Number(configuredTimeout);
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs <= 0) {
    const error = new Error("CLOUDFLARE_TIMEOUT_MS must be a positive integer.");
    error.statusCode = 500;
    throw error;
  }

  return timeoutMs;
}

async function generateResponse(prompt, callContext = {}) {
  const {
    CLOUDFLARE_ACCOUNT_ID: accountId,
    CLOUDFLARE_API_TOKEN: apiToken
  } = process.env;
  if (!accountId || !apiToken) {
    const error = new Error(
      "Set CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN to use Cloudflare AI."
    );
    error.statusCode = 503;
    throw error;
  }

  const controller = new AbortController();
  let timedOut = false;
  const timeout = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, getRequestTimeoutMs());
  const startedAt = Date.now();
  let responseChars = 0;
  let outcome = "error";
  const evaluationId = callContext.evaluationId || "test";
  const attempt = callContext.attempt || 1;

  console.info(
    `Cloudflare AI call started: evaluationId=${evaluationId} attempt=${attempt} ` +
    `promptChars=${prompt.length} answerCount=${callContext.answerCount || "n/a"}`
  );

  try {
    const response = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${MODEL}`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiToken}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          messages: [{ role: "user", content: prompt }],
          temperature: 0,
          max_tokens: MAX_OUTPUT_TOKENS,
          ...(callContext.answerCount
            ? { response_format: createEvaluationResponseFormat(callContext.answerCount) }
            : {})
        }),
        signal: controller.signal
      }
    );
    const data = await response.json();

    if (!response.ok || data?.success !== true) {
      const providerMessage = Array.isArray(data?.errors)
        ? data.errors
          .map((error) => error?.message)
          .filter((message) => typeof message === "string")
          .join("; ")
        : "";
      const safeMessage = (providerMessage || "No provider error message returned.")
        .replaceAll(apiToken, "[redacted]")
        .replaceAll(accountId, "[redacted]")
        .replace(/[\r\n]/g, " ")
        .slice(0, 500);

      console.error(`Cloudflare AI request failed (HTTP ${response.status}): ${safeMessage}`);
      throw new Error("Cloudflare AI request failed.");
    }

    const modelResponse = data.result?.response;
    let text;
    if (typeof modelResponse === "string") {
      text = modelResponse;
    } else if (
      modelResponse !== null &&
      typeof modelResponse === "object" &&
      !Array.isArray(modelResponse)
    ) {
      text = JSON.stringify(modelResponse);
    }

    if (typeof text !== "string" || !text.trim()) {
      outcome = "empty_response";
      throw new Error("Cloudflare AI returned no generated text.");
    }

    responseChars = text.length;
    outcome = "success";
    return text;
  } catch (error) {
    if (timedOut) {
      outcome = "timeout";
      const timeoutError = new Error("The Judge took too long to respond.");
      timeoutError.statusCode = 504;
      throw timeoutError;
    }
    throw error;
  } finally {
    clearTimeout(timeout);
    console.info(
      `Cloudflare AI call completed: evaluationId=${evaluationId} attempt=${attempt} ` +
      `durationMs=${Date.now() - startedAt} promptChars=${prompt.length} ` +
      `responseChars=${responseChars} outcome=${outcome}`
    );
  }
}

export function generateTestResponse() {
  return generateResponse(TEST_PROMPT);
}

export function generateJudgeResponse(prompt, callContext) {
  return generateResponse(prompt, callContext);
}
