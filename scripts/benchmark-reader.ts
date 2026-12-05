import { evaluateBooklets, hasDataPackBooklets, loadGoldenBooklet } from "../tests/booklet-eval";
import type { ReadBookletOptions, ReaderBackend } from "../src/reader";

function parseArgs(argv: string[]) {
  let backend: ReaderBackend = "tesseract";
  let model: string | undefined;
  let booklets = ["B1"];

  for (const arg of argv) {
    if (arg.startsWith("--backend=")) {
      backend = arg.slice("--backend=".length) as ReaderBackend;
    } else if (arg.startsWith("--model=")) {
      model = arg.slice("--model=".length);
    } else if (arg.startsWith("--booklets=")) {
      booklets = arg
        .slice("--booklets=".length)
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
    }
  }
  return { backend, model, booklets };
}

export async function main(argv: string[] = process.argv.slice(2)) {
  if (!hasDataPackBooklets()) {
    console.error("GSK_Data_Pack/03_Vaccination_booklets not found.");
    process.exit(1);
  }

  const { backend, model, booklets } = parseArgs(argv);
  const options: ReadBookletOptions = {
    backend,
    ...(backend === "ollama" && model ? { ollamaModel: model } : {}),
    ...(backend === "paddle" && model ? { paddleModel: model } : {}),
    ...(backend === "webgpu" && model ? { webgpuModel: model } : {}),
  };

  console.log(`\n=== Benchmark: backend=${backend}${model ? ` model=${model}` : ""} booklets=${booklets.join(",")} ===`);
  const summary = await evaluateBooklets(booklets, options);

  for (const r of summary.results) {
    const golden = loadGoldenBooklet(r.booklet);
    const expRev = golden.needs_review.length;
    console.log(
      `[${r.booklet}] strict=${r.strictExact}/${r.expectedRows} (vac=${r.vaccineExact}, date=${r.dateExact}, pred=${r.predictedRows}) | core=${r.coreStrictExact}/${r.coreExpected} | p1_dob=${r.birthDateMatch} | review=${r.reviewTP}/${expRev} (FP=${r.reviewFP}) | privacy=${r.privacyOk} | ${r.durationMs}ms (${r.perPageMs}ms/page)`,
    );
    if (r.misses.length > 0) {
      for (const m of r.misses) {
        console.log(`   - ${m}`);
      }
    }
  }

  const t = summary.totals;
  const pct = (n: number, d: number) => (d ? `${((n / d) * 100).toFixed(1)}%` : "n/a");
  console.log(
    `TOTAL: strict=${t.strictExact}/${t.expectedRows} (${pct(t.strictExact, t.expectedRows)}) | vac=${t.vaccineExact}/${t.expectedRows} (${pct(t.vaccineExact, t.expectedRows)}) | date=${t.dateExact}/${t.expectedRows} (${pct(t.dateExact, t.expectedRows)}) | core=${t.coreStrictExact}/${t.coreExpected} (${pct(t.coreStrictExact, t.coreExpected)}) | reviewTP=${t.reviewTP} FN=${t.reviewFN} FP=${t.reviewFP} | avg=${t.avgPerPageMs}ms/page, ${t.avgPerBookletMs}ms/booklet | privacy=${t.allPrivacyOk}\n`,
  );
}
