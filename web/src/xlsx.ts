// Reads the first sheet of an Excel file and turns it into CSV text.
// An .xlsx file is a zip of XML files. The browser can already unzip, so we need no extra package.
// Runs in a worker. It only ever reads text. It never runs formulas or macros.

const LIMIT = 400 * 1024 * 1024; // stop "zip bombs": tiny files that grow huge when opened

class ExcelProblem extends Error {}

function entries(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = bytes.length - 22;
  while (end >= 0 && end > bytes.length - 65_600 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0 || view.getUint32(end, true) !== 0x06054b50) throw new ExcelProblem("not a zip");
  const found = new Map<string, { start: number; size: number; full: number; method: number }>();
  let at = view.getUint32(end + 16, true);
  for (let i = view.getUint16(end + 10, true); i > 0; i--) {
    if (view.getUint32(at, true) !== 0x02014b50) throw new ExcelProblem("broken zip");
    const nameLength = view.getUint16(at + 28, true);
    const local = view.getUint32(at + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength));
    found.set(name.toLowerCase(), {
      start: local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true),
      size: view.getUint32(at + 20, true), full: view.getUint32(at + 24, true), method: view.getUint16(at + 10, true),
    });
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  return found;
}

const NAMES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const plain = (xml: string) =>
  xml.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (all, hex, dec, name) => {
    if (name) return NAMES[name] ?? all;
    const code = hex ? parseInt(hex, 16) : Number(dec);
    return code <= 0x10ffff ? String.fromCodePoint(code) : all;
  });
const texts = (xml: string) => {
  let all = "";
  // Leave out the small reading guides that some Asian-language files add (rPh).
  for (const m of xml.replace(/<rPh[\s\S]*?<\/rPh>/g, "").matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)) all += plain(m[1]!);
  return all;
};
const attribute = (tag: string, name: string) => new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(tag)?.[1];

/** Excel keeps a date as the number of days since the end of 1899. */
function dateText(value: number, from1904: boolean) {
  const ms = Math.round((value + (from1904 ? 1462 : 0) - 25569) * 86_400_000 / 1000) * 1000;
  return Number.isFinite(ms) && Math.abs(ms) < 8e15 ? new Date(ms).toISOString().slice(0, 19).replace("T", " ") : String(value);
}

function columnNumber(cell: string) {
  let n = 0;
  for (const letter of /^[A-Z]+/.exec(cell)?.[0] ?? "") n = n * 26 + letter.charCodeAt(0) - 64;
  return n - 1;
}

const csvCell = (text: string) => (/[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text);

export async function excelToCsv(bytes: Uint8Array): Promise<Uint8Array> {
  const files = entries(bytes);
  let opened = 0, seen = 0;
  const read = async (name: string) => {
    const file = files.get(name.toLowerCase());
    if (!file) return "";
    opened += file.full;
    if (opened > LIMIT) throw new ExcelProblem("too big");
    const part = bytes.subarray(file.start, file.start + file.size);
    if (file.method === 0) return new TextDecoder().decode(part);
    const reader = new Blob([part as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
    const decoder = new TextDecoder();
    let text = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return text + decoder.decode();
      seen += value.length;
      if (seen > LIMIT) throw new ExcelProblem("too big"); // the size written in the zip can lie
      text += decoder.decode(value, { stream: true });
    }
  };

  const book = await read("xl/workbook.xml");
  const firstSheet = /<(?:\w+:)?sheet\s[^>]*>/.exec(book)?.[0];
  if (!firstSheet) throw new ExcelProblem("no sheet");
  const from1904 = /date1904="(?:1|true)"/.test(book);
  const relation = attribute(firstSheet, "r:id") ?? attribute(firstSheet, "\\w+:id");
  const links = [...(await read("xl/_rels/workbook.xml.rels")).matchAll(/<Relationship\s[^>]*>/g)].map((m) => m[0]);
  const target = attribute(links.find((l) => attribute(l, "Id") === relation) ?? "", "Target") ?? "worksheets/sheet1.xml";
  const sheet = await read(target.startsWith("/") ? target.slice(1) : `xl/${target}`);

  const shared: string[] = [];
  for (const m of (await read("xl/sharedStrings.xml")).matchAll(/<si(?:\s[^>]*)?>([\s\S]*?)<\/si>|<si\s*\/>/g)) shared.push(texts(m[1] ?? ""));

  // Find out which cell styles show a date.
  const styles = await read("xl/styles.xml");
  const dateFormats = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 45, 46, 47]);
  for (const m of styles.matchAll(/<numFmt\s[^>]*>/g)) {
    const code = plain(attribute(m[0], "formatCode") ?? "").replace(/"[^"]*"|\[[^\]]*\]|\\./g, "");
    if (/[dy]|h.*m|m.*s/i.test(code)) dateFormats.add(Number(attribute(m[0], "numFmtId")));
  }
  const isDate = [...(/<cellXfs[\s\S]*?<\/cellXfs>/.exec(styles)?.[0] ?? "").matchAll(/<xf\s[^>]*>/g)]
    .map((m) => dateFormats.has(Number(attribute(m[0], "numFmtId"))));

  const lines: string[] = [];
  let written = 0;
  for (const row of sheet.matchAll(/<row(?:\s[^>]*)?>([\s\S]*?)<\/row>/g)) {
    const cells: string[] = [];
    for (const m of row[1]!.matchAll(/<c((?:\s[^>]*?)?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const [, tag = "", inside = ""] = m;
      const type = attribute(tag, "t");
      const raw = plain(/<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/.exec(inside)?.[1] ?? "");
      let text = type === "s" ? shared[Number(raw)] ?? "" : type === "inlineStr" ? texts(inside) : type === "e" ? "" : raw;
      if (!type || type === "n") {
        if (raw && isDate[Number(attribute(tag, "s") ?? -1)]) text = dateText(Number(raw), from1904);
        else if (/e/i.test(raw) && Number.isSafeInteger(Number(raw))) text = String(Number(raw)); // 1.2E9 is 1200000000
      }
      const place = columnNumber(attribute(tag, "r") ?? "");
      if (place > 16_384) continue;
      while (place >= 0 && cells.length < place) cells.push("");
      cells.push(text);
    }
    const line = cells.map(csvCell).join(",");
    written += line.length;
    if (written > LIMIT) throw new ExcelProblem("too big"); // a small sheet can hold huge gaps
    lines.push(line);
  }
  return new TextEncoder().encode(lines.join("\n") + "\n");
}
