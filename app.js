import {
  atPosition, categories, copyValue, exportReviews, linkTo, partLabel, position,
  preferredLanguage, ratingLines, rememberLanguage, reviews, savedOnDevice,
  setField, sharedValues, sourceFor, uniqueQuestions,
} from "./review.js?v=3";

const main = document.querySelector("#main");
const viewer = document.querySelector("#viewer");
const papers = new Map();
const openFolders = new Set();
const languages = ["en", "zh"];
const label = lang => lang === "zh" ? "中文" : "英文";
const titleOf = paper => paper.displayTitle || paper.title;
const pad = value => String(value).padStart(2, "0");
const esc = value => String(value ?? "").replace(/[&<>"']/g, c => (
  { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
));
const selected = yes => yes ? " selected" : "";
const fileURL = (id, file) => "data/" + id + "/" + file;
const mathHTML = value => esc(value).replace(/\^(\d+)/g, "<sup>$1</sup>");
const folderLink = id => "#reviews=" + encodeURIComponent(id);
const arrow = '<span class="arrow" aria-hidden="true">↗</span>';
const featureKey = "maths-review:featured:" + location.pathname.replace(/index\.html$/, "");
let featureHistory = [];
let homeFeature;
let catalog = [];
let active = null;
let routeTicket = 0;
let toastTimer;
let previewPage = 1;

async function loadJSON(path, version = 2) {
  const response = await fetch(path + "?v=" + version);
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
  toastTimer = setTimeout(() => notice.classList.remove("visible"), 4400);
}
function progress(records, id) {
  const items = records.filter(r => r.source.practice_id === id);
  return { items, done: new Set(items.map(r => r.source.question).filter(n => n != null)) };
}
function progressText(done, total) {
  if (!done.size) return "未開始";
  if (total && done.size === total) return "已完成 ✓";
  return total ? "已評 " + done.size + "/" + total + " 題" : "已評 " + done.size + " 題";
}
function resume(paper, done) {
  return paper.numbers.find(n => !done.has(n)) ?? "paper";
}
function resumeText(done, next) {
  if (next === "paper") return "查看全卷總評";
  return done.size ? "繼續評 Q" + pad(next) : "開始試閱";
}
function nextFeature() {
  const pool = catalog.flatMap(paper => (paper.featured || []).map(figure => ({
    ...figure, paper, key: paper.id+"/"+figure.q,
  })));
  if (!pool.length) return null;
  try {
    const saved = JSON.parse(localStorage.getItem(featureKey));
    if (Array.isArray(saved)) featureHistory = saved.filter(key => pool.some(f => f.key === key));
  } catch { /* Rotation still works during this visit when device storage is unavailable. */ }
  const previous = featureHistory[featureHistory.length-1] || catalog[0].id+"/"+catalog[0].coverQuestion;
  let choices = pool.filter(f => !featureHistory.includes(f.key));
  if (!choices.length) {
    featureHistory = [];
    choices = pool;
  }
  if (choices.length > 1) choices = choices.filter(f => f.key !== previous);
  const next = choices[Math.floor(Math.random()*choices.length)];
  featureHistory.push(next.key);
  try { localStorage.setItem(featureKey,JSON.stringify(featureHistory)); } catch { /* Keep the in-memory history. */ }
  return next;
}
function featureCard(feature) {
  if (!feature) return "";
  const {paper,q,topic,description} = feature;
  const language = preferredLanguage();
  return `<a class="featured" href="${linkTo(paper.id,q,language)}" aria-label="試閱${esc(titleOf(paper))}第 ${q} 題 · ${esc(topic)}">
    <div class="feature-heading"><span>${esc(titleOf(paper))}</span><span class="mono">Q${pad(q)}</span></div>
    <div class="feature-plot"><img src="${fileURL(paper.id,feature[language])}" alt="${esc(description)}"></div>
    <div class="feature-foot"><span>${esc(topic)}</span><span>試閱這題 ↗</span></div></a>`;
}
function home(entering) {
  const all = reviews();
  if (entering || !homeFeature) homeFeature = nextFeature();
  const starter = catalog[0];
  const starterDone = progress(all, starter.id).done;
  const first = resume(starter, starterDone);
  const tiles = catalog.map((p, index) => {
    const { done } = progress(all, p.id);
    const next = resume(p, done);
    return `<a class="volume tint-${index}" href="${linkTo(p.id, next)}">
      <div class="volume-art"><img src="${fileURL(p.id, p.cover)}" alt="" loading="lazy"></div>
      <div><div class="english" lang="en">${esc(p.english)}</div><h3>${esc(titleOf(p))}</h3>
        <div class="statline">${p.count} 題 · ${p.marks} 分 · 試閱約 ${p.count}–${p.count*2} 分鐘</div>
        <div class="card-progress"><span>${progressText(done,p.count)}</span>${esc(resumeText(done,next))} →</div>
      </div>${arrow}</a>`;
  }).join("");
  main.innerHTML = `<div class="wrap home"><section class="hero">
    <div class="hero-copy"><div class="subject"><span></span>香港中學文憑試 · 數學必修部分</div>
      <h1>DSE 數學<span>試閱室</span></h1><p>逐題審閱，把評語連同原題交給出題者。</p>
      <a class="button primary" href="${linkTo(starter.id,first)}">${starterDone.size ? esc(resumeText(starterDone,first)) : "先試閱模擬卷"} <b aria-hidden="true">→</b></a>
    </div>
    ${featureCard(homeFeature)}</section>
    <section class="library" aria-labelledby="library-title"><div class="section-head"><h2 id="library-title">試卷目錄</h2>
      <p>${catalog.length} 份試卷 · ${catalog.reduce((sum,p)=>sum+p.count,0)} 題 · 中英雙語</p></div>
      <div class="volume-grid">${tiles}</div><p class="time-note">試閱時間按每題約 1–2 分鐘估算，可隨時接續。</p></section></div>`;
}

function leadHTML(lead, table) {
  if (!table) return lead ? `<p class="stem-lead">${mathHTML(lead)}</p>` : "";
  // The student packet includes a plain-text copy of the table for feedback exports.
  const intro = lead.split("\n").slice(0, -(table.rows.length + 1)).join("\n");
  const rows = table.rows.map(([stem, leaves]) => `<tr><th scope="row">${esc(stem)}</th>
    <td>${esc(Array.isArray(leaves) ? leaves.join("　") : leaves)}</td></tr>`).join("");
  return `<p class="stem-lead">${esc(intro)}</p><table class="stem-table">
    <thead><tr>${table.headers.map(h => `<th scope="col">${esc(h)}</th>`).join("")}</tr></thead>
    <tbody>${rows}</tbody></table>`;
}
function splitStem(item, parts) {
  const {stem, table} = item;
  let cursor = 0;
  const starts = [];
  for (const part of parts) {
    const token = partLabel(part);
    const pattern = token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const match = new RegExp("(?:^|\\s)" + pattern + "(?=\\s)").exec(stem.slice(cursor));
    if (!match) continue;
    const start = cursor + match.index + (match[0][0] === "(" ? 0 : 1);
    cursor = start + token.length;
    starts.push({part, token, start, body: cursor});
  }
  const lead = stem.slice(0,starts[0]?.start ?? stem.length).trim();
  return leadHTML(lead, table) + starts.map(({part, token, body}, i) =>
    `<div class="subquestion${active.part === part ? " targeted" : ""}"><span>${esc(token)}</span>
      <p>${mathHTML(stem.slice(body, starts[i+1]?.start ?? stem.length).trim())}</p></div>`).join("");
}
function downloadLink(paper, key, title) {
  const file = paper.downloads?.[key];
  return file ? `<a class="link-button" href="${esc(fileURL(paper.id,file))}" download="${esc(paper.title + " - " + title + ".pdf")}">下載${esc(title)} PDF</a>` : "";
}
function marking(item, lang, paper) {
  if (!item.rubric?.length) return "";
  return `<details class="marking"><summary>查看參考答案與評分</summary>
    <div class="marking-body" lang="${lang === "en" ? "en" : "zh-Hant-HK"}">
      <h3>${lang === "en" ? "Reference solution" : "參考解答"}</h3><p class="solution">${esc(item.solution)}</p>
      <h3>${lang === "en" ? "Marking scheme" : "評分步驟"}</h3>
      <ol>${item.rubric.map(s=>`<li><b>${s.marks}${esc(s.kind)}</b><span>${s.part && s.part !== "whole" ? esc(partLabel(s.part))+" " : ""}${esc(s.text)}</span></li>`).join("")}</ol>
      <p class="grading-key">${lang === "en" ? "M · Method　 A · Accuracy" : "M · 方法分　 A · 答案分"}</p>
      ${downloadLink(paper, "marking", "雙語評分參考")}
    </div></details>`;
}

const prompts = {
  "漏條件":"欠缺哪個條件？", "提示太多":"哪一句太早透露了解法？", "題意有歧義":"哪一句可以有兩種理解？",
  "唔似":"哪個字眼或問法跟 DSE 不同？", "部分似":"哪一句可以更接近 DSE 的問法？",
  "答案或評分有問題":"哪個答案或給分步驟需要修改？", "圖表不清":"圖上哪個標示或刻度不清楚？",
  "中英有出入":"中英文的哪一句意思不同？", "不合理":"哪項數據或要求不合理？", "有疑問":"哪個地方需要澄清？",
  "分數太少":"哪一步值得多給分？", "分數太多":"哪一步的配分偏多？", "太難":"最難的是哪一步？", "太淺":"哪一步可以留給學生自行判斷？",
};
function feedbackForm(records, keepOpen, nextLink) {
  const {question, part, noteLang, noteSource} = active;
  const scopes = question ? ["whole", ...question.parts, ...(noteSource.figure_url ? ["figure"] : [])] : ["paper"];
  const here = atPosition(records,noteSource);
  const record = here.find(r=>r.source.language === noteLang);
  const fields = question ? categories.map(c=>`<fieldset><legend>${esc(c.title)}${c.multiple ? ' <small>可複選</small>' : ""}</legend>
    <div class="chips">${c.options.map(o=>`<button type="button" class="chip" data-field="${c.key}" data-value="${esc(o)}" aria-pressed="false">${esc(o)}</button>`).join("")}</div>
    ${c.shared ? `<small class="conflict" data-conflict="${c.key}" hidden></small>` : ""}
    <p class="tag-hint" data-hint="${c.key}" aria-live="polite"></p></fieldset>`).join("") : "";
  const editor = `<div class="editor-inner"><div class="editor-target">
    ${question ? `<label>評閱位置<select id="scope">${scopes.map(s=>`<option value="${s}"${selected(s===part)}>${esc(partLabel(s))}</option>`).join("")}</select></label>` : ""}
    <label>評語針對<select id="note-lang">${languages.map(l=>`<option value="${l}"${selected(l===noteLang)}>${label(l)}版${here.some(r=>r.source.language===l) ? " · 有評語" : ""}</option>`).join("")}</select></label></div>
    ${question ? '<p class="field-help">難度、配分及合理性中英共用。措辭和文字評語會保留所評語言。</p>' : ""}
    ${fields}
    <label class="note-label" for="note">${question ? "你的評語" : "整份試卷的觀察"}</label>
    <textarea id="note" rows="3" placeholder="${question ? "選填，例如指出想修改的字句。" : "題序、課題分布或整體配分有甚麼可以改善？"}">${esc(record?.comment || "")}</textarea>
    ${question ? `<div class="editor-next">${nextLink}</div>` : ""}</div>`;
  return `<div class="review-heading"><h2>${question ? "逐題評語" : "全卷總評"}</h2><span id="save-state"></span></div>
    ${question ? `<button type="button" class="button primary quick" data-action="quick"></button>
      <button class="link-button" data-action="undo-ok" hidden>撤銷整體 OK</button>
      <details class="edit-details"${keepOpen || here.length || part !== "whole" ? " open" : ""}><summary>有地方要改善・逐項評閱</summary>${editor}</details>` : editor}`;
}
function questionGrid() {
  const {paper,question,language} = active;
  return paper.questions.map(q=>`<a class="qid${q.q === question?.q ? " current" : ""}" data-qid="${q.q}" href="${linkTo(paper.id,q.q,language)}"
    aria-label="第 ${q.q} 題"${q.q === question?.q ? ' aria-current="page"' : ""}>${pad(q.q)}</a>`).join("");
}
function pageLink(href, text) {
  return href ? `<a href="${href}">${text}</a>` : `<span aria-disabled="true">${text}</span>`;
}
function paperScreen(keepOpen, showMarking) {
  const {paper,question,language,source} = active;
  const number = question?.q ?? "paper";
  const item = question?.[language];
  const nav = q => linkTo(paper.id,q,language,q==="paper" ? "paper" : "whole");
  const index = question ? paper.questions.indexOf(question) : paper.count;
  const previous = index > 0 && nav(paper.questions[index-1].q);
  const nextNumber = paper.questions[index+1]?.q ?? "paper";
  const atEnd = nextNumber === "paper";
  const next = question && nav(nextNumber);
  const nextText = question && atEnd ? "全卷總評" : "下一題";
  const prevLink = pageLink(previous,"← 上一題");
  const nextLink = pageLink(next,nextText+" →");
  const figure = source.figure_url ? `<figure class="question-figure"><button data-action="figure" class="figure-button" aria-label="放大第 ${number} 題題圖">
    <img src="${esc(source.figure_url)}" alt="第 ${number} 題題圖"></button><figcaption><button class="link-button" data-action="figure">放大題圖</button></figcaption></figure>` : "";
  main.innerHTML = `<div class="wrap reader"><div class="crumb"><a href="#">試卷目錄</a><span>/</span>${esc(titleOf(paper))}</div>
    <div class="reader-title"><div><div class="english" lang="en">${esc(paper.english)}</div><h1>${esc(titleOf(paper))}</h1></div>
      <div class="lang-switch" aria-label="題目語言">${languages.map(l=>`<a data-language="${l}" class="${l===language?"on":""}" href="${linkTo(paper.id,number,l,active.part)}"${l===language ? ' aria-current="true"' : ""}>${l==="zh"?"中文":"English"}</a>`).join("")}</div></div>
    <div class="reader-columns"><div class="question-column"><section class="question-sheet">
      <div class="sheet-title"><h2><a href="${esc(source.question_url)}" title="${question ? "題目連結" : "試卷連結"}">${question ? `<span class="mono">Q${pad(number)}</span>` : "全卷回顧"}</a></h2><span class="mark">${question ? question.marks+" 分" : paper.count+" 題 · "+paper.marks+" 分"}</span></div>
      ${question ? `<div class="stem" lang="${language==="en"?"en":"zh-Hant-HK"}">${splitStem(item,question.parts)}</div>${figure}${marking(item,language,paper)}` : '<p class="overall-copy">全卷總評可以留空。在這裡可以一併複製已填的逐題評語和總評。</p>'}
      <div class="sheet-source"><button class="link-button" data-action="pdf">查看原卷${item ? " · 第 "+source.pdf_page+" 頁" : ""}</button>${question ? "" : downloadLink(paper,"feedback","試做回饋表")}</div></section>
      <div class="turn-page">${prevLink}<span>${question ? (index+1)+" / "+paper.count : "全卷"}</span>${nextLink}</div>
      <section class="question-index"><h2>題號</h2><div class="index-grid">${questionGrid()}</div>
        ${question ? `<div class="index-footer"><a href="${nav("paper")}">全卷總評 →</a></div>` : ""}</section></div>
      <aside class="review-panel" aria-label="評語編輯">${feedbackForm(reviews(),keepOpen,nextLink)}
        <nav class="reader-tools${atEnd ? " paper-end" : ""}" aria-label="${atEnd ? "卷尾操作" : "題目操作"}">
          <div class="mobile-paging">${pageLink(previous,"上一題")}<button data-action="jump">${question ? "Q"+pad(number) : "全卷"} ▾ <small id="mobile-progress"></small></button>${pageLink(next,nextText)}</div>
          <div class="review-copy"><small id="copy-scope" data-copy-info="${atEnd ? "paper" : "question"}"></small>
            <div class="copy-buttons${question ? " split" : ""}">
              ${copyButton(paper.id,atEnd ? null : number,"copy-scope")}
              ${question ? `<details class="copy-picker"><summary aria-label="選擇複製範圍" title="選擇複製範圍"><span aria-hidden="true"></span></summary>
                <div class="copy-menu" role="group" aria-label="複製評語範圍">${copyButton(paper.id,number)}${copyButton(paper.id,null)}</div></details>` : ""}
            </div></div>
        </nav></aside></div></div>`;
  if (showMarking && main.querySelector(".marking")) main.querySelector(".marking").open = true;
  refreshForm();
}

function refreshForm() {
  const {paper,question,source,noteSource,noteLang} = active;
  const all = reviews();
  const {items,done} = progress(all,paper.id);
  const onQuestion = items.filter(r=>r.source.question === source.question);
  const here = atPosition(onQuestion,noteSource);
  const current = here.find(r=>r.source.language===noteLang);
  for (const c of categories) {
    const shared = c.shared ? sharedValues(here,c.key) : [];
    const val = c.shared ? (shared.length === 1 ? shared[0] : "") : current?.ratings[c.key];
    const selectedValues = Array.isArray(val) ? val : val ? [val] : [];
    const hint = main.querySelector('[data-hint="'+c.key+'"]');
    if (hint) {
      const prompt = selectedValues.includes(active.lastTag) && prompts[active.lastTag];
      const message = prompt ? position(noteSource)+"　"+prompt : "";
      if (hint.textContent !== message) hint.textContent = message;
    }
    for (const btn of main.querySelectorAll('[data-field="'+c.key+'"]')) btn.setAttribute("aria-pressed",selectedValues.includes(btn.dataset.value));
    const conflict = main.querySelector('[data-conflict="'+c.key+'"]');
    if (conflict) {
      conflict.hidden = shared.length<2;
      conflict.textContent = shared.length>1 ? "舊評級各有記錄 · "+here.filter(r=>r.ratings[c.key]).map(r=>label(r.source.language)+" "+r.ratings[c.key]).join(" / ") : "";
    }
  }
  document.querySelector("#draft-count").textContent = all.length;
  document.querySelector("#save-state").textContent = !savedOnDevice() ? "此分頁暫存" : here.length ? "已自動儲存在此裝置" : "自動儲存至此裝置";
  const quick = main.querySelector('[data-action="quick"]');
  if (quick) {
    const destination = question === paper.questions[paper.questions.length-1] ? "全卷總評 →" : "下一題 →";
    quick.textContent = (onQuestion.length ? "保留評語・" : "整體 OK・") + destination;
    main.querySelector('[data-action="undo-ok"]').hidden = !onQuestion.some(r=>r.overall==="ok");
  }
  document.querySelector("#mobile-progress").textContent = "已評 "+done.size+"/"+paper.count;
  const copyInfo = {
    paper: items.length ? reviewScope(paper,items,done) : "全卷暫未有評語",
    question: question ? "Q"+pad(question.q)+" · "+(onQuestion.length ? onQuestion.length+" 則意見" : "暫未有評語") : "",
  };
  for (const info of main.querySelectorAll("[data-copy-info]")) {
    const text = copyInfo[info.dataset.copyInfo];
    if (info.textContent !== text) info.textContent = text;
  }
  for (const button of main.querySelectorAll('[data-action="copy"]')) {
    button.disabled = !(button.hasAttribute("data-question") ? onQuestion.length : items.length);
  }
  markNumbers(main,done);
}
function markNumbers(container,done) {
  for (const a of container.querySelectorAll("[data-qid]")) {
    const n = Number(a.dataset.qid);
    a.classList.toggle("done",done.has(n));
    a.setAttribute("aria-label","第 "+n+" 題"+(done.has(n)?"，已有評語":""));
  }
}
function hasPaperReview(items) {
  return items.some(record => record.source.question == null);
}
function reviewScope(paper, items, done) {
  const count = paper.count ? done.size+"/"+paper.count : done.size;
  return "已評 "+count+" 題"+(hasPaperReview(items) ? " · 有全卷總評" : "");
}
function copyButton(id, number, descriptionId) {
  const byQuestion = number != null;
  const attrs = `type="button" data-action="copy" data-paper="${esc(id)}"${byQuestion ? ` data-question="${number}"` : ""}`;
  const label = byQuestion ? "複製本題評語" : "複製這份卷的評語";
  if (descriptionId) {
    return `<button ${attrs} class="button primary" aria-describedby="${esc(descriptionId)}">${label}</button>`;
  }
  return `<button ${attrs} class="copy-option"><strong>${byQuestion ? "本題評語" : "全卷評語"}</strong><small data-copy-info="${byQuestion ? "question" : "paper"}"></small></button>`;
}
function savedScreen(currentPaper, entering) {
  const all = reviews();
  const folders = new Map(catalog.map(p=>[p.id,p]));
  for (const {source:s} of all) if (!folders.has(s.practice_id))
    folders.set(s.practice_id,{id:s.practice_id,title:s.display_title||s.paper});
  const focusFolder = entering && folders.has(currentPaper);
  if (focusFolder) openFolders.add(currentPaper);
  const ordered = [...folders.values()].sort((a,b) => Number(b.id === currentPaper) - Number(a.id === currentPaper));
  main.innerHTML = `<div class="wrap saved"><div class="crumb"><a href="#">試卷目錄</a><span>/</span>我的評語</div>
    <div class="section-head"><div><h1>我的評語</h1><p>已評 ${uniqueQuestions(all)} 題 · 共 ${all.length} 則意見</p></div></div>
    <div class="folders">${ordered.map(p=>{
      const {items,done} = progress(all,p.id);
      const open = openFolders.has(p.id);
      const rows = [...items].sort((a,b)=>(a.source.question??Infinity)-(b.source.question??Infinity) || a.source.part.localeCompare(b.source.part) || a.source.language.localeCompare(b.source.language));
      return `<section class="folder"><div class="folder-head">
        <button id="toggle-${esc(p.id)}" class="folder-toggle" data-action="folder" data-paper="${esc(p.id)}" aria-controls="folder-${esc(p.id)}" aria-expanded="${open}">
          <span class="folder-caret" aria-hidden="true"></span><span><strong id="title-${esc(p.id)}">${esc(titleOf(p))}</strong>
          <small id="scope-${esc(p.id)}">${reviewScope(p,items,done)}${p.count ? "" : " · 版本 "+esc(p.id.slice(0,12))}</small></span></button>
        ${items.length ? copyButton(p.id,null,"title-"+p.id+" scope-"+p.id) : ""}</div>
        <div class="folder-rows" id="folder-${esc(p.id)}"${open ? "" : " hidden"}>${rows.map(r=>{
          const s=r.source;
          return `<a class="saved-row" href="${linkTo(s.practice_id,s.question??"paper",s.language,s.part,s.language)}">
            <div><strong>${s.question == null ? "全卷總評" : esc(position(s))} · ${label(s.language)}版</strong>
            <p>${esc([r.overall==="ok" ? "整體 OK" : "", ...ratingLines(r), r.comment].filter(Boolean).join(" · "))}</p></div>${arrow}</a>`;
        }).join("") || '<p>這份卷還未有評語。</p>'}</div></section>`;
    }).join("")}</div></div>`;
  if (focusFolder) document.getElementById("toggle-" + currentPaper).focus({preventScroll:true});
}
function setViewer(title,body) {
  document.querySelector("#viewer-title").textContent = title;
  document.querySelector("#viewer-body").innerHTML = body;
  if (!viewer.open) viewer.showModal();
}
function openPdf(page) {
  const {paper,language,source} = active;
  const total = paper.pageCounts?.[language];
  const url = new URL(source.pdf_url);
  previewPage = Math.max(1,Math.min(page,total||page));
  url.hash="page="+previewPage;
  const preview = total ? `<div class="page-surface"><img class="pdf-page" src="${fileURL(paper.id,"pages/"+language+"-"+previewPage+".jpg")}" alt="${label(language)}學生卷第 ${previewPage} 頁"></div>
    <div class="pdf-controls"><button data-action="pdf-prev"${previewPage===1?" disabled":""}>← 上一頁</button><span>${previewPage} / ${total}</span>
    <button data-action="pdf-next"${previewPage===total?" disabled":""}>下一頁 →</button></div>` : "";
  setViewer(titleOf(paper)+" · 原卷",preview+`<a class="pdf-link" href="${esc(url.href)}">在此分頁開啟完整 PDF · 第 ${previewPage} 頁</a>`);
}
async function render(keepScroll = false) {
  const ticket = ++routeTicket;
  const hash = location.hash.slice(1);
  const params = new URLSearchParams(hash);
  const id = params.get("paper");
  const currentFolder = params.get("reviews");
  const showingReviews = !id && currentFolder !== null;
  const old = active;
  try {
    if (viewer.open) viewer.close();
    document.querySelector("#nav-home").ariaCurrent = !id && !showingReviews ? "page" : null;
    const reviewNav = document.querySelector("#nav-reviews");
    reviewNav.ariaCurrent = showingReviews ? "page" : null;
    reviewNav.href = "#reviews";
    if (id) {
      if (!/^[a-f0-9]{64}$/.test(id)) throw Error("找不到這個版本");
      const paper = await loadPaper(id);
      if (ticket !== routeTicket) return;
      reviewNav.href = folderLink(paper.id);
      const q = params.get("q") || String(paper.questions[0].q);
      const question = q==="paper" ? null : paper.questions.find(item=>String(item.q)===q);
      if (question === undefined) throw Error("找不到這一題");
      const lang = params.get("lang");
      const language = languages.includes(lang) ? lang : preferredLanguage();
      const allowed = question ? [...question.parts,...(question[language].figure ? ["figure"] : [])] : [];
      const part = question ? allowed.includes(params.get("part")) ? params.get("part") : "whole" : "paper";
      const source = sourceFor(paper,question,language,part);
      const existing = atPosition(reviews(),source);
      const requestedNote = params.get("note");
      const noteLang = languages.includes(requestedNote) ? requestedNote :
        existing.find(r=>r.source.language===language)?.source.language || existing[0]?.source.language || language;
      const same = old?.paper.id === id && old?.source.question === source.question;
      const keepOpen = same && main.querySelector(".edit-details")?.open;
      const showMarking = same && main.querySelector(".marking")?.open;
      active = {paper,question,language,part,source,noteLang,noteSource:sourceFor(paper,question,noteLang,part)};
      paperScreen(keepOpen,showMarking);
      keepScroll ||= same;
      document.title = titleOf(paper)+" · "+position(source)+"｜數學試閱室";
    } else {
      active=null;
      if (showingReviews) savedScreen(currentFolder,!keepScroll); else home(!keepScroll);
      document.title = showingReviews ? "我的評語｜數學試閱室" : "DSE 數學試閱室";
    }
    document.querySelector("#draft-count").textContent = reviews().length;
    if (!keepScroll) window.scrollTo(0,0);
  } catch {
    if (ticket !== routeTicket) return;
    active=null;
    main.innerHTML='<div class="wrap empty"><h1>未能開啟這份試卷</h1><p>請確認連結或重新整理。</p><a class="button primary" href="#">回試卷目錄</a></div>';
  }
}

function toggleChip(chip) {
  const {noteSource,noteLang} = active;
  const here = atPosition(reviews(),noteSource);
  const c = categories.find(c=>c.key===chip.dataset.field);
  const old = here.find(r=>r.source.language===noteLang)?.ratings[c.key];
  const value = chip.dataset.value;
  if (c.multiple) {
    const values=new Set(old || []);
    if (values.has(value)) values.delete(value); else values.add(value);
    setField(noteSource,c.key,c.options.filter(o=>values.has(o)));
  } else setField(noteSource,c.key,chip.getAttribute("aria-pressed")==="true" ? "" : value);
  active.lastTag=value;
  if (prompts[value] && chip.getAttribute("aria-pressed")!=="true") clearQuick();
  refreshForm();
}
function clearQuick() {
  const quick=reviews().find(r=>r.source.practice_id===active.paper.id && r.source.question===active.source.question && r.overall==="ok");
  if (quick) setField(quick.source,"overall","");
}
async function copyReviews({paper,question}) {
  const {items, done} = progress(reviews(),paper);
  const selected = question === undefined ? items : items.filter(r => r.source.question === Number(question));
  if (!selected.length || !await copyValue(exportReviews(selected))) return;
  const contents = [];
  if (question !== undefined) contents.push("Q"+pad(question)+" 的評語");
  else {
    if (done.size) contents.push(done.size+" 題評語");
    if (hasPaperReview(items)) contents.push("全卷總評");
  }
  notify("✓ 已複製 "+contents.join("及")+"，可直接貼到 WhatsApp 傳送");
}
function closeCopyPicker(picker, restoreFocus) {
  picker.open = false;
  if (restoreFocus) picker.querySelector("summary").focus({preventScroll:true});
}
document.addEventListener("click",event=>{
  const picker = main.querySelector(".copy-picker[open]");
  if (picker && !picker.contains(event.target)) closeCopyPicker(picker,false);
});
main.addEventListener("keydown",event=>{
  const picker = event.target.closest(".copy-picker[open]");
  if (picker && event.key === "Escape") {
    event.preventDefault();
    closeCopyPicker(picker,true);
  }
});
main.addEventListener("focusout",event=>{
  const picker = event.target.closest(".copy-picker[open]");
  if (picker && event.relatedTarget && !picker.contains(event.relatedTarget)) closeCopyPicker(picker,false);
});
main.addEventListener("toggle",event=>{
  const picker = event.target;
  if (!picker.matches(".copy-picker[open]")) return;
  const box = picker.getBoundingClientRect();
  const below = window.innerHeight - box.bottom;
  picker.classList.toggle("above",below < picker.querySelector(".copy-menu").offsetHeight+8 && box.top > below);
},true);
main.addEventListener("click",async event=>{
  const langLink=event.target.closest("[data-language]");
  if (langLink && active) {
    const lang=langLink.dataset.language;
    rememberLanguage(lang);
    if (atPosition(reviews(),active.source).length)
      langLink.href=linkTo(active.paper.id,active.source.question??"paper",lang,active.part,active.noteLang);
    return;
  }
  const chip=event.target.closest("[data-field]");
  if (chip && active) { toggleChip(chip); return; }
  const btn=event.target.closest("[data-action]");
  if (!btn) return;
  const action=btn.dataset.action;
  if (action==="folder") {
    const id=btn.dataset.paper;
    const open=!openFolders.has(id);
    if (open) openFolders.add(id); else openFolders.delete(id);
    btn.setAttribute("aria-expanded",open);
    document.getElementById("folder-"+id).hidden=!open;
  } else if (action==="copy") {
    const picker = btn.closest(".copy-picker");
    if (picker) closeCopyPicker(picker,true);
    await copyReviews(btn.dataset);
  }
  else if (active) {
    const {paper,question,language,source}=active;
    switch (action) {
      case "quick":
        if (!reviews().some(r=>r.source.practice_id===paper.id && r.source.question===question.q))
          setField(sourceFor(paper,question,language,"whole"),"overall","ok");
        location.hash=linkTo(paper.id,paper.questions[paper.questions.indexOf(question)+1]?.q ?? "paper",language);
        break;
      case "undo-ok": clearQuick(); refreshForm(); break;
      case "pdf": openPdf(source.pdf_page||1); break;
      case "figure":
        setViewer(position(source)+" · 題圖",`<div class="figure-surface"><img src="${esc(source.figure_url)}" alt="第 ${question.q} 題題圖"></div><button class="button" data-action="zoom" aria-pressed="false">原尺寸放大</button>`); break;
      case "jump":
        setViewer("跳至題目",`<div class="index-grid">${questionGrid()}</div><div class="jump-links"><a class="pdf-link" href="${linkTo(paper.id,"paper",language,"paper")}">全卷總評 →</a><a class="pdf-link" href="${folderLink(paper.id)}">我的評語 →</a></div>`);
        markNumbers(viewer,progress(reviews(),paper.id).done); break;
    }
  }
});
main.addEventListener("input",event=>{
  if (event.target.id==="note" && active) { setField(active.noteSource,"comment",event.target.value); refreshForm(); }
});
main.addEventListener("change",event=>{
  if (!active) return;
  const {paper,source,language,part,noteLang}=active;
  if (event.target.id==="scope") location.hash=linkTo(paper.id,source.question,language,event.target.value,noteLang);
  if (event.target.id==="note-lang") location.hash=linkTo(paper.id,source.question??"paper",language,part,event.target.value);
});
viewer.addEventListener("click",event=>{
  const action=event.target.closest("[data-action]")?.dataset.action;
  if (event.target===viewer || action==="close" || event.target.closest('a[href^="#"]')) viewer.close();
  else if (action==="pdf-prev") openPdf(previewPage-1);
  else if (action==="pdf-next") openPdf(previewPage+1);
  else if (action==="zoom") {
    const full=viewer.querySelector(".figure-surface").classList.toggle("full-size");
    const button=viewer.querySelector('[data-action="zoom"]');
    button.setAttribute("aria-pressed",full);
    button.textContent=full?"配合畫面":"原尺寸放大";
  }
});
viewer.addEventListener("close",()=>{document.querySelector("#viewer-body").replaceChildren();});
window.addEventListener("hashchange",()=>render());
window.addEventListener("pageshow",event=>{
  if (event.persisted && main.querySelector(".home")) render();
});
window.addEventListener("storage",event=>{
  if (event.key === featureKey) return;
  if (active && document.activeElement?.id==="note") refreshForm();
  else render(true);
});
document.querySelector(".skip").addEventListener("click",e=>{e.preventDefault(); main.focus();});
try {
  catalog=await loadJSON("data/catalog.json",7);
  await render();
} catch {
  main.innerHTML='<div class="wrap empty"><h1>試卷暫時未能載入</h1><p>請重新整理頁面再試。</p></div>';
}
