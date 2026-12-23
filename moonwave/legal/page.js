// The DOM side of the legal pages: picks the language, loads ../legal-text/<document>/<language>.md and renders it
// with textContent only (never innerHTML), so nothing in a file can run as markup.
import { directionOf, LANGUAGES, parse, pickLanguage } from "./legal.js";

const NAMES = {
  en: "English",
  fr: "Français",
  ar: "العربية",
  es: "Español",
  de: "Deutsch",
  pt: "Português (Brasil)",
  ja: "日本語",
};
const FAILED = {
  en: "This page could not be loaded. Write to support@zestamina.com.",
  fr: "Cette page n’a pas pu être chargée. Écrivez à support@zestamina.com.",
  ar: "تعذّر تحميل هذه الصفحة. راسلنا على support@zestamina.com.",
  es: "No se pudo cargar esta página. Escríbenos a support@zestamina.com.",
  de: "Diese Seite konnte nicht geladen werden. Schreib uns an support@zestamina.com.",
  pt: "Não foi possível carregar esta página. Escreva para support@zestamina.com.",
  ja: "このページを読み込めませんでした。support@zestamina.com までご連絡ください。",
};

const documentName = document.body.dataset.document;
const content = document.getElementById("content");
const select = document.getElementById("lang");

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function appendSpans(parent, spans) {
  for (const span of spans) {
    if (span.type === "link") {
      const link = element("a", span.text);
      link.href = span.url;
      if (span.url.startsWith("https://")) link.rel = "noopener";
      parent.append(link);
    } else {
      parent.append(span.bold ? element("strong", span.text) : document.createTextNode(span.text));
    }
  }
}

function render(parsed) {
  content.replaceChildren();
  let list = null;
  for (const block of parsed.blocks) {
    if (block.type === "bullet") {
      list ??= content.appendChild(element("ul"));
      const item = element("li");
      appendSpans(item, block.spans);
      list.append(item);
      continue;
    }
    list = null;
    if (block.type === "heading") {
      content.append(element(`h${block.level}`, block.text));
      if (block.level === 1) document.title = `${block.text} · Moonwave`;
    } else {
      const paragraph = element("p");
      appendSpans(paragraph, block.spans);
      content.append(paragraph);
    }
  }
  const updated = element("p", `${parsed.front.version} · ${parsed.front.updated}`, "updated");
  updated.dir = "ltr";
  content.append(updated);
}

async function show(language) {
  document.documentElement.lang = language;
  document.documentElement.dir = directionOf(language);
  select.value = language;
  try {
    const response = await fetch(`../legal-text/${documentName}/${language}.md`, { cache: "no-cache" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    render(parse(await response.text()));
  } catch {
    content.replaceChildren(element("p", FAILED[language], "status is-error"));
  }
}

for (const language of LANGUAGES) {
  const option = element("option", NAMES[language]);
  option.value = language;
  select.append(option);
}
select.addEventListener("change", () => {
  const url = new URL(location.href);
  url.searchParams.set("lang", select.value);
  history.replaceState(null, "", url);
  show(select.value);
});

show(pickLanguage(location.search, navigator.languages));
