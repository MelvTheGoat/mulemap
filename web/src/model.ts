// Runs the trained model. The model is a list of small decision trees, made by LightGBM and saved as numbers.
// Each tree asks questions such as "did the sender get money in the last day?" and ends at a number.
// The numbers from all trees are added up.

export interface Trees {
  features: string[];
  roots: number[];      // where each tree starts
  feature: number[];    // which number to look at, or -1 at the end of a branch
  limit: number[];      // the question: is the number at or below this? At the end of a branch: the value to add
  left: number[];       // where to go if yes (the "no" side is always the next one after it)
  emptyLeft: number[];  // 1 if a missing number goes to the "yes" side
}
export interface ScoreJob { trees: Trees; columns: Float32Array[]; rows: number }

export function runModel({ trees, columns, rows }: ScoreJob): Float64Array {
  const feature = Int32Array.from(trees.feature), left = Int32Array.from(trees.left);
  const limit = Float64Array.from(trees.limit), emptyLeft = Uint8Array.from(trees.emptyLeft);
  const result = new Float64Array(rows);
  for (const root of trees.roots) {
    for (let row = 0; row < rows; row++) {
      let at = root;
      while (feature[at]! >= 0) {
        const value = columns[feature[at]!]![row]!;
        const yes = value !== value ? emptyLeft[at] === 1 : value <= limit[at]!;
        at = yes ? left[at]! : left[at]! + 1;
      }
      result[row]! += limit[at]!;
    }
  }
  return result;
}
