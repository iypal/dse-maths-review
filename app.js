import {
  categories, copyValue, exportReviews, findReview, hasFeedback, linkTo, partLabel,
  position, ratingLines, reviews, saveReview, sourceFor,
} from "./review.js";

const main = document.querySelector("#main");
const papers = new Map();
let catalog = [];
let active = null;
let renderedRoute = 0;
let copyFormat = "text";
let toastTimer;

const pad = value => String(value).padStart(2, "0");
const esc = value => String(value ?? "").replace(/[&<>"']/g, c => (
  { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
));
const check = (yes, attr = "selected") => yes ? " " + attr : "";
const fileURL = (id, file) => "data/" + id + "/" + file;
const arrow = '<span class="arrow" aria-hidden="true">↗</span>';

async function loadJSON(path) {
  const response = await fetch(path);
  if (!response.ok) throw Error("無法取得試卷資料");
  return response.json();
}

async function loadPaper(id) {
  if (!papers.has(id)) papers.set(id, await loadJSON(fileURL(id, "paper.json")));
  return papers.get(id);
}

function notify(text) {
  const notice = document.querySelector("#notice");
  notice.textContent = text;
  notice.classList.add("visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => notice.classList.remove("visible"), 2600);
}

function updateCounter() {
  document.querySelector("#draft-count").textContent = reviews().length;
}

function formatSelect() {
  return `<label class="format-label">複製格式
    <select class="format"><option value="text"${check(copyFormat === "text")}>文字</option><option value="json"${check(copyFormat === "json")}>JSON</option></select>
  </label>`;
}

function home() {
  const featured = catalog[0];
  const figureLink = linkTo(featured.id, featured.coverQuestion);
  const total = catalog.reduce((count, paper) => count + paper.count, 0);
  const tiles = catalog.map((p, index) => `
    <a class="volume tint-${index}" href="${linkTo(p.id)}">
      <div class="volume-art"><img src="${fileURL(p.id, p.cover)}" alt="" loading="lazy"></div>
      <div><div class="english" lang="en">${esc(p.english)}</div><h3>${esc(p.title)}</h3>
        <div class="statline">${p.count} 題 <i></i> ${p.marks} 分</div></div>${arrow}
    </a>`).join("");
  main.innerHTML = `<div class="wrap home">
    <section class="hero">
      <div class="hero-copy"><div class="subject"><span></span>香港中學文憑試 · 數學必修部分</div>
        <h1>DSE 數學<span>試閱室</span></h1>
        <p>逐題試做，把你的評語連同原題交給出題者。</p>
        <a class="button primary" href="${linkTo(featured.id)}">開始試閱模擬卷 <b aria-hidden="true">→</b></a>
      </div>
      <a class="featured" href="${figureLink}" aria-label="試閱模擬卷第 ${featured.coverQuestion} 題">
        <div class="feature-heading"><span>模擬卷題圖</span><span class="mono">Q${pad(featured.coverQuestion)}</span></div>
        <div class="feature-plot"><img src="${fileURL(featured.id, featured.cover)}" alt="模擬卷第八題的四邊形及兩條對角線"></div>
        <div class="feature-foot"><span>相似三角形</span><span>試閱這題 ↗</span></div>
      </a>
    </section>
    <section class="library" aria-labelledby="library-title">
      <div class="section-head"><h2 id="library-title">試卷目錄</h2><p>${catalog.length} 份試卷 <i></i> ${total} 題 <i></i> 中英雙語</p></div>
      <div class="volume-grid">${tiles}</div>
    </section>
  </div>`;
}

function splitStem(stem, parts) {
  // Only the first sequential occurrence introduces a part. Later references stay in the sentence.
  let cursor = 0;
  const starts = [];
  for (const part of parts) {
    const match = new RegExp("(?:^|\\s)\\(" + part + "\\)(?=\\s)").exec(stem.slice(cursor));
    if (!match) continue;
    const start = cursor + match.index + (match[0][0] === "(" ? 0 : 1);
    starts.push({ part, start });
    cursor = start + part.length + 2;
  }
  const lead = stem.slice(0, starts[0]?.start ?? stem.length).trim();
  return (lead ? `<p class="stem-lead">${esc(lead)}</p>` : "") +
    starts.map(({ part, start }, index) => `
      <div class="subquestion${active.part === part ? " targeted" : ""}">
        <span>(${part})</span><p>${esc(stem.slice(start + part.length + 2, starts[index + 1]?.start ?? stem.length).trim())}</p>
      </div>`).join("");
}

function formMarkup() {
  const { question, part, source } = active;
  const record = findReview(source);
  const scopes = question ? ["whole", ...question.parts, ...(source.figure_url ? ["figure"] : [])] : ["paper"];
  const fields = question ? categories.map(c => `<fieldset><legend>${esc(c.title)}${c.multiple ? ' <small>可複選</small>' : ""}</legend>
    <div class="chips">${c.options.map(option => {
      const current = record?.ratings[c.key];
      const selected = c.multiple ? current?.includes(option) : current === option;
      return `<button type="button" class="chip" data-field="${c.key}" data-value="${esc(option)}" aria-pressed="${!!selected}">${esc(option)}</button>`;
    }).join("")}</div></fieldset>`).join("") : "";
  return `<aside class="review-panel" aria-label="評語編輯">
    <div class="review-heading"><h2>${question ? "逐題評語" : "全卷評語"}</h2><span id="save-state"></span></div>
    ${question ? `<label class="scope">評閱位置<select id="scope">${scopes.map(s =>
      `<option value="${s}"${check(s === part)}>${esc(partLabel(s))}</option>`).join("")}</select></label>` : ""}
    ${fields}
    <label class="note-label" for="note">${question ? "你的評語" : "整份試卷的觀察"}</label>
    <textarea id="note" rows="3" placeholder="${question ? "哪一句或哪一步令你這樣想？" : "題序、考法或整體難度有甚麼可以改善？"}">${esc(record?.comment || "")}</textarea>
    <div class="form-actions">${formatSelect()}<button class="button primary" id="copy-current" data-action="copy-current">${question ? "複製本題評語" : "複製全卷評語"}</button></div>
    <p class="local-note">評語儲存在此裝置。複製後可傳給出題者。</p>
  </aside>`;
}

function paperScreen() {
  const { paper, question, language, source } = active;
  const number = question?.q ?? "paper";
  const item = question?.[language];
  const nav = (q, lang = language) => linkTo(paper.id, q, lang, q === "paper" ? "paper" : "whole");
  const paperEnd = nav("paper");
  const done = new Set(reviews().filter(r => r.source.practice_id === paper.id).map(r => r.source.question));
  const numbered = paper.questions.map(q => `<a class="qid${q.q === number ? " current" : ""}${done.has(q.q) ? " done" : ""}" href="${nav(q.q)}" aria-label="第 ${q.q} 題${done.has(q.q) ? "，已有評語" : ""}"${q.q === number ? ' aria-current="page"' : ""}>${pad(q.q)}</a>`).join("");
  const prev = question && number > 1 ? nav(number - 1) : question ? null : nav(paper.count);
  const next = question ? (number < paper.count ? nav(number + 1) : paperEnd) : null;
  const nextText = number === paper.count ? "全卷評語 →" : "下一題 →";
  const figure = source.figure_url ? `<figure class="question-figure">
    <a href="${esc(source.figure_url)}" target="_blank" rel="noopener"><img src="${esc(source.figure_url)}" alt="${esc(paper.title)}第 ${number} 題題圖，開啟可放大"></a>
    <figcaption><a href="${esc(source.figure_url)}" target="_blank" rel="noopener">放大題圖 ↗</a></figcaption></figure>` : "";
  main.innerHTML = `<div class="wrap reader">
    <div class="crumb"><a href="#">試卷目錄</a><span>/</span>${esc(paper.title)}</div>
    <div class="reader-title"><div><div class="english" lang="en">${esc(paper.english)}</div><h1>${esc(paper.title)}</h1></div>
      <div class="lang-switch" aria-label="題目語言">${["zh","en"].map(lang => `<a class="${lang === language ? "on" : ""}" href="${linkTo(paper.id, number, lang, active.part)}"${lang===language ? ' aria-current="true"' : ""}>${lang === "zh" ? "中文" : "English"}</a>`).join("")}</div></div>
    <div class="reader-columns"><div class="question-column">
      <section class="question-sheet">
        <div class="sheet-title"><h2>${question ? `<span class="mono">Q${pad(number)}</span>` : "全卷回顧"}</h2><span class="mark">${question ? question.marks + " 分" : paper.count + " 題 · " + paper.marks + " 分"}</span></div>
        ${question ? `<div class="stem" lang="${language === "zh" ? "zh-Hant-HK" : "en"}">${splitStem(item.stem, question.parts)}</div>${figure}` :
          '<p class="overall-copy">可以在這裡寫下對題序、課題分布或整體配分的意見，並複製這份試卷的全部評語。</p>'}
        <div class="sheet-source"><a href="${esc(source.pdf_url)}" target="_blank" rel="noopener">查看原卷${item ? " · 第 " + item.page + " 頁" : ""} ↗</a>
          <button class="link-button" data-action="share">複製${question ? "題目" : "試卷"}連結</button></div>
      </section>
      <div class="turn-page">${prev ? `<a href="${prev}">← 上一題</a>` : "<span></span>"}
        <span>${question ? number + " / " + paper.count : "全卷"}</span>${next ? `<a href="${next}">${nextText}</a>` : "<span></span>"}</div>
      <section class="question-index"><h2>題號</h2><div class="index-grid">${numbered}</div>
        <div class="index-footer"><a href="${paperEnd}">全卷評語 →</a><button class="link-button" data-action="copy-paper" id="copy-paper">複製這份卷的評語</button></div>
      </section>
    </div>${formMarkup()}</div></div>`;
  refreshForm();
}

function refreshForm(available = true) {
  updateCounter();
  const record = findReview(active.source);
  const selected = hasFeedback(record);
  document.querySelector("#copy-current").disabled = !selected;
  document.querySelector("#save-state").textContent = !available ? "此分頁暫存" : selected ? "已儲存在此裝置" : "";
  const paperReviews = reviews().filter(r => r.source.practice_id === active.paper.id);
  const button = document.querySelector("#copy-paper");
  button.disabled = !paperReviews.length;
  button.textContent = "複製這份卷的評語（" + paperReviews.length + "）";
  if (active.question) document.querySelector(".qid.current")?.classList.toggle("done",
    paperReviews.some(r => r.source.question === active.question.q));
}

function writeForm(field, value) {
  const record = findReview(active.source) || { source: active.source, ratings: {}, comment: "" };
  record.comment = document.querySelector("#note").value;
  if (field) {
    const category = categories.find(c => c.key === field);
    const old = record.ratings[field];
    if (category.multiple) {
      const values = new Set(old || []);
      if (values.has(value)) values.delete(value);
      else values.add(value);
      record.ratings[field] = category.options.filter(o => values.has(o));
    } else record.ratings[field] = old === value ? "" : value;
    for (const chip of main.querySelectorAll('[data-field="' + field + '"]')) {
      const current = record.ratings[field];
      chip.setAttribute("aria-pressed", category.multiple ? current.includes(chip.dataset.value) : current === chip.dataset.value);
    }
  }
  const available = saveReview(record);
  refreshForm(available);
}

function savedScreen() {
  const all = reviews();
  main.innerHTML = `<div class="wrap saved"><div class="crumb"><a href="#">試卷目錄</a><span>/</span>我的評語</div>
    <div class="section-head"><div><h1>我的評語</h1><p>此裝置共儲存 ${all.length} 則評語</p></div>
      ${all.length ? `<div class="saved-tools">${formatSelect()}<button class="button primary" data-action="copy-all">複製全部評語</button></div>` : ""}</div>
    ${all.length ? `<div class="saved-list">${all.map(r => {
      const s = r.source;
      return `<a class="saved-row" href="${linkTo(s.practice_id, s.question ?? "paper", s.language, s.part)}">
        <div><span class="english">${s.language === "zh" ? "中文版" : "English"} · ${esc(position(s))}</span><h2>${esc(s.paper)}</h2>
        <p>${esc(r.comment || ratingLines(r).join(" · "))}</p></div>${arrow}</a>`;
    }).join("")}</div>` : '<div class="empty"><h2>還未有評語</h2><p>試閱時選一個標記或寫下意見，便會儲存在這裡。</p><a href="#" class="button primary">選擇試卷 →</a></div>'}
  </div>`;
}

async function render(keepScroll = false) {
  const ticket = ++renderedRoute;
  const hash = location.hash.slice(1);
  const params = new URLSearchParams(hash);
  const id = params.get("paper");
  const previous = active;
  try {
    document.querySelector("#nav-home").ariaCurrent = !id && hash !== "reviews" ? "page" : null;
    document.querySelector("#nav-reviews").ariaCurrent = hash === "reviews" ? "page" : null;
    if (id) {
      if (!/^[a-f0-9]{64}$/.test(id)) throw Error("找不到這個試卷版本");
      const paper = await loadPaper(id);
      if (ticket !== renderedRoute) return;
      const value = params.get("q") || "1";
      const question = value === "paper" ? null : paper.questions.find(q => String(q.q) === value);
      if (question === undefined) throw Error("找不到這個題號");
      const language = params.get("lang") === "en" ? "en" : "zh";
      const desiredPart = params.get("part");
      const options = question ? [...question.parts, ...(question[language].figure ? ["figure"] : [])] : [];
      const part = question ? options.includes(desiredPart) ? desiredPart : "whole" : "paper";
      keepScroll ||= previous?.paper.id === id && previous?.question?.q === question?.q;
      active = { paper, question, language, part, source: sourceFor(paper, question, language, part) };
      paperScreen();
      document.title = paper.title + " · " + position(active.source) + "｜數學試閱室";
    } else {
      active = null;
      if (hash === "reviews") savedScreen();
      else home();
      document.title = hash === "reviews" ? "我的評語｜數學試閱室" : "DSE 數學試閱室";
    }
    updateCounter();
    if (!keepScroll) window.scrollTo(0, 0);
  } catch {
    if (ticket === renderedRoute) {
      active = null;
      main.innerHTML = '<div class="wrap empty"><h1>未能開啟這份試卷</h1><p>請確認連結或重新整理頁面。</p><a class="button primary" href="#">回試卷目錄</a></div>';
    }
  }
}

main.addEventListener("click", async event => {
  const chip = event.target.closest("[data-field]");
  if (chip && active) { writeForm(chip.dataset.field, chip.dataset.value); return; }
  const button = event.target.closest("[data-action]");
  if (!button) return;
  const action = button.dataset.action;
  if (action === "share") {
    if (await copyValue(active.source.question_url)) notify("已複製連結");
    return;
  }
  let records = reviews();
  if (action === "copy-current") records = [findReview(active.source)].filter(Boolean);
  if (action === "copy-paper") records = records.filter(r => r.source.practice_id === active.paper.id);
  if (records.length && await copyValue(exportReviews(records, copyFormat))) notify("已複製 " + records.length + " 則評語");
});

main.addEventListener("input", event => {
  if (event.target.id === "note" && active) writeForm();
});
main.addEventListener("change", event => {
  if (event.target.matches(".format")) copyFormat = event.target.value;
  if (event.target.id === "scope") location.hash = linkTo(active.paper.id, active.question.q, active.language, event.target.value);
});
window.addEventListener("hashchange", () => render());
window.addEventListener("storage", () => {
  if (active && document.activeElement?.id === "note") updateCounter();
  else render(true);
});
document.querySelector(".skip").addEventListener("click", e => { e.preventDefault(); main.focus(); });
try {
  catalog = await loadJSON("data/catalog.json");
  await render();
} catch {
  main.innerHTML = '<div class="wrap empty"><h1>試卷暫時未能載入</h1><p>請重新整理頁面再試。</p></div>';
}
