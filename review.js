export const categories = [
  { key: "difficulty", title: "同一分部的難度", options: ["太淺", "適中", "太難", "未能判斷"] },
  { key: "tone", title: "問法及語氣似 DSE 嗎？", options: ["似", "部分似", "唔似", "未能判斷"] },
  { key: "marks", title: "難度與配分", options: ["分數太少", "合適", "分數太多"] },
  { key: "validity", title: "題目合理嗎？", options: ["合理", "有疑問", "不合理"] },
  { key: "issues", title: "需要改善的地方", multiple: true,
    options: ["提示太多", "漏條件", "題意有歧義", "圖表不清", "中英有出入", "答案或評分有問題"] },
];

const prefix = "maths-review:v1:" + location.pathname.replace(/index\.html$/, "") + ":";
const memory = new Map();
let storageAvailable = true;
export function reviews() {
  if (storageAvailable) {
    try {
      memory.clear();
      for (let index = 0; index < localStorage.length; index++) {
        const key = localStorage.key(index);
        if (!key?.startsWith(prefix)) continue;
        try {
          const record = JSON.parse(localStorage.getItem(key));
          if (record?.source?.practice_id && record.ratings) memory.set(key, record);
        } catch { /* A damaged entry should not hide other reviews. */ }
      }
    } catch { storageAvailable = false; }
  }
  return [...memory.values()];
}

function keyFor(source) {
  return prefix + [source.practice_id, source.question ?? "paper", source.part, source.language].join("|");
}

export function findReview(source) {
  const key = keyFor(source);
  if (storageAvailable) {
    try {
      const stored = localStorage.getItem(key);
      return stored ? JSON.parse(stored) : null;
    } catch { /* Use the session copy if device storage is unavailable. */ }
  }
  return memory.get(key) || null;
}

export function hasFeedback(review) {
  return Boolean(review?.comment.trim() || Object.values(review?.ratings || {}).some(
    value => Array.isArray(value) ? value.length > 0 : Boolean(value)
  ));
}

export function saveReview(record) {
  const key = keyFor(record.source);
  const keep = hasFeedback(record);
  if (keep) memory.set(key, record);
  else memory.delete(key);
  if (storageAvailable) {
    try {
      if (keep) localStorage.setItem(key, JSON.stringify(record));
      else localStorage.removeItem(key);
    } catch { storageAvailable = false; }
  }
  return storageAvailable;
}

export function linkTo(id, question = 1, language = "zh", part = "whole") {
  const hash = new URLSearchParams({ paper: id, q: String(question ?? "paper"), lang: language });
  if (part !== "whole") hash.set("part", part);
  return "#" + hash.toString();
}

export function sourceFor(paper, question, language, part) {
  const item = question?.[language];
  const base = new URL("data/" + paper.id + "/", document.baseURI);
  const pdf = new URL(language + ".pdf", base);
  if (item) pdf.hash = "page=" + item.page;
  return {
    paper: paper.title, practice_id: paper.id, question: question?.q ?? null, part, language,
    marks: question?.marks ?? paper.marks, pdf_name: paper.pdfNames[language],
    pdf_page: item?.page ?? null, pdf_url: pdf.href, source_file: paper.sourceFile,
    question_url: new URL(linkTo(paper.id, question?.q ?? "paper", language, part), document.baseURI).href,
    question_text: item?.stem ?? "", figure_url: item?.figure ? new URL(item.figure, base).href : null,
  };
}

export function partLabel(part) {
  return ({ whole: "整題", figure: "題圖", paper: "整份試卷" })[part] || "(" + part + ")";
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

function asText(record) {
  const s = record.source;
  return [
    s.paper + " · " + position(s) + " · " + (s.language === "zh" ? "中文版" : "英文版"),
    "來源 PDF　" + s.pdf_name + (s.pdf_page ? "，第 " + s.pdf_page + " 頁" : ""),
    "practice_id　" + s.practice_id,
    "出題檔　" + s.source_file,
    "題目連結　" + s.question_url, "原卷連結　" + s.pdf_url,
    ...(s.figure_url ? ["題圖連結　" + s.figure_url] : []),
    ...(s.question_text ? ["", "原題（全題 " + s.marks + " 分）", s.question_text] : []),
    "", ...ratingLines(record), ...(record.comment.trim() ? ["評語　" + record.comment.trim()] : []),
  ].join("\n");
}

export function exportReviews(records, format) {
  const sorted = [...records].sort((a, b) => a.source.paper.localeCompare(b.source.paper, "zh-HK") ||
    (a.source.question ?? Infinity) - (b.source.question ?? Infinity) ||
    a.source.language.localeCompare(b.source.language) || a.source.part.localeCompare(b.source.part));
  return format === "json" ? JSON.stringify({ schema_version: 1, reviews: sorted }, null, 2)
    : sorted.map(asText).join("\n\n────────────\n\n");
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
