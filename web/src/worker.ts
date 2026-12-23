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

let helperCode: Promise<string> | undefined;

/** Get the helper's code once and keep it, so it can still start when the visitor has turned off the internet. */
export function loadHelper(): Promise<string> {
  helperCode ??= fetch(new URL(helperUrl, location.href)).then((answer) => {
    if (!answer.ok) throw new Error(`The helper did not load (${answer.status})`);
    return answer.text();
  }).catch((error) => { helperCode = undefined; throw error; });
  return helperCode;
}

async function startHelper() {
  if (import.meta.env.DEV) return startWorker(helperUrl, true); // only the development server uses modules
  return new Worker(URL.createObjectURL(new Blob([await loadHelper()], { type: "text/javascript" })));
}

/** Give one job to the helper worker, then stop it. */
export async function askHelper<T>(job: object, transfer: Transferable[] = []): Promise<T> {
  const worker = await startHelper();
  return new Promise<T>((done, fail) => {
    worker.onmessage = (e: MessageEvent<{ result?: T; error?: string }>) =>
      e.data.error ? fail(new Error(e.data.error)) : done(e.data.result!);
    worker.onerror = (e) => fail(new Error(e.message));
    worker.postMessage(job, transfer);
  }).finally(() => worker.terminate());
}
