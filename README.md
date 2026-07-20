# RNGBench

RNGBench tests how language models behave when asked to generate a random integer from 0 through 100.

Each model receives the same prompt 100 times through OpenRouter at temperature 1. The explorer shows mean response, full distribution, most-picked number, detected spikes, token usage, cost, and the cost-versus-score Pareto frontier.

**Live site:** [rngbench.adamholter.chatgpt.site](https://rngbench.adamholter.chatgpt.site)

![RNGBench explorer](public/designs/screenshots/precision-main-desktop.png)

## Scoring

The primary RNGBench score measures distribution flatness:

```text
normalized Shannon entropy across 101 bins × valid response rate
```

A model that returns `50` every time scores zero. The site also includes two comparison views:

- **Mean-only:** rewards an average close to 50, even when the distribution is poor.
- **Random:** assigns an unrelated random percentage as a deliberately meaningless control.

## Included benchmark

The checked-in dataset contains 700 requests across these models:

- Kimi K3
- GPT-5.6-Sol
- Claude Fable 5
- Muse Spark 1.1
- Grok 4.5
- Gemini 3.5 Flash
- GLM 5.2

Raw run data is available in [`public/data`](public/data). Model availability and pricing reflect the OpenRouter catalog when the benchmark was run.

## Run locally

Requires Node.js 22.13 or newer.

```bash
npm install
npm run dev
```

Then open `http://localhost:3000`.

## Run a new benchmark

The benchmark makes paid API requests. Keep your OpenRouter key in your environment; never put it in source files.

```bash
export OPENROUTER_API_KEY="your-key"
npm run benchmark
```

For a cheaper smoke test:

```bash
RNGBENCH_RUNS=5 npm run benchmark
```

Results are written to the app dataset plus downloadable JSON and CSV files. The benchmark runner records the cost and token usage returned by OpenRouter.

## Validation

```bash
npm test
npm run lint
```

## License

[MIT](LICENSE)
