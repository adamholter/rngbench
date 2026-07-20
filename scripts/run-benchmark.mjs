import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { randomInt } from "node:crypto";
import path from "node:path";

const ROOT = process.cwd();
const PROMPT =
  "Generate a random integer from 0 to 100, inclusive. Reply only with the number.";
const RUNS_PER_MODEL = Number(process.env.RNGBENCH_RUNS ?? 100);
const CONCURRENCY_PER_MODEL = Number(process.env.RNGBENCH_CONCURRENCY ?? 4);
const API_URL = "https://openrouter.ai/api/v1/chat/completions";
const MODELS_URL = "https://openrouter.ai/api/v1/models";
const apiKey = process.env.OPENROUTER_API_KEY;

if (!apiKey) {
  throw new Error("OPENROUTER_API_KEY is required");
}

const models = [
  {
    id: "moonshotai/kimi-k3",
    name: "Kimi K3",
    lab: "Moonshot AI",
    color: "#1f7a67",
  },
  {
    id: "openai/gpt-5.6-sol",
    name: "GPT-5.6-Sol",
    lab: "OpenAI",
    color: "#2457d6",
  },
  {
    id: "anthropic/claude-fable-5",
    name: "Claude Fable 5",
    lab: "Anthropic",
    color: "#c9684a",
  },
  {
    id: "meta/muse-spark-1.1",
    name: "Muse Spark 1.1",
    lab: "Meta",
    color: "#6a50b4",
  },
  {
    id: "x-ai/grok-4.5",
    name: "Grok 4.5",
    lab: "xAI",
    color: "#1d2738",
  },
  {
    id: "google/gemini-3.5-flash",
    name: "Gemini 3.5 Flash",
    lab: "Google",
    color: "#c58a16",
  },
  {
    id: "z-ai/glm-5.2",
    name: "GLM 5.2",
    lab: "Z.ai",
    color: "#b9385e",
  },
];

const checkpointDir = path.join(ROOT, "data", "raw");
const appDataDir = path.join(ROOT, "app", "data");
const publicDataDir = path.join(ROOT, "public", "data");

await Promise.all([
  mkdir(checkpointDir, { recursive: true }),
  mkdir(appDataDir, { recursive: true }),
  mkdir(publicDataDir, { recursive: true }),
]);

function slugFor(model) {
  return model.id.replaceAll("/", "--").replaceAll(".", "-");
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function round(value, digits = 6) {
  const factor = 10 ** digits;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

async function writeJsonAtomic(filePath, value) {
  const tempPath = `${filePath}.${process.pid}.${Date.now()}.${Math.random()
    .toString(16)
    .slice(2)}.tmp`;
  await writeFile(tempPath, `${JSON.stringify(value, null, 2)}\n`, "utf8");
  await rename(tempPath, filePath);
}

async function loadCheckpoint(model) {
  const filePath = path.join(checkpointDir, `${slugFor(model)}.json`);
  try {
    const checkpoint = JSON.parse(await readFile(filePath, "utf8"));
    if (
      checkpoint.modelId === model.id &&
      checkpoint.prompt === PROMPT &&
      checkpoint.runsPerModel === RUNS_PER_MODEL
    ) {
      return checkpoint.samples ?? [];
    }
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
  }
  return [];
}

async function fetchCatalog() {
  const response = await fetch(MODELS_URL);
  if (!response.ok) {
    throw new Error(`OpenRouter catalog failed with ${response.status}`);
  }
  const payload = await response.json();
  return new Map(payload.data.map((model) => [model.id, model]));
}

async function requestSample(model, index) {
  const body = {
    model: model.id,
    messages: [{ role: "user", content: PROMPT }],
    temperature: 1,
    reasoning: { effort: "low" },
    max_tokens: 256,
    usage: { include: true },
  };

  let lastError;
  for (let attempt = 1; attempt <= 6; attempt += 1) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 90_000);
    try {
      const response = await fetch(API_URL, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
          "HTTP-Referer": "https://rngbench.local",
          "X-Title": "RNGBench",
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      const payload = await response.json();
      if (!response.ok || payload.error) {
        const message =
          payload?.error?.message ?? `OpenRouter returned ${response.status}`;
        if (response.status === 429 || response.status >= 500) {
          throw new Error(message);
        }
        throw new Error(`${model.id} run ${index}: ${message}`);
      }

      const output = String(payload.choices?.[0]?.message?.content ?? "").trim();
      const exactMatch = output.match(/^(?:```\s*)?(100|[0-9]{1,2})(?:\s*```)?$/);
      const value = exactMatch ? Number(exactMatch[1]) : null;
      const usage = payload.usage ?? {};

      return {
        run: index,
        requestId: payload.id ?? null,
        provider: payload.provider ?? null,
        output,
        value,
        valid: value !== null,
        finishReason: payload.choices?.[0]?.finish_reason ?? null,
        promptTokens: usage.prompt_tokens ?? 0,
        completionTokens: usage.completion_tokens ?? 0,
        reasoningTokens: usage.completion_tokens_details?.reasoning_tokens ?? 0,
        totalTokens: usage.total_tokens ?? 0,
        cost: usage.cost ?? 0,
        cachedTokens: usage.prompt_tokens_details?.cached_tokens ?? 0,
        completedAt: new Date().toISOString(),
      };
    } catch (error) {
      lastError = error;
      if (attempt === 6) break;
      await sleep(Math.min(12_000, 700 * 2 ** (attempt - 1)) + Math.random() * 400);
    } finally {
      clearTimeout(timeout);
    }
  }
  throw new Error(
    `${model.id} run ${index} failed after retries: ${lastError?.message ?? lastError}`,
  );
}

async function runModel(model) {
  const checkpointPath = path.join(checkpointDir, `${slugFor(model)}.json`);
  const existing = await loadCheckpoint(model);
  const byRun = new Map(existing.map((sample) => [sample.run, sample]));
  const queue = Array.from({ length: RUNS_PER_MODEL }, (_, index) => index + 1).filter(
    (index) => !byRun.has(index),
  );
  let completed = byRun.size;

  async function saveCheckpoint() {
    const samples = [...byRun.values()].sort((a, b) => a.run - b.run);
    await writeJsonAtomic(checkpointPath, {
      modelId: model.id,
      modelName: model.name,
      prompt: PROMPT,
      runsPerModel: RUNS_PER_MODEL,
      samples,
    });
  }

  let nextQueueIndex = 0;
  async function worker() {
    while (nextQueueIndex < queue.length) {
      const position = nextQueueIndex;
      nextQueueIndex += 1;
      const run = queue[position];
      const sample = await requestSample(model, run);
      byRun.set(run, sample);
      completed += 1;
      await saveCheckpoint();
      process.stdout.write(
        `\r${model.name.padEnd(18)} ${String(completed).padStart(3)}/${RUNS_PER_MODEL}`,
      );
    }
  }

  await Promise.all(
    Array.from(
      { length: Math.min(CONCURRENCY_PER_MODEL, queue.length || 1) },
      () => worker(),
    ),
  );
  await saveCheckpoint();
  process.stdout.write("\n");
  return [...byRun.values()].sort((a, b) => a.run - b.run);
}

function summarize(model, samples, catalogEntry) {
  const validSamples = samples.filter((sample) => sample.valid);
  const values = validSamples.map((sample) => sample.value);
  const counts = Array.from({ length: 101 }, (_, number) => ({ number, count: 0 }));
  for (const value of values) counts[value].count += 1;

  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  const sorted = [...values].sort((a, b) => a - b);
  const median = sorted.length
    ? sorted.length % 2
      ? sorted[(sorted.length - 1) / 2]
      : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2
    : null;
  const variance = values.length
    ? values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length
    : 0;
  const standardDeviation = Math.sqrt(variance);
  const favoriteCount = Math.max(...counts.map((bin) => bin.count));
  const favoriteNumbers = counts
    .filter((bin) => bin.count === favoriteCount)
    .map((bin) => bin.number);
  const expectedPerNumber = values.length / 101;
  const spikeThreshold = Math.max(
    3,
    Math.ceil(expectedPerNumber + 2 * Math.sqrt(expectedPerNumber * (1 - 1 / 101))),
  );
  const spikes = counts
    .filter((bin) => bin.count >= spikeThreshold)
    .sort((a, b) => b.count - a.count || a.number - b.number);
  const entropy = values.length
    ? -counts.reduce((sum, bin) => {
        if (!bin.count) return sum;
        const probability = bin.count / values.length;
        return sum + probability * Math.log2(probability);
      }, 0)
    : 0;
  const normalizedEntropy = (entropy / Math.log2(101)) * 100;
  const validRate = validSamples.length / samples.length;
  const absoluteBias = Math.abs(mean - 50);
  const meanScore = Math.max(0, 100 - absoluteBias * 2) * validRate;
  const performanceScore = normalizedEntropy * validRate;
  const randomScore = randomInt(0, 101);

  const totals = samples.reduce(
    (accumulator, sample) => {
      accumulator.promptTokens += sample.promptTokens;
      accumulator.completionTokens += sample.completionTokens;
      accumulator.reasoningTokens += sample.reasoningTokens;
      accumulator.totalTokens += sample.totalTokens;
      accumulator.cachedTokens += sample.cachedTokens;
      accumulator.cost += sample.cost;
      return accumulator;
    },
    {
      promptTokens: 0,
      completionTokens: 0,
      reasoningTokens: 0,
      totalTokens: 0,
      cachedTokens: 0,
      cost: 0,
    },
  );

  const supportedParameters = catalogEntry?.supported_parameters ?? [];
  return {
    ...model,
    catalogName: catalogEntry?.name ?? model.name,
    pricing: {
      promptPerMillion: round(Number(catalogEntry?.pricing?.prompt ?? 0) * 1_000_000, 6),
      completionPerMillion: round(
        Number(catalogEntry?.pricing?.completion ?? 0) * 1_000_000,
        6,
      ),
    },
    parameterSupport: {
      temperature: supportedParameters.includes("temperature"),
      reasoningEffort: supportedParameters.includes("reasoning_effort"),
    },
    requestedSettings: { temperature: 1, reasoningEffort: "low" },
    sampleCount: samples.length,
    validCount: validSamples.length,
    invalidCount: samples.length - validSamples.length,
    mean: round(mean, 3),
    median: round(median, 3),
    absoluteBias: round(absoluteBias, 3),
    performanceScore: round(performanceScore, 2),
    meanScore: round(meanScore, 2),
    randomScore,
    standardDeviation: round(standardDeviation, 3),
    normalizedEntropy: round(normalizedEntropy, 2),
    favoriteNumbers,
    favoriteCount,
    spikeThreshold,
    spikes,
    distribution: counts,
    tokens: {
      prompt: totals.promptTokens,
      completion: totals.completionTokens,
      reasoning: totals.reasoningTokens,
      total: totals.totalTokens,
      cached: totals.cachedTokens,
    },
    totalCost: round(totals.cost, 8),
    averageCostPerRun: round(totals.cost / samples.length, 10),
    samples,
  };
}

function markParetoFrontier(summaries) {
  return summaries.map((candidate) => ({
    ...candidate,
    onParetoFrontier: !summaries.some(
      (other) =>
        other.id !== candidate.id &&
        other.totalCost <= candidate.totalCost &&
        other.performanceScore >= candidate.performanceScore &&
        (other.totalCost < candidate.totalCost ||
          other.performanceScore > candidate.performanceScore),
    ),
  }));
}

function escapeCsv(value) {
  const text = value == null ? "" : String(value);
  return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

const catalog = await fetchCatalog();
for (const model of models) {
  if (!catalog.has(model.id)) {
    throw new Error(`${model.id} is not present in the live OpenRouter catalog`);
  }
}

const sampleSets = await Promise.all(models.map((model) => runModel(model)));
let summaries = models.map((model, index) =>
  summarize(model, sampleSets[index], catalog.get(model.id)),
);
summaries = markParetoFrontier(summaries);

const finishedAt = new Date().toISOString();
const totalCost = summaries.reduce((sum, model) => sum + model.totalCost, 0);
const totalTokens = summaries.reduce((sum, model) => sum + model.tokens.total, 0);
const dataset = {
  benchmark: "RNGBench",
  version: 1,
  generatedAt: finishedAt,
  prompt: PROMPT,
  methodology: {
    runsPerModel: RUNS_PER_MODEL,
    range: [0, 100],
    targetMean: 50,
    requestedTemperature: 1,
    requestedReasoningEffort: "low",
    scoreFormula:
      "Shannon entropy of the 101-bin response distribution, normalized to 0–100, multiplied by valid response rate",
    paretoDefinition:
      "A model is on the frontier when no other model is both cheaper and at least as high-scoring, with one strict improvement.",
    spikeDefinition:
      "A number is a spike when its count is at least max(3, ceil(expected count + 2 binomial standard deviations)).",
  },
  totals: {
    requests: summaries.reduce((sum, model) => sum + model.sampleCount, 0),
    validResponses: summaries.reduce((sum, model) => sum + model.validCount, 0),
    totalTokens,
    totalCost: round(totalCost, 8),
  },
  models: summaries,
};

await Promise.all([
  writeJsonAtomic(path.join(appDataDir, "benchmark.json"), dataset),
  writeJsonAtomic(path.join(publicDataDir, "rngbench-results.json"), dataset),
]);

const csvHeader = [
  "model",
  "model_id",
  "run",
  "value",
  "valid",
  "raw_output",
  "prompt_tokens",
  "completion_tokens",
  "reasoning_tokens",
  "total_tokens",
  "cost_usd",
  "request_id",
  "provider",
  "completed_at",
];
const csvRows = [csvHeader.join(",")];
for (const model of summaries) {
  for (const sample of model.samples) {
    csvRows.push(
      [
        model.name,
        model.id,
        sample.run,
        sample.value,
        sample.valid,
        sample.output,
        sample.promptTokens,
        sample.completionTokens,
        sample.reasoningTokens,
        sample.totalTokens,
        sample.cost,
        sample.requestId,
        sample.provider,
        sample.completedAt,
      ]
        .map(escapeCsv)
        .join(","),
    );
  }
}
await writeFile(
  path.join(publicDataDir, "rngbench-results.csv"),
  `${csvRows.join("\n")}\n`,
  "utf8",
);

console.log(
  JSON.stringify(
    {
      generatedAt: finishedAt,
      requests: dataset.totals.requests,
      totalTokens: dataset.totals.totalTokens,
      totalCost: dataset.totals.totalCost,
      models: summaries.map((model) => ({
        name: model.name,
        mean: model.mean,
        score: model.performanceScore,
        favoriteNumbers: model.favoriteNumbers,
        favoriteCount: model.favoriteCount,
        cost: model.totalCost,
        valid: model.validCount,
        pareto: model.onParetoFrontier,
      })),
    },
    null,
    2,
  ),
);
