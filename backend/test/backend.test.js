import assert from "node:assert/strict";
import { after, test } from "node:test";
import http from "node:http";

process.env.REQUEST_BODY_LIMIT = "256b";
process.env.JUDGE_RATE_LIMIT_MAX = "10";
process.env.FRONTEND_ORIGIN = "https://judge.example.test";
process.env.TRUST_PROXY_HOPS = "0";
process.env.CLOUDFLARE_ACCOUNT_ID = "test-account";
process.env.CLOUDFLARE_API_TOKEN = "test-token";
const { default: app } = await import("../index.js");
const { evaluateAnswers, evaluateConsistency } = await import(
  "../src/services/evaluation.js"
);

const server = app.listen(0);
await new Promise((resolve) => server.once("listening", resolve));
const baseUrl = `http://127.0.0.1:${server.address().port}`;

after(() => new Promise((resolve, reject) => {
  server.close((error) => error ? reject(error) : resolve());
}));

function postJson(path, body, headers = {}) {
  return new Promise((resolve, reject) => {
    const request = http.request(
      `${baseUrl}${path}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
      },
      (response) => {
        let responseText = "";
        response.setEncoding("utf8");
        response.on("data", (chunk) => {
          responseText += chunk;
        });
        response.on("end", () => {
          resolve({
            status: response.statusCode,
            contentType: response.headers["content-type"],
            headers: response.headers,
            body: responseText ? JSON.parse(responseText) : null,
          });
        });
      }
    );

    request.on("error", reject);
    request.end(body);
  });
}

function createJudgeResponse(changes = [], answerCount = 2) {
  const evaluations = Array.from(
    { length: answerCount },
    (_unused, index) => index + 1
  ).map((answerNumber) => ({
    answerNumber,
    verdict: "partially_correct",
    scores: {
      accuracy: 8,
      relevance: 8,
      completeness: 8,
      clarity: 8,
    },
    explanations: {
      accuracy: "Accurate.",
      relevance: "Relevant.",
      completeness: "Complete.",
      clarity: "Clear.",
    },
  }));

  for (const { answerNumber, field, criterion, value } of changes) {
    if (field === "verdict") {
      evaluations[answerNumber - 1].verdict = value;
    } else {
      evaluations[answerNumber - 1][field][criterion] = value;
    }
  }

  return JSON.stringify({ evaluations });
}

function createScoredJudgeResponse(scoreSets, verdicts) {
  return JSON.stringify({
    evaluations: scoreSets.map((scores, index) => ({
      answerNumber: index + 1,
      verdict: verdicts[index],
      scores,
      explanations: {
        accuracy: "Accurate.",
        relevance: "Relevant.",
        completeness: "Complete.",
        clarity: "Clear.",
      },
    })),
  });
}

function mockJudgeResponses(responses, prompts) {
  let responseIndex = 0;
  return async (_url, { body }) => {
    prompts.push(JSON.parse(body).messages[0].content);
    const content = responses[responseIndex];
    responseIndex += 1;

    return {
      ok: true,
      status: 200,
      json: async () => ({
        success: true,
        result: { choices: [{ message: { content } }] },
      }),
    };
  };
}

test("malformed and oversized requests and unknown routes return JSON errors", async () => {
  const health = await fetch(`${baseUrl}/api/health`);
  const malformed = await postJson("/api/judge/evaluate", "{");
  const oversized = await postJson(
    "/api/judge/evaluate",
    JSON.stringify({ question: "q".repeat(300) })
  );
  const invalidEvaluation = await postJson(
    "/api/judge/evaluate",
    JSON.stringify({ question: "Question", answers: [] })
  );
  const invalidConsistency = await postJson(
    "/api/judge/consistency",
    JSON.stringify({ question: "Question", answers: [] })
  );
  const notFound = await postJson("/api/judge/missing", "{}");

  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), {
    status: "ok",
    message: "Server is running",
  });

  assert.equal(malformed.status, 400);
  assert.match(malformed.contentType, /application\/json/);
  assert.equal(malformed.body.error, "The request body must contain valid JSON.");

  assert.equal(oversized.status, 413);
  assert.match(oversized.contentType, /application\/json/);
  assert.match(oversized.body.error, /too large/);

  assert.equal(invalidEvaluation.status, 400);
  assert.equal(
    invalidEvaluation.body.error,
    "At least two answers are required."
  );
  assert.equal(invalidConsistency.status, 400);
  assert.equal(
    invalidConsistency.body.error,
    "At least two answers are required."
  );

  assert.equal(notFound.status, 404);
  assert.match(notFound.contentType, /application\/json/);
  assert.equal(notFound.body.error, "The requested endpoint was not found.");
});

test("configured frontend origin can call API routes", async () => {
  const preflight = await fetch(`${baseUrl}/api/judge/evaluate`, {
    method: "OPTIONS",
    headers: {
      Origin: process.env.FRONTEND_ORIGIN,
      "Access-Control-Request-Method": "POST",
      "Access-Control-Request-Headers": "content-type",
    },
  });
  const rejectedOrigin = await fetch(`${baseUrl}/api/judge/evaluate`, {
    method: "OPTIONS",
    headers: {
      Origin: "https://untrusted.example.test",
      "Access-Control-Request-Method": "POST",
    },
  });

  assert.equal(preflight.status, 204);
  assert.equal(
    preflight.headers.get("access-control-allow-origin"),
    process.env.FRONTEND_ORIGIN
  );
  assert.match(
    preflight.headers.get("access-control-allow-methods"),
    /POST/
  );
  assert.equal(rejectedOrigin.status, 204);
  assert.equal(rejectedOrigin.headers.get("access-control-allow-origin"), null);
});

test("normal and consistency routes return the expected response shapes", async () => {
  const originalFetch = globalThis.fetch;
  const answers = [
    { modelName: "Model A", answer: "Answer A" },
    { modelName: "Model B", answer: "Answer B" },
  ];
  const requestBody = JSON.stringify({ question: "Question", answers });

  try {
    globalThis.fetch = mockJudgeResponses([createJudgeResponse()], []);
    const normal = await postJson(
      "/api/judge/evaluate",
      requestBody,
      { Origin: process.env.FRONTEND_ORIGIN }
    );

    assert.equal(normal.status, 200);
    assert.match(normal.contentType, /application\/json/);
    assert.equal(
      normal.headers["access-control-allow-origin"],
      process.env.FRONTEND_ORIGIN
    );
    assert.equal(normal.body.results.length, answers.length);
    assert.equal(normal.body.bestAnswer.modelName, "Model A");
    assert.deepEqual(
      normal.body.results.map((result) => result.modelName),
      answers.map((answer) => answer.modelName)
    );

    globalThis.fetch = mockJudgeResponses(
      Array.from({ length: 4 }, () => createJudgeResponse([], 1)),
      []
    );
    const consistency = await postJson(
      "/api/judge/consistency",
      requestBody,
      { Origin: process.env.FRONTEND_ORIGIN }
    );

    assert.equal(consistency.status, 200);
    assert.match(consistency.contentType, /application\/json/);
    assert.equal(consistency.body.runCount, 2);
    assert.equal(consistency.body.runs.length, 2);
    assert.equal(consistency.body.comparison.length, answers.length);
    assert.equal(consistency.body.comparison[0].verdict, "partially_correct");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("normal and consistency routes return friendly JSON for invalid Judge output", async () => {
  const originalFetch = globalThis.fetch;
  const answers = [
    { modelName: "Model A", answer: "Answer A" },
    { modelName: "Model B", answer: "Answer B" },
  ];
  const requestBody = JSON.stringify({ question: "Question", answers });
  const invalidResponse = createJudgeResponse([
    { answerNumber: 1, field: "verdict", value: "unknown" },
  ]);
  const invalidProviderResponse = createJudgeResponse(
    [{ answerNumber: 1, field: "verdict", value: "unknown" }],
    1
  );

  try {
    globalThis.fetch = mockJudgeResponses(
      Array.from({ length: 4 }, () => invalidResponse),
      []
    );
    const normal = await postJson("/api/judge/evaluate", requestBody);

    assert.equal(normal.status, 502);
    assert.match(normal.contentType, /application\/json/);
    assert.equal(normal.body.error, "Unable to evaluate answers. Please try again.");

    globalThis.fetch = mockJudgeResponses(
      Array.from({ length: 4 }, () => invalidProviderResponse),
      []
    );
    const consistency = await postJson("/api/judge/consistency", requestBody);

    assert.equal(consistency.status, 502);
    assert.match(consistency.contentType, /application\/json/);
    assert.equal(
      consistency.body.error,
      "Unable to evaluate answers. Please try again."
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("AI endpoint returns friendly errors, times out, and enforces its rate limit", async () => {
  const originalFetch = globalThis.fetch;
  const originalTimeout = process.env.CLOUDFLARE_TIMEOUT_MS;
  const originalApiToken = process.env.CLOUDFLARE_API_TOKEN;
  let providerCalls = 0;
  process.env.CLOUDFLARE_TIMEOUT_MS = "10";
  globalThis.fetch = (_url, { signal }) => {
    providerCalls += 1;
    if (providerCalls === 1) {
      throw new Error("private backend detail");
    }

    return new Promise((_resolve, reject) => {
      signal.addEventListener("abort", () => reject(new Error("aborted")));
    });
  };

  try {
    delete process.env.CLOUDFLARE_API_TOKEN;
    const missingCredentials = await postJson("/api/judge/test", "{}");
    assert.equal(missingCredentials.status, 503);
    assert.match(missingCredentials.contentType, /application\/json/);
    assert.equal(
      missingCredentials.body.error,
      "Cloudflare AI is not configured. Please configure the server and try again."
    );
    process.env.CLOUDFLARE_API_TOKEN = originalApiToken;

    const backendError = await postJson("/api/judge/test", "{}");
    assert.equal(backendError.status, 502);
    assert.match(backendError.contentType, /application\/json/);
    assert.deepEqual(backendError.body, {
      error: "Unable to evaluate answers. Please try again.",
    });

    const timeout = await postJson("/api/judge/test", "{}");
    assert.equal(timeout.status, 504);
    assert.match(timeout.contentType, /application\/json/);
    assert.equal(
      timeout.body.error,
      "The Judge took too long to respond. Please try again."
    );

    process.env.CLOUDFLARE_TIMEOUT_MS = "not-a-number";
    const invalidConfiguration = await postJson("/api/judge/test", "{}");
    assert.equal(invalidConfiguration.status, 500);
    assert.match(invalidConfiguration.contentType, /application\/json/);
    assert.equal(
      invalidConfiguration.body.error,
      "The server is misconfigured. Please contact support."
    );

    const rateLimited = await postJson("/api/judge/test", "{}");
    assert.equal(rateLimited.status, 429);
    assert.match(rateLimited.contentType, /application\/json/);
    assert.equal(typeof rateLimited.body.error, "string");
    assert.ok(rateLimited.headers["retry-after"]);
    assert.equal(providerCalls, 2);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalApiToken === undefined) {
      delete process.env.CLOUDFLARE_API_TOKEN;
    } else {
      process.env.CLOUDFLARE_API_TOKEN = originalApiToken;
    }
    if (originalTimeout === undefined) {
      delete process.env.CLOUDFLARE_TIMEOUT_MS;
    } else {
      process.env.CLOUDFLARE_TIMEOUT_MS = originalTimeout;
    }
  }
});

test("normal evaluation retries semantic errors with a clearer prompt", async () => {
  const originalFetch = globalThis.fetch;
  const prompts = [];
  const answers = [
    { modelName: "Model A", answer: "Private answer A" },
    { modelName: "Model B", answer: "Private answer B" },
  ];
  globalThis.fetch = mockJudgeResponses(
    [
      createJudgeResponse([
        { answerNumber: 2, field: "scores", criterion: "clarity", value: "8" },
      ]),
      createJudgeResponse(),
    ],
    prompts
  );

  try {
    const evaluation = await evaluateAnswers("Question", answers);

    assert.equal(prompts.length, 2);
    assert.match(prompts[1], /score must be a JSON number/);
    assert.match(prompts[1], /Answer 2, criterion clarity/);
    assert.equal(evaluation.results.length, answers.length);
    assert.equal(evaluation.results[1].scores.clarity, 8);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("consistency evaluation uses semantic retry for each judge run", async () => {
  const originalFetch = globalThis.fetch;
  const prompts = [];
  const answers = [
    { modelName: "Model A", answer: "Answer A" },
    { modelName: "Model B", answer: "Answer B" },
  ];
  globalThis.fetch = async (_url, { body }) => {
    const prompt = JSON.parse(body).messages[0].content;
    prompts.push(prompt);
    const invalidAnswerA =
      prompt.includes("Answer A") && !prompt.includes("Correction:");
    const content = invalidAnswerA
      ? createJudgeResponse(
        [
          {
            answerNumber: 1,
            field: "explanations",
            criterion: "accuracy",
            value: " ",
          },
        ],
        1
      )
      : createJudgeResponse([], 1);

    return {
      ok: true,
      status: 200,
      json: async () => ({
        success: true,
        result: { choices: [{ message: { content } }] },
      }),
    };
  };

  try {
    const consistency = await evaluateConsistency("Question", answers);

    assert.equal(consistency.runCount, 2);
    assert.equal(prompts.length, 6);
    assert.equal(
      prompts.filter((prompt) => prompt.includes("Correction:")).length,
      2
    );
    assert.ok(
      prompts
        .filter((prompt) => prompt.includes("Correction:"))
        .every((prompt) => prompt.includes("Answer 1, criterion accuracy"))
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("consistency evaluates providers in parallel and keeps runs sequential", async () => {
  const originalFetch = globalThis.fetch;
  const answers = [
    { modelName: "ChatGPT", answer: "ChatGPT answer" },
    { modelName: "Gemini", answer: "Gemini answer" },
    { modelName: "Claude", answer: "Claude answer" },
    { modelName: "DeepSeek", answer: "DeepSeek answer" },
  ];
  let started = 0;
  let completed = 0;
  let active = 0;
  let maxActive = 0;
  let secondRunStartedEarly = false;
  const prompts = [];

  globalThis.fetch = async (_url, { body }) => {
    const prompt = JSON.parse(body).messages[0].content;
    const callIndex = started;
    started += 1;
    prompts.push(prompt);
    if (callIndex >= answers.length && completed < answers.length) {
      secondRunStartedEarly = true;
    }

    active += 1;
    maxActive = Math.max(maxActive, active);
    await new Promise((resolve) => setTimeout(resolve, 10));
    active -= 1;
    completed += 1;

    const runIndex = Math.floor(callIndex / answers.length);
    const providerIndex = callIndex % answers.length;
    const score = runIndex + providerIndex;
    const content = createScoredJudgeResponse(
      [{ accuracy: score, relevance: score, completeness: score, clarity: score }],
      ["correct"]
    );
    return {
      ok: true,
      status: 200,
      json: async () => ({
        success: true,
        result: { choices: [{ message: { content } }] },
      }),
    };
  };

  try {
    const consistency = await evaluateConsistency("Question", answers);

    assert.equal(started, 8);
    assert.equal(maxActive, answers.length);
    assert.equal(secondRunStartedEarly, false);
    assert.deepEqual(
      consistency.runs[0].results.map((result) => result.modelName),
      answers.map((answer) => answer.modelName)
    );
    assert.deepEqual(consistency.comparison[0].scores.accuracy.runScores, [0, 1]);
    assert.equal(consistency.comparison[0].scores.accuracy.average, 0.5);
    assert.equal(consistency.comparison[0].scores.accuracy.difference, 1);
    assert.ok(
      answers.every((answer) =>
        prompts
          .slice(0, answers.length)
          .some((prompt) => prompt.includes(JSON.stringify(answer.answer)))
      )
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("consistency rejects the whole run when a provider fails", async () => {
  const originalFetch = globalThis.fetch;
  const originalError = console.error;
  const answers = [
    { modelName: "ChatGPT", answer: "ChatGPT answer" },
    { modelName: "Gemini", answer: "Gemini answer" },
    { modelName: "Claude", answer: "Claude answer" },
    { modelName: "DeepSeek", answer: "DeepSeek answer" },
  ];
  let providerCalls = 0;
  let completedCalls = 0;

  globalThis.fetch = async (_url, { body }) => {
    const prompt = JSON.parse(body).messages[0].content;
    providerCalls += 1;
    await new Promise((resolve) => setTimeout(
      resolve,
      prompt.includes("ChatGPT answer") ? 1 : 10
    ));
    completedCalls += 1;

    if (prompt.includes("ChatGPT answer")) {
      throw new Error("ChatGPT provider failed");
    }

    const content = createJudgeResponse([], 1);
    return {
      ok: true,
      status: 200,
      json: async () => ({
        success: true,
        result: { choices: [{ message: { content } }] },
      }),
    };
  };
  console.error = () => {};

  try {
    await assert.rejects(
      evaluateConsistency("Question", answers),
      /ChatGPT provider failed/
    );
    assert.equal(providerCalls, answers.length);
    assert.equal(completedCalls, answers.length);
  } finally {
    globalThis.fetch = originalFetch;
    console.error = originalError;
  }
});

test("invalid verdicts trigger the safe semantic retry", async () => {
  const originalFetch = globalThis.fetch;
  const prompts = [];
  const answers = [
    { modelName: "Model A", answer: "Answer A" },
    { modelName: "Model B", answer: "Answer B" },
  ];
  globalThis.fetch = mockJudgeResponses(
    [
      createJudgeResponse([
        { answerNumber: 1, field: "verdict", value: "mostly_correct" },
      ]),
      createJudgeResponse(),
    ],
    prompts
  );

  try {
    const evaluation = await evaluateAnswers("Question", answers);

    assert.equal(prompts.length, 2);
    assert.match(prompts[1], /Answer 1, field verdict/);
    assert.match(prompts[1], /verdict must be exactly correct/);
    assert.equal(evaluation.results[0].verdict, "partially_correct");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("normal ranking applies verdict, score, then original order", async () => {
  const originalFetch = globalThis.fetch;
  const answers = [
    { modelName: "Answer A", answer: "First answer" },
    { modelName: "Answer B", answer: "Second answer" },
  ];
  const rankScenarios = [
    {
      scoreSets: [
        { accuracy: 10, relevance: 0, completeness: 0, clarity: 0 },
        { accuracy: 0, relevance: 10, completeness: 10, clarity: 10 },
      ],
      winner: "Answer A",
      verdicts: ["correct", "incorrect"],
    },
    {
      scoreSets: [
        { accuracy: 8, relevance: 7, completeness: 7, clarity: 7 },
        { accuracy: 10, relevance: 10, completeness: 8, clarity: 10 },
      ],
      winner: "Answer A",
      verdicts: ["correct", "partially_correct"],
    },
    {
      scoreSets: [
        { accuracy: 5, relevance: 0, completeness: 0, clarity: 0 },
        { accuracy: 0, relevance: 10, completeness: 10, clarity: 10 },
      ],
      winner: "Answer A",
      verdicts: ["partially_correct", "incorrect"],
    },
    {
      scoreSets: [
        { accuracy: 5, relevance: 0, completeness: 0, clarity: 0 },
        { accuracy: 5, relevance: 10, completeness: 10, clarity: 10 },
      ],
      winner: "Answer B",
      verdicts: ["partially_correct", "partially_correct"],
    },
    {
      scoreSets: [
        { accuracy: 5, relevance: 8, completeness: 8, clarity: 8 },
        { accuracy: 5, relevance: 7, completeness: 9, clarity: 8 },
      ],
      winner: "Answer A",
      verdicts: ["partially_correct", "partially_correct"],
    },
  ];
  globalThis.fetch = mockJudgeResponses(
    rankScenarios.map(({ scoreSets, verdicts }) =>
      createScoredJudgeResponse(scoreSets, verdicts)
    ),
    []
  );

  try {
    for (const scenario of rankScenarios) {
      const evaluation = await evaluateAnswers("Question", answers);

      assert.equal(evaluation.bestAnswer.modelName, scenario.winner);
      assert.deepEqual(
        evaluation.results.map((result) => result.verdict),
        scenario.verdicts
      );
      assert.deepEqual(
        evaluation.results.map((result) => result.modelName),
        answers.map((answer) => answer.modelName)
      );
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("consistency runs rank verdict-first and expose aggregate verdicts", async () => {
  const originalFetch = globalThis.fetch;
  const answers = [
    { modelName: "Correct answer", answer: "First answer" },
    { modelName: "Incorrect answer", answer: "Second answer" },
  ];
  let providerCall = 0;
  globalThis.fetch = async () => {
    const runIndex = Math.floor(providerCall / answers.length);
    const answerIndex = providerCall % answers.length;
    providerCall += 1;
    const scores = runIndex === 0
      ? [
        { accuracy: 10, relevance: 0, completeness: 0, clarity: 0 },
        { accuracy: 0, relevance: 10, completeness: 10, clarity: 10 },
      ][answerIndex]
      : [
        { accuracy: 5, relevance: 0, completeness: 0, clarity: 0 },
        { accuracy: 0, relevance: 10, completeness: 10, clarity: 10 },
      ][answerIndex];
    const verdict = runIndex === 0
      ? ["correct", "incorrect"][answerIndex]
      : ["partially_correct", "incorrect"][answerIndex];
    const content = createScoredJudgeResponse([scores], [verdict]);

    return {
      ok: true,
      status: 200,
      json: async () => ({
        success: true,
        result: { choices: [{ message: { content } }] },
      }),
    };
  };

  try {
    const consistency = await evaluateConsistency("Question", answers);

    assert.equal(consistency.runs.length, 2);
    assert.ok(
      consistency.runs.every(
        (run) => run.bestAnswer.modelName === "Correct answer"
      )
    );
    assert.deepEqual(
      consistency.comparison.map((model) => model.verdict),
      ["partially_correct", "incorrect"]
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("failed semantic retry reports a safe field-specific diagnostic", async () => {
  const originalFetch = globalThis.fetch;
  const originalWarn = console.warn;
  const warnings = [];
  const answers = [
    { modelName: "Model A", answer: "PRIVATE ANSWER TEXT" },
    { modelName: "Model B", answer: "PRIVATE ANSWER TEXT" },
  ];
  const invalidResponse = createJudgeResponse([
    {
      answerNumber: 2,
      field: "scores",
      criterion: "accuracy",
      value: "PRIVATE SCORE VALUE",
    },
    {
      answerNumber: 2,
      field: "explanations",
      criterion: "accuracy",
      value: "PRIVATE EXPLANATION TEXT",
    },
  ]);
  globalThis.fetch = mockJudgeResponses(
    [invalidResponse, invalidResponse],
    []
  );
  console.warn = (message) => warnings.push(message);

  try {
    await assert.rejects(
      evaluateAnswers("Question", answers),
      /Answer 2, criterion accuracy: score must be a finite JSON number/
    );
    assert.equal(warnings.length, 1);
    assert.match(warnings[0], /Answer 2, criterion accuracy/);
    assert.doesNotMatch(
      warnings.join(" "),
      /PRIVATE ANSWER TEXT|PRIVATE SCORE VALUE|PRIVATE EXPLANATION TEXT/
    );
  } finally {
    globalThis.fetch = originalFetch;
    console.warn = originalWarn;
  }
});

test("scoring prompt separates correctness, relevance, and completeness", async () => {
  const originalFetch = globalThis.fetch;
  const prompts = [];
  const question =
    "Write a SQL query for overdue invoices and Python code to average CSV scores while skipping malformed rows.";
  const answers = [
    {
      modelName: "Model A",
      answer: "SELECT * FROM invoices WHERE due_date > CURRENT_DATE;",
    },
    {
      modelName: "Model B",
      answer:
        "import csv\nwith open('scores.csv') as file:\n    rows = list(csv.DictReader(file))\naverage = sum(float(row['score']) for row in rows) / len(rows)",
    },
    { modelName: "Model C", answer: "Here is a recipe for pancakes." },
  ];
  globalThis.fetch = mockJudgeResponses(
    [createJudgeResponse([], answers.length)],
    prompts
  );

  try {
    const evaluation = await evaluateAnswers(question, answers);
    const prompt = prompts[0];

    assert.equal(evaluation.results.length, answers.length);
    assert.match(prompt, /independently of whether its solution or conclusion is correct/);
    assert.match(prompt, /incorrect condition under Accuracy/);
    assert.match(prompt, /do not penalize the same underlying issue under both criteria/i);
    assert.match(prompt, /omits requested malformed-row handling/);
    assert.match(prompt, /recipe when asked for SQL/);
    assert.match(prompt, /if len\(numbers\) == 0/);
    assert.match(prompt, /Choose exactly one of/);
    assert.match(prompt, /partially_correct/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
