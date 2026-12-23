// The legal pages on the web (privacy, terms, contact) read the same Markdown files the Android app ships
// (feature/support/impl/src/main/assets/legal/<document>/<language>.md), staged by .github/workflows/pages.yml.
// The subset is the app's (LegalMarkdownParser): a front matter, #, ## and ### headings, paragraphs joined across
// lines, "- " items, **bold** and [text](url). Only https: and mailto: targets become links. Pure: no DOM here.

// The app's 7 languages; Brazilian Portuguese is "pt", the file name the app reads (it drops the region).
export const LANGUAGES = ["en", "fr", "ar", "es", "de", "pt", "ja"];
export const FALLBACK_LANGUAGE = "en";
const RTL = new Set(["ar"]);
const LINK_SCHEMES = ["https://", "mailto:"];

/** The language to show: `?lang=` first, then the browser's languages, then English. */
export function pickLanguage(search, browserLanguages) {
  const asked = new URLSearchParams(search ?? "").get("lang");
  const candidates = [asked, ...(browserLanguages ?? [])].filter(Boolean);
  for (const tag of candidates) {
    const base = String(tag).toLowerCase().split("-")[0];
    if (LANGUAGES.includes(base)) return base;
  }
  return FALLBACK_LANGUAGE;
}

export function directionOf(language) {
  return RTL.has(language) ? "rtl" : "ltr";
}

/** Parses one document: `{ front: { document, version, updated, status }, blocks: [...] }`. Throws on a bad file. */
export function parse(markdown) {
  const lines = String(markdown).replace(/\r\n?/g, "\n").split("\n");
  if (lines[0] !== "---") throw new Error("The file must open with a front matter.");
  const end = lines.indexOf("---", 1);
  if (end < 0) throw new Error("The front matter is not closed.");
  const front = {};
  for (const line of lines.slice(1, end)) {
    const at = line.indexOf(":");
    if (at > 0) front[line.slice(0, at).trim()] = line.slice(at + 1).trim();
  }
  for (const key of ["document", "version", "updated", "status"]) {
    if (!front[key]) throw new Error(`The front matter needs '${key}'.`);
  }
  return { front, blocks: readBlocks(lines.slice(end + 1)) };
}

function readBlocks(lines) {
  const blocks = [];
  let paragraph = null;
  let bullet = null;
  const flush = () => {
    if (paragraph) blocks.push({ type: "paragraph", spans: spansOf(paragraph.join(" ")) });
    if (bullet) blocks.push({ type: "bullet", spans: spansOf(bullet.join(" ")) });
    paragraph = null;
    bullet = null;
  };
  for (const raw of lines) {
    const line = raw.trimEnd();
    const heading = /^(#{1,3}) (.+)$/.exec(line);
    if (line.trim() === "") {
      flush();
    } else if (heading) {
      flush();
      blocks.push({ type: "heading", level: heading[1].length, text: heading[2].trim() });
    } else if (line.startsWith("- ")) {
      flush();
      bullet = [line.slice(2).trim()];
    } else if (bullet && /^\s+/.test(raw)) {
      bullet.push(line.trim());
    } else {
      if (bullet) flush();
      (paragraph ??= []).push(line.trim());
    }
  }
  flush();
  return blocks;
}

/** Bold and links in a line; a bare https:// address becomes a link too, as the page is read in a browser. */
export function spansOf(text) {
  const spans = [];
  const pattern = /\*\*(.+?)\*\*|\[([^\]]+)\]\(([^)\s]+)\)|(https:\/\/[^\s)]+[^\s).,;:])/g;
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    if (match.index > last) spans.push({ type: "text", text: text.slice(last, match.index) });
    if (match[1] !== undefined) {
      spans.push({ type: "text", text: match[1], bold: true });
    } else if (match[2] !== undefined) {
      const url = match[3];
      spans.push(isSafe(url) ? { type: "link", text: match[2], url } : { type: "text", text: match[2] });
    } else {
      spans.push({ type: "link", text: match[4], url: match[4] });
    }
    last = match.index + match[0].length;
  }
  if (last < text.length) spans.push({ type: "text", text: text.slice(last) });
  return spans;
}

function isSafe(url) {
  return LINK_SCHEMES.some((scheme) => url.startsWith(scheme));
}
