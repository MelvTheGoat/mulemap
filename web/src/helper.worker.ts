// A second worker for jobs that DuckDB does not do: opening Excel files and running the trained model.
import { excelToCsv } from "./xlsx";
import { runModel, type ScoreJob } from "./model";

type Job = { job: "excel"; bytes: Uint8Array } | ({ job: "model" } & ScoreJob);

self.onmessage = async (event: MessageEvent<Job>) => {
  try {
    const result = event.data.job === "excel" ? await excelToCsv(event.data.bytes) : runModel(event.data);
    self.postMessage({ result }, { transfer: [result.buffer as ArrayBuffer] });
  } catch (error) {
    self.postMessage({ error: String(error) });
  }
};
