// Start workers so that they follow the page's security policy.
// A worker loaded from a normal address does not follow it. A worker started from a blob does.
import helperUrl from "./helper.worker.ts?worker&url";

export function startWorker(address: string, isModule: boolean): Worker {
  const full = JSON.stringify(new URL(address, location.href).href);
  const code = isModule ? `import ${full};` : `importScripts(${full});`;
  const blobUrl = URL.createObjectURL(new Blob([code], { type: "text/javascript" }));
  // The blob address stays alive, because the worker may not have read it yet.
  return new Worker(blobUrl, isModule ? { type: "module" } : {});
}

/** Give one job to the helper worker, then stop it. */
export function askHelper<T>(job: object, transfer: Transferable[] = []): Promise<T> {
  const worker = startWorker(helperUrl, import.meta.env.DEV); // only the development server uses modules
  return new Promise<T>((done, fail) => {
    worker.onmessage = (e: MessageEvent<{ result?: T; error?: string }>) =>
      e.data.error ? fail(new Error(e.data.error)) : done(e.data.result!);
    worker.onerror = (e) => fail(new Error(e.message));
    worker.postMessage(job, transfer);
  }).finally(() => worker.terminate());
}
