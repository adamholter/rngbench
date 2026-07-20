import assert from "node:assert/strict";
import test from "node:test";

async function render() {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}`);
  const { default: worker } = await import(workerUrl.href);

  return worker.fetch(
    new Request("http://localhost/", {
      headers: { accept: "text/html" },
    }),
    {
      ASSETS: {
        fetch: async () => new Response("Not found", { status: 404 }),
      },
    },
    {
      waitUntil() {},
      passThroughOnException() {},
    },
  );
}

test("server-renders the complete RNGBench explorer", async () => {
  const response = await render();
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/i);

  const html = await response.text();
  assert.match(html, /<title>RNGBench — How random are flagship models\?<\/title>/i);
  assert.match(html, /<link rel="icon" href="\/favicon\.png" sizes="128x128" type="image\/png"/i);
  assert.match(
    html,
    /<meta property="og:image" content="https:\/\/rngbench\.adamholter\.chatgpt\.site\/og\.png\?v=20260720"/i,
  );
  assert.match(html, /<meta property="og:image:width" content="1200"/i);
  assert.match(html, /<meta property="og:image:height" content="630"/i);
  assert.match(html, /<meta name="twitter:card" content="summary_large_image"/i);
  assert.match(html, /How random are/);
  assert.match(html, /language models\?/);
  assert.match(html, /Mean response by model/);
  assert.match(html, /Score methods/);
  assert.match(html, /Distribution flatness/);
  assert.match(html, /Mean-only/);
  assert.match(html, />Random</);
  assert.match(html, /Cost versus distribution score/);
  assert.match(html, /class="pareto-frontier-line"/);
  assert.match(html, /The coral line connects the Pareto frontier/);
  assert.match(html, /Model ledger/);
  assert.match(html, /698<!-- -->\/<!-- -->700<!-- --> valid responses/);
  assert.match(html, /Download all models CSV/);
  assert.match(html, /Download all models JSON/);
});

test("server-renders accessible chart and table semantics", async () => {
  const response = await render();
  const html = await response.text();

  assert.match(html, /class="mean-plot" role="group" aria-labelledby="mean-title"/);
  assert.match(html, /aria-label="Claude Fable 5: mean 51\.34, 1\.34 points from the target"/);
  assert.match(html, /aria-sort="descending"/);
  assert.match(html, /Exact aggregate counts from zero through one hundred/);
  assert.match(html, /aria-label="Number 73: 26 picks"/);
  assert.match(html, /class="distribution-value-label"/);
  assert.match(html, /class="distribution-tooltip" role="tooltip"/);
  assert.match(html, /All 100 raw RNGBench runs for .*?Muse Spark 1\.1/);
  assert.doesNotMatch(html, /OpenRouter catalog support/);
});
