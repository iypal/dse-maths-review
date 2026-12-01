export const categories = [
  { key: "difficulty", title: "同一分部的難度", shared: true, options: ["太淺", "適中", "太難", "未能判斷"] },
  { key: "tone", title: "問法及語氣似 DSE 嗎？", options: ["似", "部分似", "唔似", "未能判斷"] },
  { key: "marks", title: "難度與配分", shared: true, options: ["分數太少", "合適", "分數太多"] },
  { key: "validity", title: "題目合理嗎？", shared: true, options: ["合理", "有疑問", "不合理"] },
  { key: "issues", title: "需要改善的地方", multiple: true,
    options: ["提示太多", "漏條件", "題意有歧義", "圖表不清", "中英有出入", "答案或評分有問題"] },
];

const path = location.pathname.replace(/index\.html$/, "");
const previousPrefix = "maths-review:v1:" + path + ":";
const prefix = "maths-review:v2:" + path + ":";
const preferenceKey = "maths-review:language:" + path;
const entries = new Map();
const common = new Set([...categories.filter(c => c.shared).map(c => c.key), "overall"]);
let storageAvailable = true;
let preferred = "en";
const validLang = value => value === "zh" || value === "en";
const scopeKey = s => [s.practice_id, s.question ?? "paper", s.part].join("|");
const languageKey = s => scopeKey(s) + "|" + s.language;

function readEntry(key, value) {
  if (!key || !(key.startsWith(previousPrefix) || key.startsWith(prefix))) return;
  entries.delete(key);
  if (!value) return;
  try {
    const item = JSON.parse(value);
    if (item?.source?.practice_id && validLang(item.source.language)) entries.set(key, item);
  } catch { /* A damaged entry does not prevent access to the other drafts. */ }
}

function readDevice() {
  try {
    const lang = localStorage.getItem(preferenceKey);
    preferred = validLang(lang) ? lang : "en";
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      readEntry(key, localStorage.getItem(key));
    }
  } catch { storageAvailable = false; }
}
readDevice();
window.addEventListener("storage", event => {
  if (!event.key) {
    entries.clear();
    readDevice();
  } else if (event.key === preferenceKey) preferred = validLang(event.newValue) ? event.newValue : "en";
  else readEntry(event.key, event.newValue);
});

export function preferredLanguage() { return preferred; }
export function rememberLanguage(lang) {
  if (!validLang(lang)) return;
  preferred = lang;
  try { localStorage.setItem(preferenceKey, lang); } catch { /* Keep the choice for this visit. */ }
}
export function savedOnDevice() { return storageAvailable; }
export function uniqueQuestions(records) {
  return new Set(records.filter(r => r.source.question != null).map(r => r.source.practice_id + "/" + r.source.question)).size;
}
export function atPosition(records, s) {
  return records.filter(r => scopeKey(r.source) === scopeKey(s));
}

// Keep each v1 language snapshot intact. Independent per-field edits allow two tabs
// to change, for example, the Chinese wording and a shared mark without overwriting each other.
export function setField(source, field, value) {
  const shared = common.has(field);
  const key = prefix + [scopeKey(source), shared ? "both" : source.language, field].join("|");
  const hasValue = Boolean(Array.isArray(value) ? value.length : typeof value === "string" && value.trim());
  const shadowsOld = [...entries].some(([k, r]) => k.startsWith(previousPrefix) &&
    scopeKey(r.source) === scopeKey(source) && (shared || r.source.language === source.language) &&
    (field === "comment" ? r.comment : r.ratings?.[field])?.length);
  const overlay = hasValue || shadowsOld ? { source, field, value: hasValue ? value : null } : null;
  if (overlay) entries.set(key, overlay);
  else entries.delete(key);
  try {
    if (overlay) localStorage.setItem(key, JSON.stringify(overlay));
    else localStorage.removeItem(key);
  } catch { storageAvailable = false; }
}

export function reviews() {
  const records = new Map();
  for (const [key, original] of entries) {
    if (!key.startsWith(previousPrefix)) continue;
    const { source, ratings, comment } = original;
    records.set(languageKey(source), { source, ratings: { ...ratings }, comment: comment || "" });
  }
  for (const [key, edit] of entries) {
    if (!key.startsWith(prefix)) continue;
    const { source, field, value } = edit;
    const id = languageKey(source);
    if (!records.has(id)) records.set(id, { source, ratings: {}, comment: "" });
    const record = records.get(id);
    if (field === "comment") record.comment = value || "";
    else if (field === "overall") record.overall = value;
    else {
      if (common.has(field)) {
        for (const r of records.values()) {
          if (scopeKey(r.source) === scopeKey(source)) delete r.ratings[field];
        }
      }
      if (value?.length) record.ratings[field] = value;
      else delete record.ratings[field];
    }
  }
  return [...records.values()].filter(r => r.overall || r.comment.trim() || Object.values(r.ratings).some(v => v?.length));
}

export function sharedValues(records, field) {
  return [...new Set(records.map(r => r.ratings[field]).filter(Boolean))];
}

export function linkTo(id, question = 1, language = preferred, part = "whole", noteLang) {
  const hash = new URLSearchParams({ paper: id, q: String(question ?? "paper"), lang: language });
  if (part !== "whole") hash.set("part", part);
  if (validLang(noteLang)) hash.set("note", noteLang);
  return "#" + hash.toString();
}

export function sourceFor(paper, question, language, part) {
  const item = question?.[language];
  const base = new URL("data/" + paper.id + "/", document.baseURI);
  const pdf = new URL(language + ".pdf", base);
  const page = item?.partPages?.[part] ?? item?.page ?? null;
  if (page !== null) pdf.hash = "page=" + page;
  return {
    paper: paper.title, display_title: paper.displayTitle || paper.title, practice_id: paper.id,
    question: question?.q ?? null, part, part_label: partLabel(part), language,
    marks: question?.marks ?? paper.marks, pdf_name: paper.pdfNames[language],
    pdf_page: page, pdf_url: pdf.href, source_file: paper.sourceFile,
    question_url: new URL(linkTo(paper.id, question?.q ?? "paper", language, part), document.baseURI).href,
    question_text: item?.stem ?? "", figure_url: item?.figure ? new URL(item.figure, base).href : null,
  };
}

export function partLabel(part) {
  return ({ whole: "整題", figure: "題圖", paper: "整份試卷" })[part] ||
    part.split(".").map(level => "(" + level + ")").join("");
}

export function position(source) {
  if (source.question === null) return "整份試卷";
  return "Q" + String(source.question).padStart(2, "0") +
    (source.part === "whole" ? "" : source.part === "figure" ? " 題圖" : partLabel(source.part));
}

export function ratingLines(record) {
  return categories.filter(c => record.ratings[c.key]?.length).map(c => {
    const value = record.ratings[c.key];
    return c.title + "　" + (Array.isArray(value) ? value.join("、") : value);
  });
}

export function exportReviews(records) {
  const sorted = [...records].sort((a, b) => a.source.paper.localeCompare(b.source.paper, "zh-HK") ||
    (a.source.question ?? Infinity) - (b.source.question ?? Infinity) ||
    a.source.language.localeCompare(b.source.language) || a.source.part.localeCompare(b.source.part));
  return JSON.stringify({ schema_version: 2, question_count: uniqueQuestions(sorted),
    shared_rating_fields: ["difficulty", "marks", "validity"], reviews: sorted }, null, 2);
}

export async function copyValue(value) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch { /* Some mobile browsers use the selection-based clipboard API. */ }
  const helper = document.createElement("textarea");
  helper.value = value;
  helper.style.cssText = "position:fixed;top:0;left:-9999px";
  document.body.append(helper);
  helper.select();
  let copied = false;
  try { copied = document.execCommand("copy"); } catch { /* Show manual selection. */ }
  helper.remove();
  if (!copied) {
    const dialog = document.querySelector("#manual-copy");
    const field = dialog.querySelector("textarea");
    field.value = value;
    dialog.showModal();
    field.focus();
    field.select();
  }
  return copied;
}
