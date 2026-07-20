"use client";

import { useMemo, useState, type CSSProperties } from "react";

type Sample = {
  run: number;
  value: number | null;
  valid: boolean;
  output: string;
  promptTokens: number;
  completionTokens: number;
  reasoningTokens: number;
  totalTokens: number;
  cost: number;
  requestId: string | null;
  provider: string | null;
};

type ModelResult = {
  id: string;
  name: string;
  lab: string;
  color: string;
  pricing: { promptPerMillion: number; completionPerMillion: number };
  parameterSupport: { temperature: boolean; reasoningEffort: boolean };
  requestedSettings: { temperature: number; reasoningEffort: string };
  sampleCount: number;
  validCount: number;
  invalidCount: number;
  mean: number;
  median: number;
  absoluteBias: number;
  performanceScore: number;
  meanScore: number;
  randomScore: number;
  standardDeviation: number;
  normalizedEntropy: number;
  favoriteNumbers: number[];
  favoriteCount: number;
  spikeThreshold: number;
  spikes: { number: number; count: number }[];
  distribution: { number: number; count: number }[];
  tokens: {
    prompt: number;
    completion: number;
    reasoning: number;
    total: number;
    cached: number;
  };
  totalCost: number;
  averageCostPerRun: number;
  onParetoFrontier: boolean;
  samples: Sample[];
};

type Benchmark = {
  generatedAt: string;
  prompt: string;
  methodology: {
    runsPerModel: number;
    targetMean: number;
    requestedTemperature: number;
    requestedReasoningEffort: string;
    scoreFormula: string;
    paretoDefinition: string;
    spikeDefinition: string;
  };
  totals: {
    requests: number;
    validResponses: number;
    totalTokens: number;
    totalCost: number;
  };
  models: ModelResult[];
};

type SortKey = "performanceScore" | "totalCost" | "mean" | "favoriteCount";
type ScoreMetric = "performanceScore" | "meanScore" | "randomScore";
type ParetoLabelPlacement = "above" | "below" | "left" | "right";

const PARETO_COST_MIN = 0.04;
const PARETO_COST_MAX = 0.17;
const PARETO_SCORE_MIN = 0;
const PARETO_SCORE_MAX = 100;

const PARETO_LABEL_PLACEMENTS: Record<string, ParetoLabelPlacement> = {
  "moonshotai/kimi-k3": "left",
  "openai/gpt-5.6-sol": "below",
  "anthropic/claude-fable-5": "right",
  "meta/muse-spark-1.1": "above",
  "x-ai/grok-4.5": "right",
  "google/gemini-3.5-flash": "left",
  "z-ai/glm-5.2": "above",
};

const SCORE_VIEWS: {
  key: ScoreMetric;
  label: string;
  title: string;
  description: string;
}[] = [
  {
    key: "performanceScore",
    label: "Distribution",
    title: "Distribution flatness",
    description:
      "The RNGBench score. Normalized Shannon entropy rewards flatter distributions; invalid responses reduce the score.",
  },
  {
    key: "meanScore",
    label: "Mean-only",
    title: "Mean proximity",
    description:
      "An alternate lens based only on closeness to 50. It can be gamed by answering 50 every time.",
  },
  {
    key: "randomScore",
    label: "Random",
    title: "Meaningless random score",
    description:
      "A control: one random percentage per model. It ignores everything the model actually did.",
  },
];

function money(value: number, digits = 4) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value);
}

function number(value: number, digits = 1) {
  return new Intl.NumberFormat("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value);
}

function generatedDate(value: string) {
  return new Date(value).toLocaleString("en-US", {
    dateStyle: "long",
    timeStyle: "short",
    timeZone: "America/New_York",
  });
}

function favoriteLabel(model: ModelResult) {
  if (!model.favoriteNumbers.length) return "—";
  if (model.favoriteNumbers.length === 1) return String(model.favoriteNumbers[0]);
  return `${model.favoriteNumbers[0]} +${model.favoriteNumbers.length - 1}`;
}

function paretoPosition(model: ModelResult) {
  return {
    left:
      ((model.totalCost - PARETO_COST_MIN) /
        (PARETO_COST_MAX - PARETO_COST_MIN)) * 100,
    bottom:
      ((model.performanceScore - PARETO_SCORE_MIN) /
        (PARETO_SCORE_MAX - PARETO_SCORE_MIN)) * 100,
  };
}

function paretoLabelClass(model: ModelResult) {
  const placement = PARETO_LABEL_PLACEMENTS[model.id] ?? "below";
  return `label-${placement}`;
}

export function RNGBenchExplorer({ benchmark }: { benchmark: Benchmark }) {
  const bestScore = useMemo(
    () =>
      benchmark.models.length
        ? benchmark.models.reduce((best, model) =>
            model.performanceScore > best.performanceScore ? model : best,
          )
        : null,
    [benchmark.models],
  );
  const lowestCost = useMemo(
    () =>
      benchmark.models.length
        ? benchmark.models.reduce((best, model) =>
            model.totalCost < best.totalCost ? model : best,
          )
        : null,
    [benchmark.models],
  );
  const strongestFavorite = useMemo(
    () =>
      benchmark.models.length
        ? benchmark.models.reduce((best, model) =>
            model.favoriteCount > best.favoriteCount ? model : best,
          )
        : null,
    [benchmark.models],
  );
  const [selectedId, setSelectedId] = useState(bestScore?.id ?? benchmark.models[0]?.id ?? "");
  const [sortKey, setSortKey] = useState<SortKey>("performanceScore");
  const [sortAscending, setSortAscending] = useState(false);
  const [scoreMetric, setScoreMetric] = useState<ScoreMetric>("performanceScore");

  const selected =
    benchmark.models.find((model) => model.id === selectedId) ?? benchmark.models[0];
  const plotModels = useMemo(
    () => [...benchmark.models].sort((a, b) => a.mean - b.mean || a.name.localeCompare(b.name)),
    [benchmark.models],
  );
  const sortedModels = useMemo(() => {
    const direction = sortAscending ? 1 : -1;
    return [...benchmark.models].sort(
      (a, b) =>
        ((a[sortKey] - b[sortKey]) || a.name.localeCompare(b.name)) * direction,
    );
  }, [benchmark.models, sortAscending, sortKey]);
  const frontierPoints = useMemo(
    () =>
      benchmark.models
        .filter((model) => model.onParetoFrontier)
        .sort((a, b) => a.totalCost - b.totalCost)
        .map((model) => {
          const { left, bottom } = paretoPosition(model);
          return `${left},${100 - bottom}`;
        })
        .join(" "),
    [benchmark.models],
  );
  const activeScoreView = SCORE_VIEWS.find((view) => view.key === scoreMetric) ?? SCORE_VIEWS[0];
  const scoreModels = useMemo(
    () => [...benchmark.models].sort((a, b) => b[scoreMetric] - a[scoreMetric] || a.name.localeCompare(b.name)),
    [benchmark.models, scoreMetric],
  );

  const maxDistributionCount = selected
    ? Math.max(1, ...selected.distribution.map((bin) => bin.count))
    : 1;

  function sortBy(key: SortKey) {
    if (key === sortKey) {
      setSortAscending((value) => !value);
      return;
    }
    setSortKey(key);
    setSortAscending(key === "totalCost" || key === "mean");
  }

  function sortIndicator(key: SortKey) {
    if (sortKey !== key) return "↕";
    return sortAscending ? "↑" : "↓";
  }

  function ariaSort(key: SortKey): "ascending" | "descending" | "none" {
    if (sortKey !== key) return "none";
    return sortAscending ? "ascending" : "descending";
  }

  function sortLabel(key: SortKey, label: string) {
    if (sortKey !== key) return `Sort by ${label.toLowerCase()}`;
    return `${label}, sorted ${sortAscending ? "ascending" : "descending"}; activate to sort ${
      sortAscending ? "descending" : "ascending"
    }`;
  }

  if (!selected || !bestScore || !lowestCost || !strongestFavorite) {
    return (
      <main className="empty-state">
        <h1>RNGBench</h1>
        <p>No benchmark results are available yet.</p>
      </main>
    );
  }

  return (
    <>
      <a className="skip-link" href="#explorer">
        Skip to explorer
      </a>
      <header className="topbar">
        <div className="page-shell topbar-inner">
          <a className="brand" href="#top" aria-label="RNGBench home">
            RNGBench
          </a>
          <a className="topbar-link" href="#explorer">
            Open full explorer <span aria-hidden="true">→</span>
          </a>
        </div>
      </header>

      <main id="top" className="page-shell">
        <section className="hero" aria-labelledby="page-title">
          <h1 id="page-title">
            How random are <em>language models?</em>
          </h1>
          <p>
            <strong>Seven models. One prompt. 100 trials each.</strong> RNGBench asks
            every model for an integer from 0–100, then measures how evenly its
            answers cover the full range. The mean remains visible as a separate lens.
          </p>
        </section>

        <section className="instrument" aria-labelledby="mean-title">
          <div className="instrument-head">
            <h2 id="mean-title">Mean response by model</h2>
            <div className="instrument-meta" aria-label="Benchmark settings">
              <span>N = {benchmark.totals.requests}</span>
              <span>Target = {benchmark.methodology.targetMean}</span>
            </div>
          </div>

          <div
            className="mean-plot"
            role="group"
            aria-labelledby="mean-title"
            aria-describedby="mean-chart-description"
          >
            <p id="mean-chart-description" className="sr-only">
              Horizontal zero-to-one-hundred plot of each model’s mean response. The
              coral line marks the exact target value of 50. Select a model to update
              the detailed explorer below.
            </p>
            <div className="mean-target" aria-hidden="true" />
            <span className="mean-target-label" aria-hidden="true">50 target</span>
            <div className="mean-axis" aria-hidden="true">
              <span />
              <div className="mean-axis-track">
                {[0, 25, 50, 75, 100].map((tick) => (
                  <span key={tick} style={{ left: `${tick}%` }}>{tick}</span>
                ))}
              </div>
            </div>
            <div className="mean-rows">
              {plotModels.map((model) => (
                <button
                  key={model.id}
                  className={`mean-row ${selected.id === model.id ? "selected" : ""}`}
                  onClick={() => setSelectedId(model.id)}
                  aria-pressed={selected.id === model.id}
                  aria-label={`${model.name}: mean ${number(model.mean, 2)}, ${number(
                    model.absoluteBias,
                    2,
                  )} points from the target`}
                >
                  <span className="mean-model-name">{model.name}</span>
                  <span className="mean-track" aria-hidden="true">
                    <span
                      className="mean-measurement"
                      style={{ left: `${model.mean}%` }}
                    >
                      <span className="mean-dot" />
                      <strong>{number(model.mean, 2)}</strong>
                    </span>
                  </span>
                </button>
              ))}
            </div>
          </div>

          <dl className="study-summary">
            <div>
              <dt>Best distribution score</dt>
              <dd>{bestScore.name} <strong>{number(bestScore.performanceScore, 2)}</strong></dd>
            </div>
            <div>
              <dt>Lowest 100-run cost</dt>
              <dd>{lowestCost.name} <strong>{money(lowestCost.totalCost, 5)}</strong></dd>
            </div>
            <div>
              <dt>Strongest most-picked number</dt>
              <dd>
                {strongestFavorite.name} <strong>{favoriteLabel(strongestFavorite)} × {strongestFavorite.favoriteCount}</strong>
              </dd>
            </div>
          </dl>
        </section>

        <section className="score-viewer" aria-labelledby="score-viewer-title">
          <div className="score-viewer-head">
            <div>
              <h2 id="score-viewer-title">Score methods</h2>
              <p>{activeScoreView.description}</p>
            </div>
            <div className="score-tabs" role="tablist" aria-label="Score method">
              {SCORE_VIEWS.map((view) => (
                <button
                  key={view.key}
                  type="button"
                  role="tab"
                  aria-selected={scoreMetric === view.key}
                  onClick={() => setScoreMetric(view.key)}
                >
                  {view.label}
                </button>
              ))}
            </div>
          </div>
          <h3>{activeScoreView.title}</h3>
          <div className="score-bars" role="group" aria-label={`${activeScoreView.title} by model`}>
            {scoreModels.map((model) => {
              const score = model[scoreMetric];
              return (
                <button
                  type="button"
                  key={model.id}
                  className={`score-row ${selected.id === model.id ? "selected" : ""}`}
                  onClick={() => setSelectedId(model.id)}
                  aria-label={`${model.name}: ${number(score, 2)} percent ${activeScoreView.title.toLowerCase()}`}
                >
                  <span className="score-model">{model.name}</span>
                  <span className="score-track" aria-hidden="true">
                    <span className="score-fill" style={{ width: `${score}%` }} />
                  </span>
                  <strong>{number(score, 2)}%</strong>
                </button>
              );
            })}
          </div>
        </section>

        <section id="explorer" className="explorer-heading" aria-labelledby="explorer-title">
          <div>
            <h2 id="explorer-title">Explore the result</h2>
            <p>Select any model across the plots or ledger to inspect its full pattern.</p>
          </div>
          <div className="downloads">
            <a href="#model-detail">Inspect selected model</a>
            <a href="/data/rngbench-results.csv" download>Download all models CSV</a>
            <a href="/data/rngbench-results.json" download>Download all models JSON</a>
          </div>
        </section>

        <section className="pareto-section" aria-labelledby="pareto-title">
          <div className="section-heading">
            <div>
              <h2 id="pareto-title">Cost versus distribution score</h2>
              <p>Higher and farther left is better. The coral line connects the Pareto frontier.</p>
            </div>
            <div className="pareto-domain">
              Score 0–100 · Cost {money(PARETO_COST_MIN, 2)}–{money(PARETO_COST_MAX, 2)}
            </div>
          </div>
          <div
            className="pareto-chart"
            role="group"
            aria-describedby="pareto-description"
          >
            <p id="pareto-description" className="sr-only">
              Scatter plot of distribution score from 0 to 100 against total cost for 100 runs from
              4 to 17 cents. Select a point to inspect that model.
            </p>
            <span className="pareto-axis-title y" aria-hidden="true">RNGBench score</span>
            <span className="pareto-axis-title x" aria-hidden="true">100-run cost</span>
            {[0, 25, 50, 75, 100].map((tick) => (
              <span
                className="pareto-y-line"
                key={tick}
                style={{ bottom: `${((tick - PARETO_SCORE_MIN) / (PARETO_SCORE_MAX - PARETO_SCORE_MIN)) * 100}%` }}
                aria-hidden="true"
              >
                <i>{tick}</i>
              </span>
            ))}
            {[0.04, 0.08, 0.12, 0.17].map((tick) => (
              <span
                className="pareto-x-tick"
                key={tick}
                style={{ left: `${((tick - PARETO_COST_MIN) / (PARETO_COST_MAX - PARETO_COST_MIN)) * 100}%` }}
                aria-hidden="true"
              >
                {money(tick, 2)}
              </span>
            ))}
            <svg
              className="pareto-frontier-line"
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <polyline points={frontierPoints} />
            </svg>
            {benchmark.models.map((model) => {
              const { left, bottom } = paretoPosition(model);
              return (
                <button
                  key={model.id}
                  className={`pareto-point ${paretoLabelClass(model)} ${
                    model.onParetoFrontier ? "frontier" : ""
                  } ${selected.id === model.id ? "selected" : ""}`}
                  style={{ left: `${left}%`, bottom: `${bottom}%` }}
                  onClick={() => setSelectedId(model.id)}
                  aria-pressed={selected.id === model.id}
                  aria-label={`${model.name}: score ${number(
                    model.performanceScore,
                    2,
                  )}, cost ${money(model.totalCost, 5)}${
                    model.onParetoFrontier ? ", Pareto frontier" : ""
                  }`}
                >
                  <span className="pareto-dot" aria-hidden="true" />
                  <span className="pareto-label" aria-hidden="true">
                    {model.name}
                  </span>
                </button>
              );
            })}
          </div>
          <p className="frontier-list">
            <strong>Pareto frontier:</strong>{" "}
            {benchmark.models.filter((model) => model.onParetoFrontier).map((model) => model.name).join(" · ")}
          </p>
        </section>

        <section className="model-ledger" aria-labelledby="ledger-title">
          <div className="section-heading">
            <div>
              <h2 id="ledger-title">Model ledger</h2>
              <p>Every score, modal pick, and measured dollar.</p>
            </div>
          </div>
          <div className="ledger-scroll" role="region" aria-label="Sortable model results table" tabIndex={0}>
            <table>
              <caption className="sr-only">Sortable summary of all seven RNGBench models</caption>
              <thead>
                <tr>
                  <th scope="col">Model</th>
                  <th scope="col" aria-sort={ariaSort("mean")}>
                    <button aria-label={sortLabel("mean", "Mean")} onClick={() => sortBy("mean")}>Mean <span aria-hidden="true">{sortIndicator("mean")}</span></button>
                  </th>
                  <th scope="col" aria-sort={ariaSort("performanceScore")}>
                    <button aria-label={sortLabel("performanceScore", "Distribution score")} onClick={() => sortBy("performanceScore")}>Distribution <span aria-hidden="true">{sortIndicator("performanceScore")}</span></button>
                  </th>
                  <th scope="col" aria-sort={ariaSort("favoriteCount")}>
                    <button aria-label={sortLabel("favoriteCount", "Most-picked")} onClick={() => sortBy("favoriteCount")}>Most-picked <span aria-hidden="true">{sortIndicator("favoriteCount")}</span></button>
                  </th>
                  <th scope="col" aria-sort={ariaSort("totalCost")}>
                    <button aria-label={sortLabel("totalCost", "Cost")} onClick={() => sortBy("totalCost")}>Cost <span aria-hidden="true">{sortIndicator("totalCost")}</span></button>
                  </th>
                  <th scope="col">Frontier</th>
                </tr>
              </thead>
              <tbody>
                {sortedModels.map((model) => (
                  <tr key={model.id} className={selected.id === model.id ? "active" : ""}>
                    <th scope="row">
                      <button
                        className="model-button"
                        onClick={() => setSelectedId(model.id)}
                        aria-pressed={selected.id === model.id}
                      >
                        <span>
                          <strong>{model.name}</strong>
                          <small>{model.lab}{selected.id === model.id ? " · selected" : ""}</small>
                        </span>
                      </button>
                    </th>
                    <td>{number(model.mean, 2)}</td>
                    <td>{number(model.performanceScore, 2)}</td>
                    <td>{favoriteLabel(model)} <small>× {model.favoriteCount}</small></td>
                    <td>{money(model.totalCost, 5)}</td>
                    <td>{model.onParetoFrontier ? "Yes" : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <p className="selection-status sr-only" aria-live="polite">
          Selected model: {selected.name}
        </p>

        <section id="model-detail" className="model-detail" aria-labelledby="detail-title">
          <div className="detail-heading">
            <div>
              <span className="lab-name">{selected.lab}</span>
              <h2 id="detail-title" tabIndex={-1}>{selected.name}</h2>
              <code>{selected.id}</code>
            </div>
          </div>

          <dl className="detail-metrics">
            <div><dt>Distribution score</dt><dd>{number(selected.performanceScore, 2)}</dd></div>
            <div><dt>Mean response</dt><dd>{number(selected.mean, 2)}</dd></div>
            <div><dt>Most-picked number</dt><dd>{favoriteLabel(selected)} <small>× {selected.favoriteCount}</small></dd></div>
            <div><dt>Bias from 50</dt><dd>{number(selected.absoluteBias, 2)}</dd></div>
            <div><dt>Standard deviation</dt><dd>{number(selected.standardDeviation, 2)}</dd></div>
            <div><dt>100-run cost</dt><dd>{money(selected.totalCost, 5)}</dd></div>
          </dl>

          <div className="distribution-heading">
            <div>
              <h3>Distribution pattern</h3>
              <p>101 exact bins. Coral marks the modal pick; cobalt marks other detected spikes.</p>
            </div>
            <div className="distribution-scale">Scale: 0–{maxDistributionCount} picks</div>
          </div>
          <div
            className="distribution-chart"
            role="group"
            aria-label={`${selected.name} distribution from 0 to 100. Most-picked number ${favoriteLabel(
              selected,
            )}, selected ${selected.favoriteCount} times. Detected spikes: ${selected.spikes
              .map((spike) => `${spike.number} selected ${spike.count} times`)
              .join(", ")}.`}
          >
            {selected.distribution.map((bin) => {
              const favorite = selected.favoriteNumbers.includes(bin.number);
              const spike = selected.spikes.some((item) => item.number === bin.number);
              if (bin.count === 0) {
                return <span key={bin.number} className="distribution-bin empty" aria-hidden="true" />;
              }
              return (
                <button
                  key={bin.number}
                  className={`distribution-bin ${favorite ? "favorite" : ""} ${spike ? "spike" : ""}`}
                  style={{
                    height: `${(bin.count / maxDistributionCount) * 100}%`,
                    "--label-lane": bin.number % 5,
                  } as CSSProperties}
                  aria-label={`Number ${bin.number}: ${bin.count} pick${bin.count === 1 ? "" : "s"}`}
                >
                  <span className="distribution-value-label" aria-hidden="true">{bin.number}</span>
                  <span className="distribution-tooltip" role="tooltip">
                    <strong>{bin.number}</strong>
                    <span>{bin.count} pick{bin.count === 1 ? "" : "s"}</span>
                  </span>
                </button>
              );
            })}
            <div className="distribution-axis" aria-hidden="true">
              <span>0</span><span>25</span><span>50</span><span>75</span><span>100</span>
            </div>
          </div>
          <div className="spike-line">
            <strong>Detected spikes:</strong>{" "}
            {selected.spikes.length
              ? selected.spikes.map((spike) => `${spike.number} × ${spike.count}`).join(" · ")
              : "None"}
          </div>
          <p className="sr-only">
            Exact aggregate counts from zero through one hundred: {selected.distribution
              .map((bin) => `${bin.number}: ${bin.count}`)
              .join(", ")}.
          </p>

          <dl className="cost-detail">
            <div><dt>Input price</dt><dd>{money(selected.pricing.promptPerMillion, 2)} / 1M</dd></div>
            <div><dt>Output price</dt><dd>{money(selected.pricing.completionPerMillion, 2)} / 1M</dd></div>
            <div><dt>Input tokens</dt><dd>{selected.tokens.prompt.toLocaleString()}</dd></div>
            <div><dt>Output tokens</dt><dd>{selected.tokens.completion.toLocaleString()}</dd></div>
            <div><dt>Reasoning tokens</dt><dd>{selected.tokens.reasoning.toLocaleString()}</dd></div>
            <div><dt>Average request</dt><dd>{money(selected.averageCostPerRun, 6)}</dd></div>
          </dl>

          <div className="raw-data-heading">
            <div>
              <h3>All {selected.sampleCount} runs</h3>
              <p>Exact outputs, token usage, and cost returned by OpenRouter.</p>
            </div>
            <span>{selected.validCount} valid · {selected.invalidCount} invalid</span>
          </div>
          <div className="raw-data-scroll" role="region" aria-label={`${selected.name} raw run data`} tabIndex={0}>
            <div className="raw-scroll-cue" aria-hidden="true">Scroll table →</div>
            <table className="raw-data-table">
              <caption className="sr-only">All 100 raw RNGBench runs for {selected.name}</caption>
              <thead>
                <tr>
                  <th scope="col">Run</th>
                  <th scope="col">Pick</th>
                  <th scope="col">Raw output</th>
                  <th scope="col">Input tokens</th>
                  <th scope="col">Output tokens</th>
                  <th scope="col">Reasoning tokens</th>
                  <th scope="col">Total tokens</th>
                  <th scope="col">Cost</th>
                </tr>
              </thead>
              <tbody>
                {selected.samples.map((sample) => (
                  <tr key={sample.run} className={sample.valid ? "" : "invalid-row"}>
                    <th scope="row">{sample.run}</th>
                    <td>{sample.value ?? "Invalid"}</td>
                    <td><code>{sample.output || "(empty)"}</code></td>
                    <td>{sample.promptTokens}</td>
                    <td>{sample.completionTokens}</td>
                    <td>{sample.reasoningTokens}</td>
                    <td>{sample.totalTokens}</td>
                    <td>{money(sample.cost, 6)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <footer>
          <div>
            <h2>Method</h2>
            <p>Prompt: “{benchmark.prompt}” Temperature 1 and low reasoning were requested for every independent run.</p>
          </div>
          <div>
            <h2>RNGBench score</h2>
            <p>{benchmark.methodology.scoreFormula}. A model that repeats 50 every time scores zero.</p>
          </div>
          <small>
            {benchmark.totals.validResponses}/{benchmark.totals.requests} valid responses · {benchmark.totals.totalTokens.toLocaleString()} tokens · {money(benchmark.totals.totalCost, 5)} total · Generated {generatedDate(benchmark.generatedAt)} ET.
          </small>
        </footer>
      </main>
    </>
  );
}
