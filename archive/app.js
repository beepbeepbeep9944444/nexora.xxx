(() => {
  const PAGE = 60;
  const CATS = ["Tops", "Bottoms", "Outerwear", "Sets", "Footwear", "Accessories", "Bags", "Jewelry", "Home & Tech", "Other"];
  const STORES = { weidian: "Weidian", taobao: "Taobao", "1688": "1688" };
  const app = document.getElementById("app");
  const $ = (s, el = document) => el.querySelector(s);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const money = p => p == null ? "Price on link" : "$" + (p >= 100 ? Math.round(p) : p.toFixed(2).replace(/\.00$/, ""));

  let DB = { items: [], sheets: [] };
  let byId = new Map();
  const state = { q: "", designers: new Set(), cats: new Set(), stores: new Set(), sheets: new Set(), archiveOnly: false,
    qcOnly: false, min: "", max: "", sort: "featured", shown: PAGE, designerFilter: "", sheetFilter: "", scroll: 0 };

  // favorites are a per-browser convenience only
  let favs = new Set();
  try { favs = new Set(JSON.parse(localStorage.getItem("ai-favs") || "[]")); } catch {}
  const saveFavs = () => { try { localStorage.setItem("ai-favs", JSON.stringify([...favs])); } catch {} updateFavCount(); };
  const updateFavCount = () => { $("#favCount").textContent = favs.size ? `(${favs.size})` : ""; };

  // a listing photo that fails falls back to the item's next photo; with none left the card is hidden
  window.AI_imgFail = img => {
    const it = byId.get(+img.dataset.id);
    const k = +img.dataset.k + 1;
    if (it && k < it.im.length) { img.dataset.k = k; img.src = it.im[k]; }
    else img.closest(".card").hidden = true;
  };

  const heartSvg = '<svg viewBox="0 0 24 24"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/></svg>';
  const camSvg = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>';

  function filtered(list = DB.items) {
    const q = state.q.trim().toLowerCase();
    const terms = q ? q.split(/\s+/) : [];
    const min = parseFloat(state.min), max = parseFloat(state.max);
    let out = list.filter(it => {
      if (state.archiveOnly && !it.ar) return false;
      if (state.qcOnly && !it.qc) return false;
      if (state.designers.size && !state.designers.has(it.b)) return false;
      if (state.cats.size && !state.cats.has(it.c)) return false;
      if (state.stores.size && !state.stores.has(it.pf)) return false;
      if (state.sheets.size && !state.sheets.has(it.s)) return false;
      if (!isNaN(min) && (it.p == null || it.p < min)) return false;
      if (!isNaN(max) && (it.p == null || it.p > max)) return false;
      if (terms.length) {
        const hay = it._h || (it._h = `${it.n} ${it.b} ${it.c} ${DB.sheets[it.s]?.n || ""}`.toLowerCase());
        for (const t of terms) if (!hay.includes(t)) return false;
      }
      return true;
    });
    if (state.sort === "low") out.sort((a, b) => (a.p ?? 1e9) - (b.p ?? 1e9));
    else if (state.sort === "high") out.sort((a, b) => (b.p ?? -1) - (a.p ?? -1));
    else if (state.sort === "photos") out.sort((a, b) => b.im.length - a.im.length);
    else out.sort((a, b) => a._r - b._r); // shuffled once per visit, so every refresh shows a new mix
    return out;
  }

  function counts(key, list) {
    const m = new Map();
    for (const it of list) m.set(it[key], (m.get(it[key]) || 0) + 1);
    return m;
  }

  // extra: optional {match: 0-100, cheaper: bool} shown on visual-search and look-alike cards
  function card(it, extra = {}) {
    const sheet = DB.sheets[it.s];
    const alt = it.im[1] ? `<img class="alt" src="${esc(it.im[1])}" alt="" loading="lazy" onerror="this.remove()">` : "";
    const tags = [
      // CLIP scores any two clothing photos ~80%, so raw percentages mislead; only label the strong ones
      extra.match >= 96 ? `<span class="tag match">Likely same item</span>` : extra.match >= 91 ? `<span class="tag match">Very close</span>` : "",
      extra.cheaper ? `<span class="tag cheap">Cheaper</span>` : "",
      it.qc ? `<span class="tag qc">QC</span>` : "",
      extra.match == null && it.im.length > 1 ? `<span class="tag">${it.im.length} photos</span>` : "",
    ].join("");
    return `<article class="card">
      <a class="ph" href="#item/${it.id}">
        <img src="${esc(it.im[0])}" alt="${esc(it.n)}" loading="lazy" data-id="${it.id}" data-k="0" onerror="AI_imgFail(this)">
        ${alt}
        ${tags ? `<span class="tags">${tags}</span>` : ""}
      </a>
      <div class="meta">
        <span class="src">${esc(sheet?.n || "")}</span>
        <div class="row"><a class="designer" href="#item/${it.id}">${esc(it.b)}</a><span class="cat">${esc(it.c)}</span></div>
        <a class="title" href="#item/${it.id}">${esc(it.n)}</a>
        <div class="bottom">
          <span class="price">${money(it.p)}</span>
          <button class="heart ${favs.has(it.id) ? "on" : ""}" data-fav="${it.id}" aria-label="Save to favorites">${heartSvg}</button>
        </div>
      </div>
    </article>`;
  }

  function optList(name, entries, selected, labelFn = k => k) {
    return entries.map(([k, n]) => `<label class="opt"><input type="checkbox" data-f="${name}" value="${esc(k)}" ${selected.has(k) ? "checked" : ""}>
      <span>${esc(labelFn(k))}</span><span class="ct">${n.toLocaleString()}</span></label>`).join("");
  }

  function renderFeed(title) {
    const isFavs = title === "favs";
    const base = isFavs ? DB.items.filter(i => favs.has(i.id)) : DB.items;
    const list = filtered(base);
    const dCounts = [...counts("b", base)].sort((a, b) => b[1] - a[1]);
    const cCounts = CATS.map(c => [c, base.filter(i => i.c === c).length]).filter(x => x[1]);
    const pCounts = [...counts("pf", base)].filter(([k]) => k).sort((a, b) => b[1] - a[1]);
    const sCounts = [...counts("s", base)].sort((a, b) => b[1] - a[1]);
    const df = state.designerFilter.toLowerCase(), sf = state.sheetFilter.toLowerCase();

    const chips = [
      ...(state.archiveOnly ? [["archive", "", "Archive designers only"]] : []),
      ...(state.qcOnly ? [["qc", "", "Has QC photos"]] : []),
      ...[...state.designers].map(v => ["designers", v, v]),
      ...[...state.cats].map(v => ["cats", v, v]),
      ...[...state.stores].map(v => ["stores", v, STORES[v] || v]),
      ...[...state.sheets].map(v => ["sheets", v, DB.sheets[v]?.n]),
      ...(state.min || state.max ? [["price", "", `$${state.min || 0} – ${state.max ? "$" + state.max : "any"}`]] : []),
      ...(state.q ? [["q", "", `“${state.q}”`]] : []),
    ];

    app.innerHTML = `<div class="feed">
      <aside class="rail" id="rail">
        <div class="rail-head"><h2>Filters</h2><button id="clearAll">Clear all</button></div>
        <details class="fgroup" open><summary>Category</summary><div class="fbody"><div class="opts">
          <label class="opt"><input type="checkbox" id="archOnly" ${state.archiveOnly ? "checked" : ""}><span>Archive designers only</span><span class="ct">${base.filter(i => i.ar).length.toLocaleString()}</span></label>
          <label class="opt"><input type="checkbox" id="qcOnly" ${state.qcOnly ? "checked" : ""}><span>Has QC photos</span><span class="ct">${base.filter(i => i.qc).length.toLocaleString()}</span></label>
          ${optList("cats", cCounts, state.cats)}</div></div></details>
        <details class="fgroup" open><summary>Designers</summary><div class="fbody">
          <input type="text" id="dSearch" placeholder="Search designers" value="${esc(state.designerFilter)}">
          <div class="opts" id="dOpts">${optList("designers", dCounts.filter(([k]) => !df || k.toLowerCase().includes(df)).slice(0, 150), state.designers)}</div></div></details>
        <details class="fgroup" open><summary>Price</summary><div class="fbody"><div class="price-row">
          <input type="number" id="pmin" placeholder="$ Min" min="0" value="${esc(state.min)}"><span>to</span>
          <input type="number" id="pmax" placeholder="$ Max" min="0" value="${esc(state.max)}"></div></div></details>
        <details class="fgroup"><summary>Store</summary><div class="fbody"><div class="opts">${optList("stores", pCounts, state.stores, k => STORES[k] || k)}</div></div></details>
        <details class="fgroup"><summary>Source spreadsheet</summary><div class="fbody">
          <input type="text" id="sSearch" placeholder="Search spreadsheets" value="${esc(state.sheetFilter)}">
          <div class="opts">${optList("sheets", sCounts.filter(([k]) => !sf || (DB.sheets[k]?.n || "").toLowerCase().includes(sf)), new Set([...state.sheets].map(String)), k => DB.sheets[k]?.n || k)}</div></div></details>
      </aside>
      <section>
        <div class="results-head">
          <button class="filter-toggle" id="ftoggle">Filters</button>
          <span class="count">${isFavs ? "Favorites · " : ""}${list.length.toLocaleString()} listings</span>
          <select id="sort" aria-label="Sort">
            <option value="featured" ${state.sort === "featured" ? "selected" : ""}>Sort: Shuffle</option>
            <option value="low" ${state.sort === "low" ? "selected" : ""}>Price: Low to High</option>
            <option value="high" ${state.sort === "high" ? "selected" : ""}>Price: High to Low</option>
            <option value="photos" ${state.sort === "photos" ? "selected" : ""}>Most photos</option>
          </select>
        </div>
        ${chips.length ? `<div class="chips">${chips.map(([k, v, l]) => `<button class="chip" data-chip="${k}" data-v="${esc(v)}">${esc(l)} <span aria-hidden="true">×</span></button>`).join("")}</div>` : ""}
        ${list.length ? `<div class="grid" id="grid">${list.slice(0, state.shown).map(card).join("")}</div>` :
          `<div class="empty">${isFavs ? "Tap the heart on any listing to save it here." : "No listings match these filters."}</div>`}
        ${list.length > state.shown ? `<div class="more"><button class="btn line" id="moreBtn">Show more (${(list.length - state.shown).toLocaleString()} left)</button></div>` : ""}
      </section>
    </div>`;
    renderDeptBar();
    bindFeed(title);
  }

  function rerender() { const y = scrollY; route(); scrollTo(0, y); }
  function resetPaging() { state.shown = PAGE; }

  function bindFeed(title) {
    app.querySelectorAll("input[data-f]").forEach(inp => inp.addEventListener("change", () => {
      const set = state[inp.dataset.f];
      const v = inp.dataset.f === "sheets" ? +inp.value : inp.value;
      inp.checked ? set.add(v) : set.delete(v);
      resetPaging(); rerender();
    }));
    $("#archOnly").addEventListener("change", e => { state.archiveOnly = e.target.checked; resetPaging(); rerender(); });
    $("#qcOnly").addEventListener("change", e => { state.qcOnly = e.target.checked; resetPaging(); rerender(); });
    $("#clearAll").addEventListener("click", clearFilters);
    $("#sort").addEventListener("change", e => { state.sort = e.target.value; resetPaging(); rerender(); });
    $("#ftoggle").addEventListener("click", () => $("#rail").classList.toggle("open"));
    const debounce = (fn, ms = 250) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
    const keepFocus = (id, fn) => debounce(e => { fn(e.target.value); const pos = e.target.selectionStart; rerender(); const el = $("#" + id); if (el) { el.focus(); el.setSelectionRange(pos, pos); } });
    $("#dSearch").addEventListener("input", keepFocus("dSearch", v => state.designerFilter = v));
    $("#sSearch").addEventListener("input", keepFocus("sSearch", v => state.sheetFilter = v));
    $("#pmin").addEventListener("change", e => { state.min = e.target.value; resetPaging(); rerender(); });
    $("#pmax").addEventListener("change", e => { state.max = e.target.value; resetPaging(); rerender(); });
    app.querySelectorAll("[data-chip]").forEach(b => b.addEventListener("click", () => {
      const k = b.dataset.chip, v = b.dataset.v;
      if (k === "archive") state.archiveOnly = false;
      else if (k === "qc") state.qcOnly = false;
      else if (k === "price") state.min = state.max = "";
      else if (k === "q") { state.q = ""; $("#q").value = ""; }
      else state[k].delete(k === "sheets" ? +v : v);
      resetPaging(); rerender();
    }));
    const more = $("#moreBtn");
    if (more) more.addEventListener("click", () => { state.shown += PAGE * 2; rerender(); });
  }

  function clearFilters() {
    Object.assign(state, { q: "", archiveOnly: false, qcOnly: false, min: "", max: "", designerFilter: "", sheetFilter: "" });
    ["designers", "cats", "stores", "sheets"].forEach(k => state[k].clear());
    $("#q").value = ""; resetPaging(); rerender();
  }

  function renderDeptBar() {
    const bar = $("#deptBar");
    const onlyCat = state.cats.size === 1 ? [...state.cats][0] : null;
    const mineIdx = DB.sheets.map((s, i) => s.me ? i : -1).filter(i => i >= 0);
    const onMine = mineIdx.length && state.sheets.size === mineIdx.length && mineIdx.every(i => state.sheets.has(i));
    const plain = !state.cats.size && !state.archiveOnly && !state.sheets.size;
    const btns = [["All", plain], ...(mineIdx.length ? [["Featured", onMine && !state.cats.size]] : []),
      ["Archive", state.archiveOnly && !state.cats.size], ...CATS.map(c => [c, onlyCat === c])];
    bar.innerHTML = btns.map(([l, on]) => `<button data-dept="${l}" class="${on ? "on" : ""}">${l}</button>`).join("");
    bar.querySelectorAll("button").forEach(b => b.addEventListener("click", () => {
      const d = b.dataset.dept;
      state.cats.clear(); state.archiveOnly = false;
      if (d === "Featured" || d === "All") state.sheets.clear();
      if (d === "Featured") mineIdx.forEach(i => state.sheets.add(i));
      else if (d === "Archive") state.archiveOnly = true; else if (d !== "All") state.cats.add(d);
      resetPaging();
      if (location.hash && location.hash !== "#favs") location.hash = ""; else rerender();
    }));
  }

  function renderItem(id) {
    const it = byId.get(id);
    if (!it) { app.innerHTML = `<div class="empty">This listing isn't in the index anymore. <a href="#">Back to the feed</a></div>`; return; }
    const sheet = DB.sheets[it.s];
    const related = DB.items.filter(x => x.b === it.b && x.id !== it.id && it.b !== "Other").slice(0, 8);
    app.innerHTML = `<div class="item">
      <nav class="crumbs"><a href="#">Feed</a><span>/</span><span>${esc(it.c)}</span><span>/</span><span>${esc(it.b)}</span></nav>
      <div class="gallery">
        <div class="thumbs">${it.im.map((s, i) => `<button data-i="${i}" class="${i ? "" : "on"}" aria-label="Photo ${i + 1}"><img src="${esc(s)}" alt="" loading="lazy"></button>`).join("")}</div>
        <div class="main-ph">
          <img id="mainImg" src="${esc(it.im[0])}" alt="${esc(it.n)}">
          ${it.im.length > 1 ? `<button class="nav prev" aria-label="Previous photo">‹</button><button class="nav next" aria-label="Next photo">›</button>` : ""}
          <span class="idx" id="idx">1 / ${it.im.length}</span>
          <button class="photo-search" id="photoSearch" type="button">${camSvg} Search with this photo</button>
        </div>
      </div>
      <div class="panel">
        <a class="designer" href="#" data-designer="${esc(it.b)}">${esc(it.b)}</a>
        <h1>${esc(it.n)}</h1>
        <div class="big-price">${money(it.p)}${it.cny ? `<small>¥${Math.round(it.cny)}</small>` : ""}</div>
        <dl class="facts">
          <dt>Category</dt><dd>${esc(it.c)}</dd>
          <dt>Store</dt><dd>${esc(STORES[it.pf] || "Agent link")}</dd>
          ${it.sec ? `<dt>Section</dt><dd>${esc(it.sec)}</dd>` : ""}
        </dl>
        <div class="actions">
          <a class="btn solid" href="${esc(it.l)}" target="_blank" rel="noopener noreferrer">Buy</a>
          <button class="btn line" id="favBtn">${favs.has(it.id) ? "Saved to favorites" : "Add to favorites"}</button>
        </div>
        ${it.v ? `<div class="verified"><b>●</b> Listing confirmed live on ${esc(STORES[it.pf])} when this index was built</div>`
          : `<div class="verified"><span>○</span> From a featured spreadsheet. Not checked against the store yet.</div>`}
        ${it.al?.length ? `<div class="alts"><strong>Other buy links</strong>${it.al.map(a => `<a href="${esc(a)}" target="_blank" rel="noopener noreferrer">${esc(new URL(a).hostname.replace(/^www\./, ""))}</a>`).join("")}</div>` : ""}
        <div class="seller">
          <span class="nm">${esc(sheet?.n || "")}</span>
          ${sheet?.cr ? `<span>by ${esc(sheet.cr)}</span>` : ""}
          ${sheet?.u ? `<a href="${esc(sheet.u)}" target="_blank" rel="noopener noreferrer">Open source spreadsheet</a>` : ""}
        </div>
      </div>
      ${it.qc ? `<section class="related qc-strip"><h3>QC photos <small>${it.qc.length} real photos from the agent's warehouse. Tap one to search with it.</small></h3>
        <div class="qc-row">${it.qc.map((u, i) => `<button class="qc-ph" data-qc="${i}" type="button"><img src="${esc(u)}" alt="QC photo ${i + 1}" loading="lazy"></button>`).join("")}</div></section>` : ""}
      <section class="related" id="lookalikes"><h3>Same item &amp; look-alikes from other sellers</h3><div class="empty-sm">Finding look-alikes…</div></section>
      ${related.length ? `<section class="related"><h3>More from ${esc(it.b)}</h3><div class="grid">${related.map(x => card(x)).join("")}</div></section>` : ""}
    </div>`;
    renderLookalikes(it);
    $("#photoSearch").addEventListener("click", () => {
      // the main photo is already fingerprinted; other gallery photos go through the in-browser model
      if (cur === 0 && it.im.length) return visualSearch({ itemIndex: DB.items.indexOf(it), label: it.n, preview: it.im[0] });
      visualSearch({ url: it.im[cur], label: "a photo of " + it.n, preview: it.im[cur], exclude: DB.items.indexOf(it) });
    });
    app.querySelectorAll("[data-qc]").forEach(b => b.addEventListener("click", () =>
      visualSearch({ url: it.qc[+b.dataset.qc], label: "a QC photo of " + it.n, preview: it.qc[+b.dataset.qc], exclude: DB.items.indexOf(it) })));
    let cur = 0;
    const show = i => {
      cur = (i + it.im.length) % it.im.length;
      $("#mainImg").src = it.im[cur];
      $("#idx").textContent = `${cur + 1} / ${it.im.length}`;
      app.querySelectorAll(".thumbs button").forEach((b, j) => b.classList.toggle("on", j === cur));
    };
    app.querySelectorAll(".thumbs button").forEach(b => b.addEventListener("click", () => show(+b.dataset.i)));
    app.querySelector(".nav.prev")?.addEventListener("click", () => show(cur - 1));
    app.querySelector(".nav.next")?.addEventListener("click", () => show(cur + 1));
    $("#favBtn").addEventListener("click", e => { toggleFav(it.id); e.target.textContent = favs.has(it.id) ? "Saved to favorites" : "Add to favorites"; });
    app.querySelector("[data-designer]").addEventListener("click", e => {
      e.preventDefault(); clearFilters(); state.designers.add(it.b); location.hash = "";
    });
    // drop thumbnails whose image is gone so the gallery only shows working photos
    app.querySelectorAll(".thumbs img").forEach((img, i) => img.addEventListener("error", () => img.parentElement.remove()));
    let fails = 0;
    $("#mainImg").addEventListener("error", () => { if (++fails < it.im.length) show(cur + 1); });
    renderDeptBar();
  }

  // ---- visual search -------------------------------------------------------------
  // data/vec.bin holds 512-number CLIP photo fingerprints (int8 rows, append-only); each listing's
  // "vi" is its row (-1: none). data/sim.json holds each listing's precomputed look-alikes.
  // Both load on first use.
  const DIM = 512;
  const TJS = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/transformers.min.js";
  const MODEL = "Xenova/clip-vit-base-patch32";
  let vecP = null, simP = null, modelP = null;
  const loadVec = () => vecP ||= fetch("data/vec.bin").then(r => { if (!r.ok) throw new Error("vec"); return r.arrayBuffer(); }).then(b => new Int8Array(b));
  const loadSim = () => simP ||= fetch("data/sim.json").then(r => { if (!r.ok) throw new Error("sim"); return r.json(); });
  const loadModel = () => modelP ||= import(TJS).then(async T => {
    const [processor, model] = await Promise.all([T.AutoProcessor.from_pretrained(MODEL),
      T.CLIPVisionModelWithProjection.from_pretrained(MODEL, { dtype: "q8" })]);
    return { T, processor, model };
  });

  // the index was built from photos flattened onto white at <=256px; do the same to the query
  async function flatten(src) {
    const blob = src instanceof Blob ? src : await (await fetch(src)).blob();
    const bmp = await createImageBitmap(blob);
    const k = Math.min(1, 256 / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    const x = c.getContext("2d");
    x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(bmp, 0, 0, c.width, c.height);
    return new Promise(res => c.toBlob(res, "image/png"));
  }
  async function embedImage(src) {
    const { T, processor, model } = await loadModel();
    const img = await T.RawImage.fromBlob(await flatten(src));
    const { image_embeds } = await model(await processor(img.rgb()));
    const v = Array.from(image_embeds.data), n = Math.hypot(...v) || 1;
    return v.map(x => x / n);
  }

  function rank(vec, query, skip = -1, top = 60) {
    const n = vec.length / DIM, scores = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      let s = 0, off = i * DIM, nn = 0;
      for (let d = 0; d < DIM; d++) { const x = vec[off + d]; s += x * query[d]; nn += x * x; }
      scores[i] = nn ? s / Math.sqrt(nn) : -1;
    }
    if (skip >= 0) scores[skip] = -1;
    return [...scores.keys()].sort((a, b) => scores[b] - scores[a]).slice(0, top)
      .map(i => [i, Math.round(scores[i] * 100)]).filter(([, s]) => s > 0);
  }

  let rowItems = null; // vec.bin row -> indexes of listings using that photo (main photo "vi", others "vr")
  const itemsForRow = row => {
    if (!rowItems) {
      rowItems = new Map();
      const add = (r, i) => (rowItems.get(r) || rowItems.set(r, []).get(r)).push(i);
      DB.items.forEach((it, i) => { if (it.vi >= 0) add(it.vi, i); (it.vr || []).forEach(r => add(r, i)); });
    }
    return rowItems.get(row) || [];
  };

  let visual = null; // {label, preview, results: [[itemIndex, score]], sort}
  // exclude: a listing to leave out of the results (the one whose photo is being searched)
  async function visualSearch({ itemIndex = -1, url = null, blob = null, label, preview, exclude = itemIndex }) {
    visual = { label, preview, results: null, sort: "match", status: "Loading image search…" };
    if (location.hash !== "#visual") location.hash = "visual"; else renderVisual();
    try {
      const vec = await loadVec();
      const row = itemIndex >= 0 ? DB.items[itemIndex].vi : -1;
      let q;
      if (row >= 0) q = Array.from(vec.subarray(row * DIM, (row + 1) * DIM));
      else {
        visual.status = modelP ? "Reading the photo…" : "Loading the image model (about 90 MB, first search only)…"; renderVisual();
        q = await embedImage(blob || url || DB.items[itemIndex].im[0]);
      }
      const seen = new Set([itemIndex, exclude]);
      visual.results = rank(vec, q, row, 300).flatMap(([r, s]) => itemsForRow(r).map(i => [i, s]))
        .filter(([i]) => !seen.has(i) && seen.add(i)).slice(0, 60);
      visual.status = null;
    } catch (e) {
      console.error(e);
      visual.status = url ? "This photo's host doesn't allow it to be read by other sites. Save it and upload it with the camera button instead."
        : "Image search couldn't load. Check your connection and try again.";
    }
    if (location.hash === "#visual") renderVisual();
  }

  function renderVisual() {
    if (!visual) { app.innerHTML = `<div class="empty">Use the camera button to search by photo.</div>`; renderDeptBar(); return; }
    let rows = (visual.results || []).map(([i, s]) => [DB.items[i], s]).filter(([it]) => it);
    if (visual.sort === "low") rows = [...rows].sort((a, b) => (a[0].p ?? 1e9) - (b[0].p ?? 1e9));
    const cheapest = Math.min(...rows.filter(([, s]) => s >= 85).map(([it]) => it.p ?? 1e9));
    app.innerHTML = `<div class="feed visual">
      <section>
        <div class="vs-head">
          ${visual.preview ? `<img class="vs-q" src="${esc(visual.preview)}" alt="">` : ""}
          <div><h1>Visual matches</h1><p>Listings that look like ${esc(visual.label)}. "Likely same item" means the photos are near-identical; compare prices across sellers.</p></div>
          ${rows.length ? `<select id="vsSort" aria-label="Sort matches"><option value="match" ${visual.sort === "match" ? "selected" : ""}>Best match</option><option value="low" ${visual.sort === "low" ? "selected" : ""}>Price: Low to High</option></select>` : ""}
        </div>
        ${visual.status ? `<div class="empty">${esc(visual.status)}</div>` :
          rows.length ? `<div class="grid">${rows.map(([it, s]) => card(it, { match: s, cheaper: s >= 85 && it.p != null && it.p === cheapest && rows.length > 1 })).join("")}</div>` :
          `<div class="empty">No close matches in the index.</div>`}
      </section></div>`;
    $("#vsSort")?.addEventListener("change", e => { visual.sort = e.target.value; renderVisual(); });
    renderDeptBar();
  }

  async function renderLookalikes(it) {
    const box = $("#lookalikes");
    try {
      const sim = await loadSim();
      if (!box.isConnected) return;
      const idx = DB.items.indexOf(it);
      const rows = (sim[idx] || []).map(([j, s]) => [DB.items[j], s]).filter(([x]) => x && x.id !== it.id);
      if (!rows.length) { box.remove(); return; }
      box.innerHTML = `<h3>Same item &amp; look-alikes from other sellers <small>${rows.length} found · cheaper ones are marked</small></h3>
        <div class="grid">${rows.map(([x, s]) => card(x, { match: s, cheaper: it.p != null && x.p != null && x.p < it.p })).join("")}</div>`;
    } catch { box.remove(); }
  }

  // camera button: upload, paste or drop a photo
  function openPhotoPicker() {
    const dlg = $("#vsDialog");
    dlg.hidden = false;
    $("#vsFile").value = "";
    $("#vsFile").focus();
  }
  function closePhotoPicker() { $("#vsDialog").hidden = true; }
  function searchBlob(blob) {
    if (!blob || !/^image\//.test(blob.type)) return;
    closePhotoPicker();
    visualSearch({ blob, label: "your photo", preview: URL.createObjectURL(blob) });
  }

  function renderSheets() {
    const n = counts("s", DB.items);
    const rows = DB.sheets.map((s, i) => ({ ...s, i, ct: n.get(i) || 0 })).sort((a, b) => b.ct - a.ct);
    app.innerHTML = `<div class="sheets">
      <h1>Source spreadsheets</h1>
      <p class="sub">Every spreadsheet and finds site in the index. Each one was checked and is publicly viewable. Item counts only include listings with a working photo and a buy link.</p>
      <div class="sheet-table-wrap"><table class="sheet-table">
        <thead><tr><th>Spreadsheet</th><th>Creator</th><th>Focus</th><th>Found on</th><th class="n">Listings</th></tr></thead>
        <tbody>${rows.map(s => `<tr>
          <td><a href="${esc(s.u)}" target="_blank" rel="noopener noreferrer">${esc(s.n)}</a></td>
          <td>${esc(s.cr || "—")}</td>
          <td>${s.me ? '<span class="pill">Featured</span> ' : ""}${s.ar ? '<span class="pill">Archive</span>' : "General"}</td>
          <td>${/^https?:/.test(s.src || "") ? `<a href="${esc(s.src)}" target="_blank" rel="noopener noreferrer">${esc(new URL(s.src).hostname.replace(/^www\./, ""))}</a>` : esc(s.src || "—")}</td>
          <td class="n">${s.ct ? `<a href="#" data-sheet="${s.i}">${s.ct.toLocaleString()}</a>` : '<span style="color:var(--muted)">Checking links</span>'}</td></tr>`).join("")}</tbody>
      </table></div></div>`;
    app.querySelectorAll("[data-sheet]").forEach(a => a.addEventListener("click", e => {
      e.preventDefault(); clearFilters(); state.sheets.add(+a.dataset.sheet); location.hash = "";
    }));
    renderDeptBar();
  }

  function toggleFav(id) { favs.has(id) ? favs.delete(id) : favs.add(id); saveFavs(); }

  app.addEventListener("click", e => {
    const h = e.target.closest("[data-fav]");
    if (h) { e.preventDefault(); toggleFav(+h.dataset.fav); h.classList.toggle("on", favs.has(+h.dataset.fav)); }
  });

  let lastHash = null;
  function route() {
    const h = location.hash.slice(1);
    if (h.startsWith("item/")) renderItem(+h.slice(5));
    else if (h === "sheets") renderSheets();
    else if (h === "visual") renderVisual();
    else renderFeed(h === "favs" ? "favs" : "");
  }
  addEventListener("hashchange", () => {
    const wasFeed = !lastHash || lastHash === "" || lastHash === "favs";
    if (wasFeed) state.scroll = scrollY;
    lastHash = location.hash.slice(1);
    route();
    const nowFeed = lastHash === "" || lastHash === "favs";
    scrollTo(0, nowFeed ? state.scroll : 0);
  });

  $("#searchForm").addEventListener("submit", e => {
    e.preventDefault(); state.q = $("#q").value; resetPaging();
    if (location.hash && location.hash !== "#favs") location.hash = ""; else rerender();
  });
  $("#favLink").addEventListener("click", e => { e.preventDefault(); location.hash = "favs"; });

  // dark mode toggle: an explicit choice is remembered per browser; otherwise the system setting applies
  const root = document.documentElement;
  const isDark = () => root.dataset.theme ? root.dataset.theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
  const syncThemeBtn = () => {
    const b = $("#themeBtn"), dark = isDark();
    b.setAttribute("aria-label", dark ? "Switch to light mode" : "Switch to dark mode");
    b.title = dark ? "Light mode" : "Dark mode";
  };
  $("#themeBtn").addEventListener("click", () => {
    const next = isDark() ? "light" : "dark";
    root.dataset.theme = next;
    try { localStorage.setItem("ai-theme", next); } catch {}
    syncThemeBtn();
  });
  syncThemeBtn();

  $("#camBtn").addEventListener("click", openPhotoPicker);
  $("#vsClose").addEventListener("click", closePhotoPicker);
  $("#vsDialog").addEventListener("click", e => { if (e.target.id === "vsDialog") closePhotoPicker(); });
  addEventListener("keydown", e => { if (e.key === "Escape" && !$("#vsDialog").hidden) closePhotoPicker(); });
  $("#vsFile").addEventListener("change", e => searchBlob(e.target.files[0]));
  const drop = $("#vsDrop");
  ["dragenter", "dragover"].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.add("over"); }));
  ["dragleave", "drop"].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.remove("over"); }));
  drop.addEventListener("drop", e => searchBlob([...e.dataTransfer.files].find(f => f.type.startsWith("image/"))));
  // pasting an image anywhere on the site (outside text fields) runs a photo search
  addEventListener("paste", e => {
    if (e.target.closest?.("input, textarea") && $("#vsDialog").hidden) return;
    const f = [...(e.clipboardData?.files || [])].find(f => f.type.startsWith("image/"));
    if (f) { e.preventDefault(); searchBlob(f); }
  });

  app.innerHTML = `<div class="empty">Loading listings…</div>`;
  fetch("data/items.json", { cache: "no-cache" }).then(r => r.json()).then(d => {
    DB = d;
    DB.items.forEach(it => { byId.set(it.id, it); it._r = Math.random(); });
    $("#footStats").textContent = `${DB.items.length.toLocaleString()} listings from ${DB.sheets.length} spreadsheets · links checked ${DB.built}`;
    updateFavCount();
    lastHash = location.hash.slice(1);
    route();
  }).catch(() => { app.innerHTML = `<div class="empty">Couldn't load the listings file (data/items.json). Start the site with the local server, not by opening the file directly.</div>`; });
})();
