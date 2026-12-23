// What the site remembers while the page is open. Nothing is saved to disk, so closing the page clears it all.
import type { Listed, Summary } from "./engine";

export type Mark = "" | "fine" | "look";
export const MARKS: Record<Exclude<Mark, "">, string> = { fine: "Checked, fine", look: "Look further" };

export const state = {
  isSample: false,
  fileName: "",
  summary: undefined as Summary | undefined,
  list: [] as Listed[],
  marks: new Map<string, { mark: Mark; note: string }>(),
  /** Where the trained model puts each account, or why there is no answer. Filled in after the list shows. */
  secondOpinion: undefined as Map<string, number> | "failed" | undefined,
};

export const markOf = (account: string) => state.marks.get(account) ?? { mark: "" as Mark, note: "" };
