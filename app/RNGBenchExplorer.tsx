"use client";

import { useMemo, useState } from "react";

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
    temperatureNote: string;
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

function favoriteLabel(model: ModelResult) {
  if (!model.favoriteNumbers.length) return "—";
  if (model.favoriteNumbers.length === 1) return String(model.favoriteNumbers[0]);
  return `${model.favoriteNumbers[0]} +${model.favoriteNumbers.length - 1}`;
}

export function RNGBenchExplorer({ benchmark }: { benchmark: Benchmark }) {
  const [selectedId, setSelectedId] = useState(benchmark.models[0]?.id ?? "");
  const [sortKey, setSortKey] = useState<SortKey>("performanceScore");
  const [sortAscending, setSortAscending] = useState(false);

  const selected =
    benchmark.models.find((model) => model.id === selectedId) ?? benchmark.models[0];
  const sortedModels = useMemo(() => {
    const direction = sortAscending ? 1 : -1;
    return [...benchmark.models].sort(
      (a, b) => (a[sortKey] - b[sortKey]) * direction,
    );
  }, [benchmark.models, sortAscending, sortKey]);

  const maxDistributionCount = Math.max(
    1,
    ...selected.distribution.map((bin) => bin.count),
  );
  const costs = benchmark.models.map((model) => model.totalCost);
  const scores = benchmark.models.map((model) => model.performanceScore);
  const minCost = Math.min(...costs) * 0.9;
  const maxCost = Math.max(...costs) * 1.08;
  const minScore = Math.max(0, Math.min(...scores) - 2);
  const maxScore = Math.min(100, Math.max(...scores) + 2);

  function sortBy(key: SortKey) {
    if (key === sortKey) {
      setSortAscending((value) => !value);
    } else {
      setSortKey(key);
      setSortAscending(key === "totalCost" || key === "mean");
    }
  }

  return (
    <main>
      <header className="masthead page-shell">
        <div>
          <a className="wordmark" href="#top" aria-label="RNGBench home">
            RNG<span>Bench</span>
          </a>
          <p className="dek">
            Seven flagship models. Seven hundred attempts at one supposedly simple
            task: pick a random number.
          </p>
        </div>
        <div className="header-meta">
          <span>{benchmark.methodology.runsPerModel} runs per model</span>
          <span>Temperature requested: {benchmark.methodology.requestedTemperature}</span>
          <span>Target average: {benchmark.methodology.targetMean}</span>
        </div>
      </header>

      <div id="top" className="page-shell">
        <section className="averages-section" aria-labelledby="averages-title">
          <div className="section-heading">
            <div>
              <h1 id="averages-title">Average pick</h1>
              <p>Closer to 50 is better. Select a bar to inspect the full pattern.</p>
            </div>
            <div className="run-summary">
              <span>{benchmark.totals.validResponses}/{benchmark.totals.requests} valid</span>
              <span>{money(benchmark.totals.totalCost, 5)} total</span>
            </div>
          </div>

          <div className="average-chart-scroll">
            <div className="average-chart" role="list" aria-label="Model average picks">
              <div className="target-line" aria-hidden="true">
                <span>ideal 50</span>
              </div>
              {benchmark.models.map((model) => (
                <button
                  className={`average-column ${selected.id === model.id ? "selected" : ""}`}
                  key={model.id}
                  onClick={() => setSelectedId(model.id)}
                  role="listitem"
                  aria-label={`${model.name}: average ${model.mean}`}
                >
                  <span
                    className="average-value"
                    style={{ bottom: `calc(${Math.max(4, model.mean)}% + 6px)` }}
                  >
                    {number(model.mean, 1)}
                  </span>
                  <span
                    className="average-bar"
                    style={{ height: `${Math.max(4, model.mean)}%`, background: model.color }}
                    aria-hidden="true"
                  />
                  <span className="average-name">{model.name}</span>
                </button>
              ))}
            </div>
          </div>
        </section>

        <section className="pareto-section" aria-labelledby="pareto-title">
          <div className="section-heading compact">
            <div>
              <h2 id="pareto-title">Cost versus performance</h2>
              <p>Higher and farther left is better. Coral marks the Pareto frontier.</p>
            </div>
          </div>
          <div className="pareto-chart" aria-label="Cost versus performance chart">
            <span className="axis-label y">RNGBench score</span>
            <span className="axis-label x">100-run cost</span>
            <span className="pareto-y-high">{number(maxScore, 0)}</span>
            <span className="pareto-y-low">{number(minScore, 0)}</span>
            <span className="pareto-x-low">{money(minCost, 3)}</span>
            <span className="pareto-x-high">{money(maxCost, 3)}</span>
            {benchmark.models.map((model) => {
              const left = ((model.totalCost - minCost) / (maxCost - minCost || 1)) * 100;
              const bottom =
                ((model.performanceScore - minScore) / (maxScore - minScore || 1)) * 100;
              return (
                <button
                  key={model.id}
                  className={`pareto-point ${model.onParetoFrontier ? "frontier" : ""} ${
                    selected.id === model.id ? "selected" : ""
                  }`}
                  style={{ left: `${left}%`, bottom: `${bottom}%` }}
                  onClick={() => setSelectedId(model.id)}
                  aria-label={`${model.name}: score ${model.performanceScore}, cost ${money(
                    model.totalCost,
                    5,
                  )}${model.onParetoFrontier ? ", on Pareto frontier" : ""}`}
                >
                  <span>{model.name}</span>
                </button>
              );
            })}
          </div>
        </section>

        <section className="model-ledger" aria-labelledby="ledger-title">
          <div className="section-heading compact">
            <div>
              <h2 id="ledger-title">Model ledger</h2>
              <p>Every score, mode, and dollar. Click a model for its 100 raw runs.</p>
            </div>
            <div className="downloads">
              <a href="/data/rngbench-results.csv" download>
                Download CSV
              </a>
              <a href="/data/rngbench-results.json" download>
                Download JSON
              </a>
            </div>
          </div>
          <div className="ledger-scroll">
            <table>
              <thead>
                <tr>
                  <th>Model</th>
                  <th>
                    <button onClick={() => sortBy("mean")}>Average</button>
                  </th>
                  <th>
                    <button onClick={() => sortBy("performanceScore")}>Score</button>
                  </th>
                  <th>
                    <button onClick={() => sortBy("favoriteCount")}>Favorite</button>
                  </th>
                  <th>
                    <button onClick={() => sortBy("totalCost")}>Cost</button>
                  </th>
                  <th>Frontier</th>
                </tr>
              </thead>
              <tbody>
                {sortedModels.map((model) => (
                  <tr
                    key={model.id}
                    className={selected.id === model.id ? "active" : ""}
                    onClick={() => setSelectedId(model.id)}
                  >
                    <td>
                      <button className="model-button" onClick={() => setSelectedId(model.id)}>
                        <span className="model-swatch" style={{ background: model.color }} />
                        <span>
                          <strong>{model.name}</strong>
                          <small>{model.lab}</small>
                        </span>
                      </button>
                    </td>
                    <td>{number(model.mean, 1)}</td>
                    <td>{number(model.performanceScore, 1)}</td>
                    <td>
                      {favoriteLabel(model)} <small>× {model.favoriteCount}</small>
                    </td>
                    <td>{money(model.totalCost, 5)}</td>
                    <td>{model.onParetoFrontier ? "Yes" : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="model-detail" aria-live="polite">
          <div className="detail-heading">
            <div>
              <span className="lab-name">{selected.lab}</span>
              <h2>{selected.name}</h2>
              <code>{selected.id}</code>
            </div>
            <div className="support-note">
              Temperature 1 was requested. OpenRouter catalog support: {" "}
              <strong>{selected.parameterSupport.temperature ? "confirmed" : "not advertised"}</strong>
            </div>
          </div>

          <div className="detail-metrics">
            <div>
              <span>Performance</span>
              <strong>{number(selected.performanceScore, 1)}</strong>
            </div>
            <div>
              <span>Average</span>
              <strong>{number(selected.mean, 1)}</strong>
            </div>
            <div>
              <span>Favorite</span>
              <strong>{favoriteLabel(selected)}</strong>
              <small>{selected.favoriteCount} picks</small>
            </div>
            <div>
              <span>Bias from 50</span>
              <strong>{number(selected.absoluteBias, 1)}</strong>
            </div>
            <div>
              <span>Std. deviation</span>
              <strong>{number(selected.standardDeviation, 1)}</strong>
            </div>
            <div>
              <span>100-run cost</span>
              <strong>{money(selected.totalCost, 5)}</strong>
            </div>
          </div>

          <div className="distribution-heading">
            <div>
              <h3>Distribution pattern</h3>
              <p>101 bins from 0 through 100. Coral is a favorite; dark bars are spikes.</p>
            </div>
            <div className="spike-list" aria-label="Detected spikes">
              {selected.spikes.slice(0, 8).map((spike) => (
                <span key={spike.number}>
                  {spike.number} × {spike.count}
                </span>
              ))}
            </div>
          </div>
          <div className="distribution-chart" role="img" aria-label={`${selected.name} distribution`}>
            {selected.distribution.map((bin) => {
              const favorite = selected.favoriteNumbers.includes(bin.number);
              const spike = selected.spikes.some((item) => item.number === bin.number);
              return (
                <span
                  key={bin.number}
                  className={`distribution-bin ${favorite ? "favorite" : ""} ${
                    spike ? "spike" : ""
                  }`}
                  style={{ height: `${(bin.count / maxDistributionCount) * 100}%` }}
                  title={`${bin.number}: ${bin.count} pick${bin.count === 1 ? "" : "s"}`}
                />
              );
            })}
            <div className="distribution-axis" aria-hidden="true">
              <span>0</span>
              <span>25</span>
              <span>50</span>
              <span>75</span>
              <span>100</span>
            </div>
          </div>

          <div className="cost-detail">
            <div>
              <span>Input price</span>
              <strong>{money(selected.pricing.promptPerMillion, 2)} / 1M</strong>
            </div>
            <div>
              <span>Output price</span>
              <strong>{money(selected.pricing.completionPerMillion, 2)} / 1M</strong>
            </div>
            <div>
              <span>Input tokens</span>
              <strong>{selected.tokens.prompt.toLocaleString()}</strong>
            </div>
            <div>
              <span>Output tokens</span>
              <strong>{selected.tokens.completion.toLocaleString()}</strong>
            </div>
            <div>
              <span>Reasoning tokens</span>
              <strong>{selected.tokens.reasoning.toLocaleString()}</strong>
            </div>
            <div>
              <span>Average request</span>
              <strong>{money(selected.averageCostPerRun, 6)}</strong>
            </div>
          </div>

          <div className="raw-data-heading">
            <div>
              <h3>All {selected.sampleCount} runs</h3>
              <p>Exact outputs, token usage, and cost returned by OpenRouter.</p>
            </div>
            <span>{selected.validCount} valid · {selected.invalidCount} invalid</span>
          </div>
          <div className="raw-data-scroll">
            <table className="raw-data-table">
              <thead>
                <tr>
                  <th>Run</th>
                  <th>Pick</th>
                  <th>Raw output</th>
                  <th>Input</th>
                  <th>Output</th>
                  <th>Reasoning</th>
                  <th>Total</th>
                  <th>Cost</th>
                </tr>
              </thead>
              <tbody>
                {selected.samples.map((sample) => (
                  <tr key={sample.run}>
                    <td>{sample.run}</td>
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
            <p>
              Prompt: “{benchmark.prompt}” Each model received 100 independent requests
              through OpenRouter with temperature 1 and low reasoning requested.
            </p>
          </div>
          <div>
            <h2>Performance score</h2>
            <p>
              {benchmark.methodology.scoreFormula}. The score follows the benchmark’s
              stated objective; distribution entropy and spikes remain visible rather than
              being folded into it.
            </p>
          </div>
          <div>
            <h2>Parameter note</h2>
            <p>{benchmark.methodology.temperatureNote}</p>
          </div>
          <small>
            Data generated {new Date(benchmark.generatedAt).toLocaleString("en-US", {
              dateStyle: "long",
              timeStyle: "short",
            })}.
          </small>
        </footer>
      </div>
    </main>
  );
}
