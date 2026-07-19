import benchmark from "./data/benchmark.json";
import { RNGBenchExplorer } from "./RNGBenchExplorer";

export default function Home() {
  return <RNGBenchExplorer benchmark={benchmark} />;
}
