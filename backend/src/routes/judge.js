import { Router } from "express";
import { generateTestResponse } from "../services/cloudflareAi.js";
import { judgeRateLimit } from "../middleware/rateLimit.js";
import {
  evaluateAnswers,
  evaluateConsistency
} from "../services/evaluation.js";

const router = Router();

function validateEvaluationRequest(question, answers) {
  if (typeof question !== "string" || !question.trim()) {
    return "A question is required.";
  }
  if (!Array.isArray(answers) || answers.length < 2) {
    return "At least two answers are required.";
  }
  if (
    answers.some((item) =>
      !item ||
      typeof item.modelName !== "string" ||
      !item.modelName.trim() ||
      typeof item.answer !== "string" ||
      !item.answer.trim()
    )
  ) {
    return "Each answer must include a modelName and answer.";
  }
  return null;
}

function sendEvaluationError(res, error) {
  const missingCredentials = error.statusCode === 503;
  const timedOut = error.statusCode === 504;
  const invalidConfiguration = error.statusCode === 500;
  let statusCode = 502;
  let userMessage = "Unable to evaluate answers. Please try again.";

  if (timedOut) {
    statusCode = 504;
    userMessage = "The Judge took too long to respond. Please try again.";
  } else if (missingCredentials) {
    statusCode = 503;
    userMessage =
      "Cloudflare AI is not configured. Please configure the server and try again.";
  } else if (invalidConfiguration) {
    statusCode = 500;
    userMessage = "The server is misconfigured. Please contact support.";
  }

  let errorMessage = error instanceof Error ? error.message : String(error);

  for (const secret of [
    process.env.CLOUDFLARE_API_TOKEN,
    process.env.CLOUDFLARE_ACCOUNT_ID
  ]) {
    if (secret) {
      errorMessage = errorMessage.replaceAll(secret, "[redacted]");
    }
  }

  console.error(`Answer evaluation failed (HTTP ${statusCode}): ${errorMessage}`);
  return res.status(statusCode).json({ error: userMessage });
}

router.post("/test", judgeRateLimit, async (req, res) => {
  try {
    const response = await generateTestResponse();
    res.json({ response });
  } catch (error) {
    sendEvaluationError(res, error);
  }
});

router.post("/evaluate", judgeRateLimit, async (req, res) => {
  const { question, answers } = req.body || {};
  const validationError = validateEvaluationRequest(question, answers);
  if (validationError) {
    return res.status(400).json({ error: validationError });
  }

  try {
    const evaluation = await evaluateAnswers(question.trim(), answers);
    res.json(evaluation);
  } catch (error) {
    sendEvaluationError(res, error);
  }
});

router.post("/consistency", judgeRateLimit, async (req, res) => {
  const { question, answers } = req.body || {};
  const validationError = validateEvaluationRequest(question, answers);
  if (validationError) {
    return res.status(400).json({ error: validationError });
  }

  try {
    const consistency = await evaluateConsistency(question.trim(), answers);
    res.json(consistency);
  } catch (error) {
    sendEvaluationError(res, error);
  }
});

export default router;
