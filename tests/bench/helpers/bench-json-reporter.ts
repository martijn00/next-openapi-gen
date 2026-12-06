import fs from "node:fs";
import path from "node:path";
import process from "node:process";

import type { Reporter, TestCase } from "vitest/node";

type BenchmarkRecord = { name: string; hz: number; mean: number };
type BenchmarkGroup = { fullName: string; benchmarks: BenchmarkRecord[] };
type BenchmarkFile = { filepath: string; groups: BenchmarkGroup[] };

/**
 * Writes benchmark results in the shape of the Vitest 4 `bench --outputJson`
 * report (`files[].groups[].benchmarks[]` with `hz` and `mean` in ms), which
 * the regression scripts and committed baselines read.
 *
 * The output path comes from `BENCH_JSON_OUTPUT`; without it nothing is written.
 */
export default class BenchJsonReporter implements Reporter {
  private readonly files = new Map<string, BenchmarkFile>();

  onTestCaseResult(testCase: TestCase): void {
    const benchmarks = testCase.benchmarks();
    if (benchmarks.length === 0) {
      return;
    }

    const relativePath = path.relative(process.cwd(), testCase.module.moduleId);
    const file = this.files.get(relativePath) ?? { filepath: relativePath, groups: [] };
    this.files.set(relativePath, file);

    const suiteName = testCase.parent.type === "suite" ? testCase.parent.fullName : undefined;
    const fullName = suiteName ? `${relativePath} > ${suiteName}` : relativePath;
    let group = file.groups.find((candidate) => candidate.fullName === fullName);
    if (!group) {
      group = { fullName, benchmarks: [] };
      file.groups.push(group);
    }

    for (const benchmark of benchmarks) {
      for (const task of benchmark.tasks) {
        group.benchmarks.push({
          name: task.name,
          hz: task.throughput.mean,
          mean: task.latency.mean,
        });
      }
    }
  }

  onTestRunEnd(): void {
    const outputFile = process.env.BENCH_JSON_OUTPUT;
    if (!outputFile) {
      return;
    }

    const report = { files: [...this.files.values()] };
    fs.mkdirSync(path.dirname(path.resolve(outputFile)), { recursive: true });
    fs.writeFileSync(path.resolve(outputFile), `${JSON.stringify(report, null, 2)}\n`);
  }
}
