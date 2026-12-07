/* ============================================================
   Site editor — admin.html
   Edits the site's content files (js/content.js, js/photos.js,
   js/captions.js, js/legacy-photos.js, notes.json) and photos.
   Saves either straight into the site folder on this Mac
   (File System Access API: Chrome, Edge, Brave, Arc) or into a
   GitHub repository (which GitHub Pages publishes).
   ============================================================ */
(function () {
  "use strict";

  /* ---------------- state ---------------- */
  var st = {
    dir: null,                 // FileSystemDirectoryHandle for the site folder
    gh: { owner: "", repo: "", branch: "main", siteUrl: "" },
    token: "",
    site: null, photos: null, legacy: null, captions: null, notes: [],
    dirty: {},                 // path -> { text } | { blob } | { del: true }
    blobUrls: {},              // path -> object URL for not-yet-saved images
    slug: null,                // gallery shown in the Photos tab
    selected: null,            // { slug, kind: 'local'|'legacy', index }
    noteMode: false, pendingRef: null,
    previewPage: "index", previewSlug: "",
    busy: false
  };
  var $ = function (id) { return document.getElementById(id); };
  var preview = $("preview");
  var MAX_SIDE = 2000, THUMB_SIDE = 700;
  var IMG_EXT = /\.(jpe?g|png|webp|gif|avif)$/i;

  /* ---------------- small helpers ---------------- */
  function el(tag, attrs, children) {
    var e = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      if (k === "class") e.className = attrs[k];
      else if (k === "text") e.textContent = attrs[k];
      else if (k === "html") e.innerHTML = attrs[k];
      else if (k.slice(0, 2) === "on") e.addEventListener(k.slice(2), attrs[k]);
      else if (attrs[k] !== null && attrs[k] !== undefined && attrs[k] !== false) e.setAttribute(k, attrs[k]);
    });
    (children || []).forEach(function (c) { if (c !== null && c !== undefined && c !== false) e.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
    return e;
  }
  var toastTimer;
  function toast(msg, isErr) {
    var t = $("toast"); t.textContent = msg; t.hidden = false; t.className = "toast" + (isErr ? " err" : "");
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.hidden = true; }, isErr ? 7000 : 3200);
  }
  function log(msg) {
    var l = $("publishLog"); l.hidden = false; l.textContent += (l.textContent ? "\n" : "") + msg; l.scrollTop = l.scrollHeight;
  }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function getPath(obj, path) { return path.split(".").reduce(function (o, k) { return o == null ? o : o[k]; }, obj); }
  function setPath(obj, path, value) {
    var parts = path.split("."), o = obj;
    for (var i = 0; i < parts.length - 1; i++) { if (o[parts[i]] == null) o[parts[i]] = /^\d+$/.test(parts[i + 1]) ? [] : {}; o = o[parts[i]]; }
    o[parts[parts.length - 1]] = value;
  }
  function slugify(s) { return String(s).toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "gallery"; }
  function safeFileName(name) {
    var base = name.replace(/\.[^.]+$/, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "photo";
    return base;
  }
  function catIndex(slug) { var i = -1; (st.site.categories || []).forEach(function (c, j) { if (c.slug === slug) i = j; }); return i; }
  function catFor(slug) {
    var i = catIndex(slug); if (i >= 0) return st.site.categories[i];
    var hit = null;
    (st.site.categories || []).forEach(function (c) { (c.children || []).forEach(function (k) { if (k.slug === slug) hit = k; }); });
    return hit;
  }
  function parentOf(slug) { var hit = null; (st.site.categories || []).forEach(function (c) { (c.children || []).forEach(function (k) { if (k.slug === slug) hit = c; }); }); return hit; }
  function allSlugs() {
    var out = [];
    (st.site.categories || []).forEach(function (c) { out.push(c.slug); (c.children || []).forEach(function (k) { out.push(k.slug); }); });
    Object.keys(st.photos || {}).forEach(function (s) { if (out.indexOf(s) < 0 && (st.photos[s] || []).length) out.push(s); });
    Object.keys((st.legacy && st.legacy.sets) || {}).forEach(function (s) { if (out.indexOf(s) < 0) out.push(s); });
    return out;
  }
  function titleFor(slug) { var c = catFor(slug); return c ? c.title : slug.replace(/[-_]+/g, " ").replace(/\b\w/g, function (m) { return m.toUpperCase(); }); }
  function legacyUrl(set, name, size) {
    var base = set.base || (st.legacy.base + set.page + "_files/");
    return encodeURI(base + "Media/" + name + "/" + (size === "full" ? name + ".jpg" : size + ".jpg"));
  }
  function localUrl(slug, file, thumb) {
    var p = "images/" + slug + "/" + (thumb ? "thumbs/" : "") + file;
    if (st.blobUrls[p]) return st.blobUrls[p];
    if (st.dir || !st.gh.siteUrl) return p;
    return st.gh.siteUrl.replace(/\/?$/, "/") + p;
  }
  function markDirty(path, entry) { st.dirty[path] = entry; st.doneText = ""; updateStatus(); }
  function dirtyCount() { return Object.keys(st.dirty).length; }
  function updateStatus() {
    var n = dirtyCount(), s = $("status");
    var canSave = !!(st.dir || (st.gh.owner && st.gh.repo && st.token));
    if (!canSave) { s.textContent = n ? n + " unsaved — choose where to save in Settings" : "Preview only — choose where to save in Settings"; s.className = "status" + (n ? " dirty" : ""); }
    else if (st.busyText) { s.textContent = st.busyText; s.className = "status dirty"; }
    else if (n) { s.textContent = n + (n === 1 ? " unsaved change" : " unsaved changes"); s.className = "status dirty"; }
    else { s.textContent = st.doneText || "All saved"; s.className = "status ok"; }
    $("saveBtn").disabled = !(n && canSave) || st.busy;
    $("publishBtn").hidden = !(st.dir && st.gh.owner && st.gh.repo && st.token);
    $("publishBtn").disabled = !!st.busy;
    $("publishBtn").textContent = st.busyText && /^Publishing/.test(st.busyText) ? "Publishing…" : "Publish";
  }
  window.addEventListener("beforeunload", function (e) { if (dirtyCount()) { e.preventDefault(); e.returnValue = ""; } });

  /* ---------------- serializers (what gets written to the files) ---------------- */
  function stripPrivate(o) {
    if (Array.isArray(o)) return o.map(stripPrivate);
    if (o && typeof o === "object") { var r = {}; Object.keys(o).forEach(function (k) { if (k[0] !== "_") r[k] = stripPrivate(o[k]); }); return r; }
    return o;
  }
  function serContent() {
    return "// LISA HAAS DESIGN & PAINT — SITE CONTENT\n// Edited with admin.html (the site editor). You can also edit it by hand:\n// change only the text between quotes and keep the commas.\n" +
      "window.SITE = " + JSON.stringify(stripPrivate(st.site), null, 2) + ";\n";
  }
  function serPhotos() {
    var out = ["// AUTO-GENERATED by the site editor (or 'Update photo lists.command') — one line per photo.", "window.PHOTOS = {"];
    Object.keys(st.photos).forEach(function (slug) {
      out.push("  " + JSON.stringify(slug) + ": [");
      (st.photos[slug] || []).forEach(function (f) { out.push("    " + JSON.stringify(typeof f === "string" ? f : f.f) + ","); });
      out.push("  ],");
    });
    out.push("};", "");
    return out.join("\n");
  }
  function serCaptions() {
    var out = ["// Captions: one line per photo,  \"gallery/filename.jpg\": \"Caption\",", "window.CAPTIONS = {"];
    Object.keys(st.captions).forEach(function (k) { if (st.captions[k]) out.push("  " + JSON.stringify(k) + ": " + JSON.stringify(st.captions[k]) + ","); });
    out.push("};", "");
    return out.join("\n");
  }
  function serLegacy() {
    var out = ["// Photos that still live on the OLD (iWeb) site. One line per photo; delete a line to remove a photo.", "window.LEGACY = {", "  base: " + JSON.stringify(st.legacy.base || "") + ",", "  sets: {"];
    Object.keys(st.legacy.sets).forEach(function (slug) {
      var set = st.legacy.sets[slug];
      out.push("    " + JSON.stringify(slug) + ": { " + (set.base ? "base: " + JSON.stringify(set.base) : "page: " + JSON.stringify(set.page)) + ", photos: [");
      (set.photos || []).forEach(function (p) {
        if (typeof p === "string") out.push("      " + JSON.stringify(p) + ",");
        else out.push("      { f: " + JSON.stringify(p.f) + (p.c ? ", c: " + JSON.stringify(p.c) : "") + " },");
      });
      out.push("    ]},");
    });
    out.push("  }", "};", "");
    return out.join("\n");
  }
  function touchContent() { markDirty("js/content.js", { text: serContent }); }
  function touchPhotos() { markDirty("js/photos.js", { text: serPhotos }); }
  function touchCaptions() { markDirty("js/captions.js", { text: serCaptions }); }
  function touchLegacy() { markDirty("js/legacy-photos.js", { text: serLegacy }); }
  function touchNotes() { markDirty("notes.json", { text: function () { return JSON.stringify(st.notes, null, 2) + "\n"; } }); try { localStorage.setItem("lhd-notes", JSON.stringify(st.notes)); } catch (e) {} }

  /* ---------------- loading data ---------------- */
  function evalData(code) {
    var w = {};
    try { new Function("window", code)(w); } catch (e) { throw new Error("Could not read a content file: " + e.message); }
    return w;
  }
  function useGlobals() {
    st.site = clone(window.SITE || {});
    st.photos = clone(window.PHOTOS || {});
    st.legacy = clone(window.LEGACY || { base: "", sets: {} });
    st.captions = clone(window.CAPTIONS || {});
    try { st.notes = JSON.parse(localStorage.getItem("lhd-notes") || "[]"); } catch (e) { st.notes = []; }
  }
  function applyLoaded(files) {
    var w = evalData(files["js/content.js"] + "\n" + files["js/photos.js"] + "\n" + files["js/captions.js"] + "\n" + (files["js/legacy-photos.js"] || ""));
    st.site = w.SITE || {}; st.photos = w.PHOTOS || {}; st.legacy = w.LEGACY || { base: "", sets: {} }; st.captions = w.CAPTIONS || {};
    if (files["notes.json"]) { try { st.notes = JSON.parse(files["notes.json"]); } catch (e) {} }
    st.dirty = {}; st.blobUrls = {};
    snapshot();
  }
  // What the editor last loaded/saved, so outside changes (e.g. made by Claude) can be merged, not overwritten.
  var DATA = { "js/content.js": ["SITE", "site"], "js/photos.js": ["PHOTOS", "photos"], "js/captions.js": ["CAPTIONS", "captions"], "js/legacy-photos.js": ["LEGACY", "legacy"] };
  st.orig = {}; st.diskMtime = {};
  function snapshot() { Object.keys(DATA).forEach(function (p) { st.orig[p] = clone(st[DATA[p][1]] || {}); }); }
  async function fsMtime(path) {
    try { var i = path.lastIndexOf("/"), d = i >= 0 ? await fsDir(path.slice(0, i)) : st.dir; return (await (await d.getFileHandle(path.slice(i + 1))).getFile()).lastModified; } catch (e) { return 0; }
  }
  async function recordMtimes() { for (var p in DATA) st.diskMtime[p] = await fsMtime(p); }
  async function changedOnDisk() {
    var out = [];
    for (var p in DATA) { var m = await fsMtime(p); if (m && st.diskMtime[p] && m !== st.diskMtime[p]) out.push(p); }
    return out;
  }
  // Keep the newer file from disk, and put back only the parts changed in the editor.
  function mergeKeys(disk, cur, orig) {
    var out = clone(disk || {});
    var keys = {}; Object.keys(cur || {}).concat(Object.keys(orig || {})).forEach(function (k) { keys[k] = 1; });
    Object.keys(keys).forEach(function (k) {
      if (JSON.stringify((cur || {})[k]) === JSON.stringify((orig || {})[k])) return;   // untouched here
      if (cur && k in cur) out[k] = clone(cur[k]); else delete out[k];
    });
    return out;
  }
  async function mergeOutsideChanges() {
    var changed = await changedOnDisk();
    for (var i = 0; i < changed.length; i++) {
      var p = changed[i], g = DATA[p], w = {};
      try { new Function("window", await fsReadText(p))(w); } catch (e) { continue; }
      var disk = w[g[0]]; if (!disk) continue;
      var cur = st[g[1]], orig = st.orig[p];
      if (p === "js/legacy-photos.js") {
        var merged = clone(disk); merged.sets = mergeKeys(disk.sets, cur.sets, orig.sets);
        if (cur.base !== orig.base) merged.base = cur.base;
        st.legacy = merged;
      } else st[g[1]] = mergeKeys(disk, cur, orig);
      if (!st.dirty[p]) markDirty(p, { text: p === "js/content.js" ? serContent : p === "js/photos.js" ? serPhotos : p === "js/captions.js" ? serCaptions : serLegacy });
      log("Combined your edits with newer changes found in " + p + ".");
    }
    return changed.length;
  }
  async function refreshIfChanged() {
    if (!st.dir || st.busy || dirtyCount()) return;
    var changed = await changedOnDisk();
    if (!changed.length) return;
    try { await loadFromDir(); afterLoad("Loaded the newest saved version of the site."); } catch (e) {}
  }
  window.addEventListener("focus", function () { refreshIfChanged(); });
  document.addEventListener("visibilitychange", function () { if (!document.hidden) refreshIfChanged(); });
  async function loadFromDir() {
    var names = ["js/content.js", "js/photos.js", "js/captions.js", "js/legacy-photos.js", "notes.json"];
    var files = {};
    for (var i = 0; i < names.length; i++) {
      try { files[names[i]] = await fsReadText(names[i]); } catch (e) { files[names[i]] = names[i] === "notes.json" ? "" : (names[i] === "js/legacy-photos.js" ? "" : null); }
    }
    if (files["js/content.js"] == null) throw new Error("That folder doesn't look like the site: js/content.js is missing.");
    files["js/photos.js"] = files["js/photos.js"] || "window.PHOTOS={};";
    files["js/captions.js"] = files["js/captions.js"] || "window.CAPTIONS={};";
    applyLoaded(files);
    await recordMtimes();
  }
  async function loadFromGitHub() {
    var names = ["js/content.js", "js/photos.js", "js/captions.js", "js/legacy-photos.js", "notes.json"];
    var files = {};
    for (var i = 0; i < names.length; i++) {
      try { files[names[i]] = await ghReadText(names[i]); } catch (e) { if (names[i] === "js/content.js") throw e; files[names[i]] = ""; }
    }
    files["js/photos.js"] = files["js/photos.js"] || "window.PHOTOS={};";
    files["js/captions.js"] = files["js/captions.js"] || "window.CAPTIONS={};";
    applyLoaded(files);
  }

  /* ---------------- File System Access (site folder on this Mac) ---------------- */
  var idb = {
    open: function () { return new Promise(function (res, rej) { var r = indexedDB.open("lhd-editor", 1); r.onupgradeneeded = function () { r.result.createObjectStore("kv"); }; r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); }; }); },
    get: async function (k) { var db = await idb.open(); return new Promise(function (res) { var t = db.transaction("kv").objectStore("kv").get(k); t.onsuccess = function () { res(t.result); }; t.onerror = function () { res(null); }; }); },
    set: async function (k, v) { var db = await idb.open(); return new Promise(function (res) { var t = db.transaction("kv", "readwrite").objectStore("kv").put(v, k); t.onsuccess = function () { res(true); }; t.onerror = function () { res(false); }; }); }
  };
  async function fsDir(path, create) {
    var parts = path.split("/").filter(Boolean), d = st.dir;
    for (var i = 0; i < parts.length; i++) d = await d.getDirectoryHandle(parts[i], { create: !!create });
    return d;
  }
  async function fsReadText(path) {
    var i = path.lastIndexOf("/"), d = i >= 0 ? await fsDir(path.slice(0, i)) : st.dir;
    var fh = await d.getFileHandle(path.slice(i + 1));
    return (await fh.getFile()).text();
  }
  async function fsWrite(path, data) {
    var i = path.lastIndexOf("/"), d = i >= 0 ? await fsDir(path.slice(0, i), true) : st.dir;
    var fh = await d.getFileHandle(path.slice(i + 1), { create: true });
    var w = await fh.createWritable(); await w.write(data); await w.close();
  }
  async function fsDelete(path) {
    var i = path.lastIndexOf("/"), d = i >= 0 ? await fsDir(path.slice(0, i)) : st.dir;
    try { await d.removeEntry(path.slice(i + 1)); } catch (e) { /* already gone */ }
  }
  async function fsWalk(dir, prefix, out) {
    for await (var entry of dir.values()) {
      if (entry.name[0] === "." ) continue;
      var p = prefix + entry.name;
      if (entry.kind === "directory") await fsWalk(entry, p + "/", out);
      else out.push({ path: p, handle: entry });
    }
    return out;
  }
  async function pickDir() {
    if (!window.showDirectoryPicker) { toast("This browser can't save to a folder. Use Chrome, Edge, Brave or Arc for folder editing, or set up GitHub.", true); return; }
    try {
      var h = await window.showDirectoryPicker({ mode: "readwrite", id: "lhd-site" });
      await connectDir(h, true);
    } catch (e) { if (e.name !== "AbortError") toast(e.message, true); }
  }
  async function connectDir(handle, save) {
    st.dir = handle;
    try { await loadFromDir(); }
    catch (e) { st.dir = null; toast(e.message, true); $("dirStatus").textContent = ""; return; }
    if (save) await idb.set("dir", handle);
    $("dirStatus").textContent = "Connected: " + handle.name;
    $("setupCard").hidden = true;
    afterLoad("Folder connected: " + handle.name);
  }
  async function tryReconnectDir() {
    var h = await idb.get("dir");
    if (!h) return false;
    try {
      var p = await h.queryPermission({ mode: "readwrite" });
      if (p === "granted") { await connectDir(h, false); return true; }
      $("dirStatus").innerHTML = "";
      $("dirStatus").appendChild(el("button", { class: "btn primary", type: "button", text: "Reconnect " + h.name, onclick: async function () {
        if (await h.requestPermission({ mode: "readwrite" }) === "granted") connectDir(h, false);
      } }));
      $("setupCard").hidden = true;
      showTab("settings");
      toast("Press “Reconnect " + h.name + "” to continue editing the folder.");
    } catch (e) {}
    return false;
  }

  /* ---------------- GitHub ---------------- */
  function ghBase() { return "https://api.github.com/repos/" + st.gh.owner + "/" + st.gh.repo + "/"; }
  async function gh(method, path, body, raw) {
    var res, tries = 0;
    for (;;) {
      res = await fetch(path.indexOf("https://") === 0 ? path : ghBase() + path, {
        method: method, headers: { Authorization: "Bearer " + st.token, Accept: raw ? "application/vnd.github.raw+json" : "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "Content-Type": "application/json" },
        body: body ? JSON.stringify(body) : undefined
      });
      var limited = res.status === 429 || (res.status === 403 && (res.headers.get("x-ratelimit-remaining") === "0" || res.headers.get("retry-after")));
      if (!limited && res.status === 403) { try { if (/secondary rate limit|abuse|too many/i.test(await res.clone().text())) limited = true; } catch (e) {} }
      if (limited && tries < 30) {
        var wait = parseInt(res.headers.get("retry-after") || "0", 10) || 60;
        log("GitHub asked us to pause (normal for big uploads). Waiting " + wait + " seconds, then carrying on…");
        var was = st.busyText; st.busyText = "Publishing: pausing for GitHub, " + wait + "s…"; updateStatus();
        await sleep(wait * 1000); st.busyText = was; updateStatus(); tries++; continue;
      }
      break;
    }
    if (!res.ok) {
      var msg = res.status + " " + res.statusText;
      try { var j = await res.json(); if (j.message) msg += ": " + j.message; } catch (e) {}
      if (/not accessible by personal access token/i.test(msg)) msg = "Your GitHub token is not allowed to make this change. On github.com, edit the token: Repository access must include this repository, and Contents must be \u201cRead and write\u201d (Pages too, for the hosting button).";
      var err = new Error(msg); err.status = res.status; throw err;
    }
    if (res.status === 204) return null;
    return raw ? res.text() : res.json();
  }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  async function ghReadText(path) { return gh("GET", "contents/" + encodeURIComponent(path).replace(/%2F/g, "/") + "?ref=" + encodeURIComponent(st.gh.branch), null, true); }
  function b64(buf) {
    var bytes = new Uint8Array(buf), s = "", CH = 0x8000;
    for (var i = 0; i < bytes.length; i += CH) s += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
    return btoa(s);
  }
  async function ghHead() {
    try { var r = await gh("GET", "git/ref/heads/" + st.gh.branch); return r.object.sha; }
    catch (e) {
      if (e.status === 409 || e.status === 404) {
        // empty repository: make the first commit through the contents API
        await gh("PUT", "contents/.nojekyll", { message: "Start site", content: "", branch: st.gh.branch });
        var r2 = await gh("GET", "git/ref/heads/" + st.gh.branch); return r2.object.sha;
      }
      throw e;
    }
  }
  // files: [{path, text|blob|bytes, del}]  ->  one commit
  async function ghCommit(files, message, onProgress) {
    var head = await ghHead();
    var headCommit = await gh("GET", "git/commits/" + head);
    var tree = [];
    for (var i = 0; i < files.length; i++) {
      var f = files[i];
      if (onProgress) onProgress(i + 1, files.length, f.path);
      if (f.del) { tree.push({ path: f.path, mode: "100644", type: "blob", sha: null }); continue; }
      var blob, t0 = Date.now();
      if (f.text !== undefined) blob = await gh("POST", "git/blobs", { content: f.text, encoding: "utf-8" });
      else { var bytes = f.bytes || await f.blob.arrayBuffer(); blob = await gh("POST", "git/blobs", { content: b64(bytes), encoding: "base64" }); }
      tree.push({ path: f.path, mode: "100644", type: "blob", sha: blob.sha });
      if (files.length > 30) { var spent = Date.now() - t0; if (spent < 950) await sleep(950 - spent); }   // at most ~60 uploads a minute (GitHub allows 80)
    }
    var newTree = await gh("POST", "git/trees", { base_tree: headCommit.tree.sha, tree: tree });
    var commit = await gh("POST", "git/commits", { message: message, tree: newTree.sha, parents: [head] });
    await gh("PATCH", "git/refs/heads/" + st.gh.branch, { sha: commit.sha, force: false });
    return commit.sha;
  }
  async function gitBlobSha(bytes) {
    if (!(window.crypto && crypto.subtle)) return null;
    var header = new TextEncoder().encode("blob " + bytes.byteLength + "\0");
    var all = new Uint8Array(header.length + bytes.byteLength); all.set(header, 0); all.set(new Uint8Array(bytes), header.length);
    var d = await crypto.subtle.digest("SHA-1", all);
    return Array.prototype.map.call(new Uint8Array(d), function (b) { return ("0" + b.toString(16)).slice(-2); }).join("");
  }
  // sitemap.xml lists every page and gallery so Google finds them all; robots.txt points Google to it
  // and keeps the editor itself out of search results. Both are rewritten on each publish.
  function siteBase() { return String(st.site.siteUrl || "https://lisahaasdesign.com/").replace(/\/?$/, "/"); }
  function sitemapXml() {
    var base = siteBase(), urls = [""], seen = {};
    function add(href) { if (!href || /^(https?:|mailto:|tel:|#)/i.test(href) || /admin\.html/.test(href)) return; href = href.replace(/#.*$/, "").replace(/^index\.html$/, ""); if (seen[href]) return; seen[href] = 1; urls.push(href); }
    seen[""] = 1;
    (st.site.nav || []).forEach(function (n) { add(n.href); });
    ["gallery.html", "services.html", "contact.html", "reviews.html", "press.html"].forEach(add);
    function has(c) { return (st.photos[c.slug] || []).length || ((st.legacy.sets[c.slug] || {}).photos || []).length || (c.children || []).some(function (k) { return !k.hidden && (st.photos[k.slug] || []).length; }); }
    (st.site.categories || []).forEach(function (c) {
      if (c.hidden || !has(c)) return;
      add("gallery.html?c=" + encodeURIComponent(c.slug));
      (c.children || []).forEach(function (k) { if (!k.hidden && (st.photos[k.slug] || []).length) add("gallery.html?c=" + encodeURIComponent(k.slug)); });
    });
    return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
      urls.map(function (p) { return "  <url><loc>" + String(base + p).replace(/&/g, "&amp;").replace(/</g, "&lt;") + "</loc></url>"; }).join("\n") + "\n</urlset>\n";
  }
  function robotsTxt() { return "User-agent: *\nDisallow: /admin.html\n\nSitemap: " + siteBase() + "sitemap.xml\n"; }
  async function writeIfChanged(path, text) {
    var old = null; try { old = await fsReadText(path); } catch (e) {}
    if (old !== text) await fsWrite(path, text);
  }
  // Local folder -> GitHub: upload what differs, delete what is gone.
  async function publishFolder() {
    if (!st.dir) return;
    if (st.busy) { toast("Publishing is already running. Its progress shows at the top of the editor."); return; }
    if (dirtyCount()) { toast("Save first, then publish.", true); return; }
    if (!(await ensureFolderPermission())) return;
    st.busy = true; st.doneText = ""; st.busyText = "Publishing: reading the folder…"; updateStatus(); $("publishLog").textContent = ""; showTab("settings");
    try { $("publishLog").hidden = false; $("publishLog").scrollIntoView({ block: "start", behavior: "smooth" }); } catch (e) {}
    try {
      try { await writeIfChanged("sitemap.xml", sitemapXml()); await writeIfChanged("robots.txt", robotsTxt()); } catch (e) { log("Couldn't update the site map: " + e.message); }
      log("Reading the folder…");
      var local = await fsWalk(st.dir, "", []);
      log(local.length + " files in the folder. Checking what GitHub already has…");
      var head = await ghHead();
      var remote = {}, rt = await gh("GET", "git/trees/" + head + "?recursive=1");
      (rt.tree || []).forEach(function (t) { if (t.type === "blob") remote[t.path] = t.sha; });
      var changes = [], keep = {};
      for (var i = 0; i < local.length; i++) {
        var f = local[i]; keep[f.path] = true;
        var file = await f.handle.getFile();
        if (file.size > 20 * 1024 * 1024) { log("Skipping " + f.path + " (over 20 MB)"); continue; }
        var bytes = await file.arrayBuffer();
        var sha = await gitBlobSha(bytes);
        if (sha && remote[f.path] === sha) continue;
        changes.push({ path: f.path, bytes: bytes });
      }
      Object.keys(remote).forEach(function (p) {
        if (!keep[p] && !/^CNAME$/.test(p) && !/(^|\/)\./.test(p)) changes.push({ path: p, del: true });   // never delete hidden files (.nojekyll, .gitattributes…): the folder walk skips them
      });
      if (!changes.length) { log("Nothing to publish: GitHub already matches the folder."); toast("Already published: your new site is up to date."); st.doneText = "Published ✓"; return; }
      // photos first, then pages / words / styles (so the site never points at a photo that isn't there yet), removals last
      function rank(ch) { return ch.del ? 2 : /^images\//.test(ch.path) ? 0 : 1; }
      changes.sort(function (a, b) { return rank(a) - rank(b); });
      var ups = changes.filter(function (c) { return !c.del; }).length, dels = changes.length - ups;
      log(ups + " files to upload, " + dels + " to remove." + (ups > 300 ? " That is a lot for the web editor: expect it to take a while (about 1 file a second). For very large batches GitHub Desktop is faster." : ""));
      var CHUNK = 120;
      for (var c = 0; c < changes.length; c += CHUNK) {
        var part = changes.slice(c, c + CHUNK);
        await ghCommit(part, "Publish from site editor (" + part.length + " files)", function (n, total, p) {
          if (!/pausing/.test(st.busyText || "")) { st.busyText = "Publishing " + (c + n) + " of " + changes.length + "…"; updateStatus(); }
          if (n % 10 === 0 || n === total) log("  " + (c + n) + " / " + changes.length + "  " + p);
        });
      }
      log("Published. GitHub Pages usually shows the change within a minute or two.");
      toast("Published! Your new site updates within a minute or two.");
      st.doneText = "Published ✓";
    } catch (e) { log("Error: " + e.message); toast("Publish stopped: " + e.message + " Press Publish again to carry on from where it stopped.", true); st.doneText = ""; }
    finally { st.busy = false; st.busyText = ""; updateStatus(); }
  }

  /* ---------------- saving ---------------- */
  // Chrome can quietly take back the editor's permission to the folder after a while.
  // Ask again — this runs straight from the Save / Publish click, which Chrome requires.
  async function ensureFolderPermission() {
    if (!st.dir || !st.dir.queryPermission) return true;
    var o = { mode: "readwrite" };
    try { if (await st.dir.queryPermission(o) === "granted") return true; } catch (e) {}
    try { if (await st.dir.requestPermission(o) === "granted") return true; } catch (e) {}
    toast("The editor needs permission to use your " + st.dir.name + " folder. Click the button again and choose “Allow”. Your changes are still here.", true);
    return false;
  }
  function permissionHint(e) {
    return /not allowed|NotAllowed|permission/i.test((e && (e.name + " " + e.message)) || "") ? " Click it again and choose “Allow” when Chrome asks. Your changes are still here." : "";
  }
  async function save() {
    if (!dirtyCount() || st.busy) return;
    if (st.dir && !(await ensureFolderPermission())) return;
    st.busy = true; updateStatus();
    var paths = Object.keys(st.dirty);
    try {
      if (st.dir) {
        if (await mergeOutsideChanges()) { paths = Object.keys(st.dirty); toast("Newer changes were found in the folder and combined with yours."); }
        for (var i = 0; i < paths.length; i++) {
          var d = st.dirty[paths[i]];
          if (d.del) await fsDelete(paths[i]);
          else if (d.text) await fsWrite(paths[i], typeof d.text === "function" ? d.text() : d.text);
          else if (d.blob) await fsWrite(paths[i], d.blob);
        }
      } else if (st.gh.owner && st.gh.repo && st.token) {
        var files = paths.map(function (p) { var d = st.dirty[p]; return d.del ? { path: p, del: true } : d.text ? { path: p, text: typeof d.text === "function" ? d.text() : d.text } : { path: p, blob: d.blob }; });
        var what = paths.filter(function (p) { return /^images\//.test(p) && !/thumbs\//.test(p); }).length;
        await ghCommit(files, "Site editor: " + (what ? what + " photo" + (what === 1 ? "" : "s") + " and " : "") + "content update", function (n, total, p) { $("status").textContent = "Saving " + n + " / " + total + "…"; });
      } else { toast("Choose where to save in Settings first.", true); return; }
      st.dirty = {};
      snapshot(); if (st.dir) await recordMtimes();
      Object.keys(st.blobUrls).forEach(function (p) { URL.revokeObjectURL(st.blobUrls[p]); });
      st.blobUrls = {};
      toast(st.dir ? "Saved to the site folder." : "Saved and published. Live in about a minute.");
      sendRender();
      renderAllPanels();
    } catch (e) { toast("Save didn't go through: " + e.message + permissionHint(e), true); }
    finally { st.busy = false; updateStatus(); }
  }

  /* ---------------- preview bridge ---------------- */
  function sendRender() {
    try { preview.contentWindow.postMessage({ type: "render", site: stripPrivate(st.site), photos: st.photos, legacy: st.legacy, captions: st.captions, blobs: st.blobUrls }, "*"); } catch (e) {}
  }
  function go(href) { preview.src = href + (href.indexOf("?") >= 0 ? "&" : "?") + "edit=1"; }
  window.addEventListener("message", function (e) {
    if (e.source !== preview.contentWindow) return;
    var m = e.data || {};
    if (m.type === "ready") {
      st.previewPage = m.page; st.previewSlug = m.slug || "";
      sendRender();
      if (st.noteMode) preview.contentWindow.postMessage({ type: "noteMode", on: true }, "*");
      document.querySelectorAll(".pages [data-go]").forEach(function (b) { b.classList.toggle("current", b.getAttribute("data-go").indexOf(m.page === "index" ? "index" : m.page) === 0); });
      $("goGallery").value = m.page === "gallery" ? m.slug : "";
      if (m.page === "gallery" && m.slug && m.slug !== st.slug) { st.slug = m.slug; $("gallerySelect").value = m.slug; renderPhotos(); showTab("photos"); }
    } else if (m.type === "edit") {
      var cur = getPath(st.site, m.path);
      if (cur !== m.value) { setPath(st.site, m.path, m.value); touchContent(); if (/^categories\.\d+\.(children\.\d+\.)?title$/.test(m.path)) { fillGallerySelects(); renderGalleryList(); } if (/^reviews\./.test(m.path)) renderReviewsAdmin(); if (/^press\./.test(m.path)) renderPressAdmin(); }
    } else if (m.type === "select") {
      st.slug = m.slug; $("gallerySelect").value = m.slug;
      st.selected = { slug: m.slug, kind: m.kind, index: localIndexFromCombined(m.slug, m.kind, m.file) };
      renderPhotos(); showTab("photos");
    } else if (m.type === "note") {
      st.pendingRef = m.ref; setNoteMode(false); showTab("notes");
      $("noteForm").hidden = false; $("noteRef").textContent = refLabel(m.ref); $("noteText").value = ""; $("noteText").focus();
    }
  });
  function localIndexFromCombined(slug, kind, file) {
    var list = kind === "local" ? (st.photos[slug] || []) : ((st.legacy.sets[slug] || {}).photos || []);
    for (var i = 0; i < list.length; i++) { var n = typeof list[i] === "string" ? list[i] : list[i].f; if (n === file) return i; }
    return -1;
  }

  /* ---------------- tabs ---------------- */
  function showTab(name) {
    document.querySelectorAll(".tabs [role=tab]").forEach(function (b) { b.setAttribute("aria-selected", b.getAttribute("data-tab") === name ? "true" : "false"); });
    document.querySelectorAll(".tab").forEach(function (t) { t.hidden = t.getAttribute("data-tab") !== name; });
  }
  document.querySelectorAll(".tabs [role=tab]").forEach(function (b) { b.addEventListener("click", function () { showTab(b.getAttribute("data-tab")); }); });

  /* ---------------- photos tab ---------------- */
  function fillGallerySelects() {
    var sel = $("gallerySelect"), goSel = $("goGallery");
    sel.innerHTML = ""; goSel.innerHTML = '<option value="">Galleries…</option>';
    allSlugs().forEach(function (slug) {
      var c = catFor(slug), par = parentOf(slug), label = (par ? par.title + " \u203a " : "") + titleFor(slug) + (c && c.hidden ? " (hidden)" : "");
      sel.appendChild(el("option", { value: slug, text: label }));
      goSel.appendChild(el("option", { value: slug, text: label }));
    });
    if (!st.slug || allSlugs().indexOf(st.slug) < 0) st.slug = allSlugs()[0] || null;
    sel.value = st.slug;
  }
  function photoName(p) { return typeof p === "string" ? p : p.f; }
  function renderPhotos() {
    var slug = st.slug; if (!slug) return;
    var cat = catFor(slug);
    var local = st.photos[slug] || [], set = st.legacy.sets[slug], legacy = set ? set.photos : [];
    $("localCount").textContent = local.length ? "(" + local.length + ")" : "";
    $("legacyCount").textContent = legacy.length ? "(" + legacy.length + ")" : "(none)";
    $("localHint").hidden = !local.length;
    var lg = $("localGrid"); lg.innerHTML = "";
    if (!local.length) lg.appendChild(el("p", { class: "hint", text: "No photos of your own in this gallery yet. Drop some above." }));
    local.forEach(function (p, i) { lg.appendChild(thumbCard(slug, "local", i, photoName(p), cat)); });
    $("legacySection").hidden = !legacy.length;   // every old-site photo now lives in the folder
    var gg = $("legacyGrid"); gg.innerHTML = "";
    legacy.forEach(function (p, i) { gg.appendChild(thumbCard(slug, "legacy", i, photoName(p), cat, p)); });
    // selection banner
    var si = $("selectedInfo");
    var many = multiFor(slug).filter(function (n) { return local.some(function (p) { return photoName(p) === n; }); });
    if (many.length > 1) {
      si.hidden = false; si.innerHTML = "";
      var dest = el("select", { "aria-label": "Move to gallery" }, [el("option", { value: "", text: "Move to gallery…" })].concat(allSlugs().filter(function (s2) { return s2 !== slug; }).map(function (s2) {
        var par = parentOf(s2); return el("option", { value: s2, text: (par ? par.title + " \u203a " : "") + titleFor(s2) });
      })));
      dest.addEventListener("change", function () { if (dest.value) moveToGallery(slug, dest.value, many); });
      si.appendChild(el("strong", { text: many.length + " photos selected" }));
      si.appendChild(el("button", { class: "btn ghost", type: "button", text: "Move to start", onclick: function () { moveSelected(slug, "start"); } }));
      si.appendChild(el("button", { class: "btn ghost", type: "button", text: "Move to end", onclick: function () { moveSelected(slug, "end"); } }));
      si.appendChild(dest);
      si.appendChild(el("button", { class: "btn ghost", type: "button", text: "Remove", onclick: function () { removeSelected(slug, many); } }));
      si.appendChild(el("button", { class: "btn ghost", type: "button", text: "Clear selection", onclick: function () { st.multi = null; st.selected = null; renderPhotos(); } }));
    } else if (st.selected && st.selected.slug === slug && st.selected.index >= 0) {
      var list = st.selected.kind === "local" ? local : legacy, name = list[st.selected.index] ? photoName(list[st.selected.index]) : "";
      si.hidden = !name;
      si.innerHTML = "";
      si.appendChild(el("span", null, ["Selected: ", el("code", { text: name }), st.selected.kind === "legacy" ? " (old site)" : ""]));
      si.appendChild(el("button", { class: "btn ghost", type: "button", text: "Use in slideshow", onclick: function () { addHero(slug, st.selected.kind, name); } }));
      si.appendChild(el("button", { class: "btn ghost", type: "button", text: "Note", onclick: function () {
        st.pendingRef = { kind: "photo", slug: slug, index: st.selected.index, file: name, source: st.selected.kind, page: "gallery", pageSlug: slug };
        showTab("notes"); $("noteForm").hidden = false; $("noteRef").textContent = refLabel(st.pendingRef); $("noteText").value = ""; $("noteText").focus();
      } }));
    } else si.hidden = true;
  }
  function isCover(cat, kind, name, index) {
    if (!cat) return false;
    if (cat.cover) { var c = cat.cover.indexOf("/") >= 0 ? cat.cover.split("/").pop() : cat.cover; return c === name; }
    // no explicit cover: the first photo overall is the cover
    var hasLocal = (st.photos[cat.slug] || []).length > 0;
    return kind === "local" ? index === 0 : (!hasLocal && index === 0);
  }
  function thumbCard(slug, kind, index, name, cat, raw) {
    var src = kind === "local" ? localUrl(slug, name, true) : legacyUrl(st.legacy.sets[slug], name, "mip");
    var img = el("img", { src: src, alt: "", loading: "lazy", draggable: "true" });
    if (kind === "local") img.onerror = function () { img.onerror = null; img.src = localUrl(slug, name, false); };
    var capKey = slug + "/" + name;
    var caption = kind === "local" ? (st.captions[capKey] || "") : ((raw && typeof raw === "object" && raw.c) || st.captions[capKey] || "");
    var cover = isCover(cat, kind, name, index);
    var inMulti = kind === "local" && multiFor(slug).indexOf(name) >= 0 && multiFor(slug).length > 1;
    var card = el("div", { class: "thumb" + (cover ? " is-cover" : "") + (inMulti || (st.selected && st.selected.slug === slug && st.selected.kind === kind && st.selected.index === index) ? " selected" : ""), "data-index": index, "data-kind": kind }, [
      img,
      el("div", { class: "tools" }, [
        el("button", { type: "button", class: "star" + (cover ? " on" : ""), title: cover ? "This is the cover tile on the home page" : "Make this the cover tile", text: "★", onclick: function () { setCover(slug, kind, name); } }),
        el("button", { type: "button", class: "del", title: "Remove from this gallery", text: "✕", onclick: function () { removePhoto(slug, kind, index, name); } })
      ]),
      cover ? el("span", { class: "badge", text: "cover" }) : null,
      el("div", { class: "name", text: name, title: name }),
      el("input", { type: "text", placeholder: "Caption (optional)", value: caption, onchange: function (e) { setCaption(slug, kind, index, name, e.target.value); } })
    ]);
    img.addEventListener("click", function (e) {
      if (kind === "local") {
        var names = multiFor(slug).slice(), list = (st.photos[slug] || []).map(photoName);
        if (e.metaKey || e.ctrlKey) {
          var at = names.indexOf(name); if (at >= 0) names.splice(at, 1); else names.push(name);
          st.multi = { slug: slug, names: names, anchor: index };
        } else if (e.shiftKey && st.multi && st.multi.slug === slug && st.multi.anchor != null) {
          var a = Math.min(st.multi.anchor, index), b = Math.max(st.multi.anchor, index);
          list.slice(a, b + 1).forEach(function (n) { if (names.indexOf(n) < 0) names.push(n); });
          st.multi = { slug: slug, names: names, anchor: st.multi.anchor };
        } else st.multi = { slug: slug, names: [name], anchor: index };
      } else st.multi = null;
      st.selected = { slug: slug, kind: kind, index: index }; renderPhotos(); preview.contentWindow.postMessage({ type: "highlight", index: kind === "local" ? index : (st.photos[slug] || []).length + index }, "*"); });
    // drag to reorder within the same list
    img.addEventListener("dragstart", function (e) { e.dataTransfer.setData("text/plain", inMulti ? "multi:" + index : kind + ":" + index); e.dataTransfer.effectAllowed = "move"; card.classList.add("dragging"); });
    img.addEventListener("dragend", function () { card.classList.remove("dragging"); });
    card.addEventListener("dragover", function (e) { var d = e.dataTransfer.types.indexOf("text/plain") >= 0; if (!d) return; e.preventDefault(); var r = card.getBoundingClientRect(); var before = e.clientX < r.left + r.width / 2; card.classList.toggle("drop-before", before); card.classList.toggle("drop-after", !before); });
    card.addEventListener("dragleave", function () { card.classList.remove("drop-before", "drop-after"); });
    card.addEventListener("drop", function (e) {
      var data = e.dataTransfer.getData("text/plain"); card.classList.remove("drop-before", "drop-after");
      if (/^multi:\d+$/.test(data) && kind === "local") {
        e.preventDefault();
        var picked = multiFor(slug); if (picked.indexOf(name) >= 0) return;
        var rb = card.getBoundingClientRect(), bef = e.clientX < rb.left + rb.width / 2;
        var all = st.photos[slug], take = all.filter(function (p) { return picked.indexOf(photoName(p)) >= 0; });
        var rest = all.filter(function (p) { return picked.indexOf(photoName(p)) < 0; });
        var at2 = rest.findIndex(function (p) { return photoName(p) === name; }) + (bef ? 0 : 1);
        st.photos[slug] = rest.slice(0, at2).concat(take, rest.slice(at2));
        touchPhotos(); renderPhotos(); sendRender(); return;
      }
      if (!/^(local|legacy):\d+$/.test(data)) return;
      e.preventDefault();
      var parts = data.split(":"), fromKind = parts[0], from = +parts[1];
      if (fromKind !== kind || from === index) return;
      var r = card.getBoundingClientRect(), before = e.clientX < r.left + r.width / 2;
      var list = kind === "local" ? st.photos[slug] : st.legacy.sets[slug].photos;
      var item = list.splice(from, 1)[0];
      var to = index - (from < index ? 1 : 0) + (before ? 0 : 1);
      list.splice(to, 0, item);
      if (kind === "local") touchPhotos(); else touchLegacy();
      st.selected = { slug: slug, kind: kind, index: to };
      renderPhotos(); sendRender();
    });
    return card;
  }
  function setCover(slug, kind, name) {
    var c = catFor(slug); if (!c) { toast("This gallery isn't in content.js yet; add it in the Galleries tab first.", true); return; }
    c.cover = name; touchContent(); renderPhotos(); renderGalleryList(); sendRender();
  }
  function setCaption(slug, kind, index, name, value) {
    value = value.trim();
    if (kind === "legacy") {
      var list = st.legacy.sets[slug].photos, p = list[index];
      list[index] = value ? { f: name, c: value } : name; touchLegacy();
    } else {
      if (value) st.captions[slug + "/" + name] = value; else delete st.captions[slug + "/" + name];
      touchCaptions();
    }
    sendRender();
  }
  /* ---- several photos at once ---- */
  function multiFor(slug) { return st.multi && st.multi.slug === slug ? st.multi.names : []; }
  function moveSelected(slug, where) {
    var names = multiFor(slug), all = st.photos[slug] || [];
    var take = all.filter(function (p) { return names.indexOf(photoName(p)) >= 0; });
    var rest = all.filter(function (p) { return names.indexOf(photoName(p)) < 0; });
    st.photos[slug] = where === "start" ? take.concat(rest) : rest.concat(take);
    touchPhotos(); renderPhotos(); sendRender();
    toast(take.length + " photos moved to the " + (where === "start" ? "start" : "end") + ". Press Save to keep the new order.");
  }
  function dropLocalFile(slug, name) {
    ["images/" + slug + "/" + name, "images/" + slug + "/thumbs/" + name].forEach(function (p) {
      if (st.dirty[p] && st.dirty[p].blob) { delete st.dirty[p]; if (st.blobUrls[p]) { URL.revokeObjectURL(st.blobUrls[p]); delete st.blobUrls[p]; } }
      else markDirty(p, { del: true });
    });
  }
  function removeSelected(slug, names) {
    if (!confirm("Remove these " + names.length + " photos from this gallery?\n\nThe files will be deleted from images/" + slug + "/ when you save.")) return;
    st.photos[slug] = (st.photos[slug] || []).filter(function (p) { return names.indexOf(photoName(p)) < 0; });
    names.forEach(function (n) { dropLocalFile(slug, n); delete st.captions[slug + "/" + n]; });
    touchPhotos(); touchCaptions && touchCaptions();
    var c = catFor(slug); if (c && names.indexOf(c.cover) >= 0) { delete c.cover; touchContent(); }
    st.multi = null; st.selected = null; renderPhotos(); sendRender(); updateStatus();
  }
  async function readPhotoBlob(path) {
    if (st.dirty[path] && st.dirty[path].blob) return st.dirty[path].blob;
    if (st.dir) { var i = path.lastIndexOf("/"), d = await fsDir(path.slice(0, i)); return await (await d.getFileHandle(path.slice(i + 1))).getFile(); }
    var r = await fetch(st.gh.siteUrl.replace(/\/?$/, "/") + path, { cache: "no-store" });
    if (!r.ok) throw new Error("couldn't read " + path); return await r.blob();
  }
  async function moveToGallery(slug, target, names) {
    var title = (parentOf(target) ? parentOf(target).title + " \u203a " : "") + titleFor(target);
    if (!confirm("Move these " + names.length + " photos to " + title + "?")) { renderPhotos(); return; }
    var taken = {}; (st.photos[target] || []).forEach(function (p) { taken[photoName(p)] = 1; });
    var moved = 0, failed = [];
    st.photos[target] = st.photos[target] || [];
    for (var k = 0; k < names.length; k++) {
      var n = names[k];
      $("status").textContent = "Moving " + (k + 1) + " of " + names.length + "\u2026";
      try {
        var full = await readPhotoBlob("images/" + slug + "/" + n), thumb;
        try { thumb = await readPhotoBlob("images/" + slug + "/thumbs/" + n); } catch (e) { thumb = full; }
        var dot = n.lastIndexOf("."), base = dot > 0 ? n.slice(0, dot) : n, ext = dot > 0 ? n.slice(dot) : ".jpg", nn = n, c2 = 2;
        while (taken[nn]) nn = base + "-" + (c2++) + ext;
        taken[nn] = 1;
        var np = "images/" + target + "/" + nn, nt = "images/" + target + "/thumbs/" + nn;
        markDirty(np, { blob: full }); markDirty(nt, { blob: thumb });
        st.blobUrls[np] = URL.createObjectURL(full); st.blobUrls[nt] = URL.createObjectURL(thumb);
        st.photos[target].push(nn);
        var cap = st.captions[slug + "/" + n]; if (cap) { st.captions[target + "/" + nn] = cap; delete st.captions[slug + "/" + n]; }
        st.photos[slug] = st.photos[slug].filter(function (p) { return photoName(p) !== n; });
        dropLocalFile(slug, n);
        var c = catFor(slug); if (c && c.cover === n) { delete c.cover; touchContent(); }
        moved++;
      } catch (e) { failed.push(n); }
    }
    touchPhotos(); if (typeof touchCaptions === "function") touchCaptions();
    st.multi = null; st.selected = null; renderPhotos(); renderGalleryList(); sendRender(); updateStatus();
    toast(moved + " photos moved to " + title + (failed.length ? "; couldn't move " + failed.join(", ") : "") + ". Press Save to keep the change.", !!failed.length);
  }
  function removePhoto(slug, kind, index, name) {
    if (!confirm("Remove " + name + " from this gallery?" + (kind === "local" ? "\n\nThe file will be deleted from images/" + slug + "/ when you save." : ""))) return;
    if (kind === "local") {
      st.photos[slug].splice(index, 1); touchPhotos();
      var full = "images/" + slug + "/" + name, th = "images/" + slug + "/thumbs/" + name;
      [full, th].forEach(function (p) {
        if (st.dirty[p] && (st.dirty[p].blob)) { delete st.dirty[p]; if (st.blobUrls[p]) { URL.revokeObjectURL(st.blobUrls[p]); delete st.blobUrls[p]; } }
        else markDirty(p, { del: true });
      });
      delete st.captions[slug + "/" + name];
    } else {
      st.legacy.sets[slug].photos.splice(index, 1); touchLegacy();
    }
    var c = catFor(slug); if (c && c.cover === name) { delete c.cover; touchContent(); }
    st.selected = null; renderPhotos(); sendRender(); updateStatus();
  }

  /* ---- adding photos ---- */
  async function decode(file) {
    try { return await createImageBitmap(file, { imageOrientation: "from-image" }); }
    catch (e) {
      return new Promise(function (res, rej) {
        var url = URL.createObjectURL(file), im = new Image();
        im.onload = function () { URL.revokeObjectURL(url); res(im); };
        im.onerror = function () { URL.revokeObjectURL(url); rej(new Error("This browser can't open " + file.name + (/\.heic$/i.test(file.name) ? " (HEIC). Export it as JPEG from Photos first." : "."))); };
        im.src = url;
      });
    }
  }
  function toJpeg(img, maxSide, quality) {
    var w = img.width || img.naturalWidth, hgt = img.height || img.naturalHeight;
    var s = Math.min(1, maxSide / Math.max(w, hgt));
    var cw = Math.max(1, Math.round(w * s)), ch = Math.max(1, Math.round(hgt * s));
    var c = document.createElement("canvas"); c.width = cw; c.height = ch;
    var ctx = c.getContext("2d"); ctx.fillStyle = "#1a0a16"; ctx.fillRect(0, 0, cw, ch); ctx.drawImage(img, 0, 0, cw, ch);
    return new Promise(function (res) { c.toBlob(function (b) { res(b); }, "image/jpeg", quality); });
  }
  function uniqueName(slug, base) {
    var taken = {};
    (st.photos[slug] || []).forEach(function (p) { taken[photoName(p).toLowerCase()] = 1; });
    Object.keys(st.dirty).forEach(function (p) { if (p.indexOf("images/" + slug + "/") === 0) taken[p.split("/").pop().toLowerCase()] = 1; });
    var name = base + ".jpg", n = 2;
    while (taken[name]) { name = base + "-" + (n++) + ".jpg"; }
    return name;
  }
  async function addFiles(fileList) {
    var slug = st.slug; if (!slug) { toast("Choose a gallery first.", true); return; }
    var files = Array.prototype.filter.call(fileList, function (f) { return /^image\//.test(f.type) || /\.(heic|heif|jpe?g|png|webp|gif)$/i.test(f.name); });
    if (!files.length) { toast("No photos found in what you dropped.", true); return; }
    var box = $("processing"); box.hidden = false;
    st.photos[slug] = st.photos[slug] || [];
    var added = 0, failed = [];
    for (var i = 0; i < files.length; i++) {
      box.textContent = "Preparing photo " + (i + 1) + " of " + files.length + " (" + files[i].name + ")…";
      try {
        var img = await decode(files[i]);
        var full = await toJpeg(img, MAX_SIDE, 0.86), thumb = await toJpeg(img, THUMB_SIDE, 0.82);
        if (img.close) img.close();
        var name = uniqueName(slug, safeFileName(files[i].name));
        var fp = "images/" + slug + "/" + name, tp = "images/" + slug + "/thumbs/" + name;
        markDirty(fp, { blob: full }); markDirty(tp, { blob: thumb });
        st.blobUrls[fp] = URL.createObjectURL(full); st.blobUrls[tp] = URL.createObjectURL(thumb);
        st.photos[slug].splice(added, 0, name);   // new photos go to the top, in the order dropped
        added++;
      } catch (e) { failed.push(files[i].name + " — " + e.message); }
    }
    if (added) touchPhotos();
    box.hidden = true;
    if (failed.length) toast("Could not add " + failed.length + ": " + failed.join("; "), true);
    else toast(added + (added === 1 ? " photo" : " photos") + " added. Press Save to keep them.");
    renderPhotos(); sendRender(); renderGalleryList();
  }
  var dz = $("dropZone");
  ["dragenter", "dragover"].forEach(function (ev) { dz.addEventListener(ev, function (e) { e.preventDefault(); dz.classList.add("over"); }); });
  ["dragleave", "drop"].forEach(function (ev) { dz.addEventListener(ev, function (e) { e.preventDefault(); dz.classList.remove("over"); }); });
  dz.addEventListener("drop", function (e) { if (e.dataTransfer.files && e.dataTransfer.files.length) addFiles(e.dataTransfer.files); });
  $("fileInput").addEventListener("change", function (e) { addFiles(e.target.files); e.target.value = ""; });
  $("gallerySelect").addEventListener("change", function (e) { st.slug = e.target.value; st.selected = null; renderPhotos(); go("gallery.html?c=" + encodeURIComponent(st.slug)); });

  /* ---------------- galleries tab ---------------- */
  // The short description Google shows under the page title in search results.
  function seoEditor(c) {
    var count = el("small", { class: "seo-count" });
    function upd(v) { var n = (v || "").length; count.textContent = n + " characters" + (n > 160 ? " (Google usually shows about 155)" : ""); }
    var ta = el("textarea", { rows: "3", maxlength: "300", placeholder: "One or two sentences: what it is, and where (e.g. Carmel, Monterey).",
      oninput: function (e) { upd(e.target.value); },
      onchange: function (e) { var v = e.target.value.replace(/\s+/g, " ").trim(); if (v) c.seo = v; else delete c.seo; touchContent(); } });
    ta.value = c.seo || ""; upd(ta.value);
    return el("details", { class: "seo-edit" }, [el("summary", { text: "Google description" + (c.seo ? "" : " (not written yet)") }), ta, count]);
  }
  function renderGalleryList() {
    var list = $("galleryList"); list.innerHTML = "";
    var cats = st.site.categories || [];
    cats.forEach(function (c, i) {
      var n = (st.photos[c.slug] || []).length + (((st.legacy.sets[c.slug] || {}).photos) || []).length;
      var coverName = c.cover || (st.photos[c.slug] && st.photos[c.slug][0] ? photoName(st.photos[c.slug][0]) : null);
      var coverSrc = "";
      if (coverName) coverSrc = IMG_EXT.test(coverName) ? localUrl(c.slug, coverName, true) : (st.legacy.sets[c.slug] ? legacyUrl(st.legacy.sets[c.slug], coverName, "mip") : "");
      else if (st.legacy.sets[c.slug] && st.legacy.sets[c.slug].photos[0]) coverSrc = legacyUrl(st.legacy.sets[c.slug], photoName(st.legacy.sets[c.slug].photos[0]), "mip");
      var titleInput = el("input", { type: "text", value: c.title, "aria-label": "Gallery name", onchange: function (e) { c.title = e.target.value.trim() || c.title; e.target.value = c.title; touchContent(); fillGallerySelects(); sendRender(); } });
      var item = el("div", { class: "gitem" + (c.hidden ? " hidden-cat" : ""), draggable: "true" }, [
        el("img", { src: coverSrc, alt: "" }),
        el("div", null, [el("div", { class: "t" }, [titleInput]), el("div", { class: "m", text: n + " photo" + (n === 1 ? "" : "s") + " · folder images/" + c.slug + (c.hidden ? " · hidden from home page" : "") }), seoEditor(c)]),
        el("div", { class: "ctl" }, [
          el("button", { type: "button", title: "Move up", text: "▲", onclick: function () { if (i > 0) { cats.splice(i - 1, 0, cats.splice(i, 1)[0]); touchContent(); renderGalleryList(); fillGallerySelects(); sendRender(); } } }),
          el("button", { type: "button", title: "Move down", text: "▼", onclick: function () { if (i < cats.length - 1) { cats.splice(i + 1, 0, cats.splice(i, 1)[0]); touchContent(); renderGalleryList(); fillGallerySelects(); sendRender(); } } }),
          el("button", { type: "button", title: c.hidden ? "Show on home page" : "Hide from home page", text: c.hidden ? "○" : "●", onclick: function () { c.hidden = !c.hidden; if (!c.hidden) delete c.hidden; touchContent(); renderGalleryList(); fillGallerySelects(); sendRender(); } }),
          el("button", { type: "button", title: "Open in the Photos tab", text: "↗", onclick: function () { st.slug = c.slug; $("gallerySelect").value = c.slug; renderPhotos(); showTab("photos"); go("gallery.html?c=" + encodeURIComponent(c.slug)); } }),
          el("button", { type: "button", title: "Remove this gallery (photos stay in their folder)", text: "✕", onclick: function () {
            if (!confirm("Remove the gallery “" + c.title + "” from the site?\n\nIts photos stay in images/" + c.slug + "/ and can be brought back by adding the gallery again with the same folder name.")) return;
            cats.splice(i, 1); touchContent(); renderGalleryList(); fillGallerySelects(); renderPhotos(); sendRender();
          } })
        ])
      ]);
      item.addEventListener("dragstart", function (e) { e.dataTransfer.setData("text/gallery", String(i)); });
      item.addEventListener("dragover", function (e) { if (e.dataTransfer.types.indexOf("text/gallery") >= 0) e.preventDefault(); });
      item.addEventListener("drop", function (e) { var from = +e.dataTransfer.getData("text/gallery"); if (isNaN(from) || from === i) return; e.preventDefault(); cats.splice(i, 0, cats.splice(from, 1)[0]); touchContent(); renderGalleryList(); fillGallerySelects(); sendRender(); });
      list.appendChild(item);
      if (c.children) renderProjects(list, c);
    });
    // folders that exist but have no entry
    Object.keys(st.photos).forEach(function (slug) {
      if (catFor(slug) || !(st.photos[slug] || []).length) return;
      list.appendChild(el("div", { class: "gitem" }, [el("div"), el("div", null, [el("div", { class: "t", text: titleFor(slug) }), el("div", { class: "m", text: "Folder images/" + slug + " isn't listed as a gallery yet (it shows at the end of the home page)." })]),
        el("div", { class: "ctl" }, [el("button", { type: "button", title: "Add as a gallery", text: "+", onclick: function () { st.site.categories.push({ slug: slug, title: titleFor(slug) }); touchContent(); renderGalleryList(); fillGallerySelects(); sendRender(); } })])]));
    });
  }
  // projects (sub-galleries) of one gallery, listed under it
  function renderProjects(list, parent) {
    var kids = parent.children;
    function changed() { touchContent(); renderGalleryList(); fillGallerySelects(); sendRender(); }
    kids.forEach(function (k, j) {
      var n = (st.photos[k.slug] || []).length;
      var coverName = k.cover || (n ? photoName(st.photos[k.slug][0]) : null);
      var nameInput = el("input", { type: "text", value: k.title, "aria-label": "Project name", onchange: function (e) { k.title = e.target.value.trim() || k.title; e.target.value = k.title; changed(); } });
      list.appendChild(el("div", { class: "gitem sub-item" + (k.hidden ? " hidden-cat" : "") }, [
        coverName ? el("img", { src: localUrl(k.slug, coverName, true), alt: "" }) : el("div", { class: "noimg" }),
        el("div", null, [el("div", { class: "t" }, [nameInput]), el("div", { class: "m", text: n + " photo" + (n === 1 ? "" : "s") + (k.hidden ? " · hidden" : n ? "" : " · shows on the site once it has photos") }), seoEditor(k)]),
        el("div", { class: "ctl" }, [
          el("button", { type: "button", title: "Move up", text: "▲", onclick: function () { if (j > 0) { kids.splice(j - 1, 0, kids.splice(j, 1)[0]); changed(); } } }),
          el("button", { type: "button", title: "Move down", text: "▼", onclick: function () { if (j < kids.length - 1) { kids.splice(j + 1, 0, kids.splice(j, 1)[0]); changed(); } } }),
          el("button", { type: "button", title: k.hidden ? "Show on the site" : "Hide from the site", text: k.hidden ? "○" : "●", onclick: function () { if (k.hidden) delete k.hidden; else k.hidden = true; changed(); } }),
          el("button", { type: "button", title: "Add photos to this project", text: "↗", onclick: function () { st.slug = k.slug; fillGallerySelects(); renderPhotos(); showTab("photos"); go("gallery.html?c=" + encodeURIComponent(k.slug)); } }),
          el("button", { type: "button", title: "Remove this project (photos stay in their folder)", text: "✕", onclick: function () {
            if (!confirm("Remove the project “" + k.title + "”?\n\nIts photos stay in images/" + k.slug + "/.")) return;
            kids.splice(j, 1); changed(); renderPhotos();
          } })
        ])
      ]));
    });
    list.appendChild(el("div", { class: "sub-add" }, [el("button", { type: "button", class: "btn ghost small", text: "+ Add a project to " + parent.title, onclick: function () {
      var base = slugify(parent.title), n = kids.length + 1, slug = base + "-" + n;
      while (catFor(slug)) slug = base + "-" + (++n);
      kids.push({ slug: slug, title: "Project " + (kids.length + 1) });
      st.photos[slug] = st.photos[slug] || [];
      changed();
      toast("Project added under " + parent.title + ". Type its name, then press ↗ to add photos.");
    } })]));
  }
  $("newGalleryBtn").addEventListener("click", function () {
    var title = $("newGalleryTitle").value.trim(); if (!title) return;
    var slug = slugify(title), n = 2, base = slug;
    while (catFor(slug)) slug = base + "-" + (n++);
    st.site.categories = st.site.categories || [];
    st.site.categories.push({ slug: slug, title: title });
    st.photos[slug] = st.photos[slug] || [];
    touchContent(); touchPhotos();
    $("newGalleryTitle").value = "";
    renderGalleryList(); fillGallerySelects(); st.slug = slug; $("gallerySelect").value = slug; renderPhotos(); sendRender();
    toast("Gallery “" + title + "” added. Drop photos into it in the Photos tab.");
    showTab("photos"); go("gallery.html?c=" + encodeURIComponent(slug));
  });
  $("newGalleryTitle").addEventListener("keydown", function (e) { if (e.key === "Enter") $("newGalleryBtn").click(); });

  /* ---------------- notes ---------------- */
  var FIELD_LABELS = { intro: "Home › opening statement", introNote: "Home › line under the statement", license: "License number", galleriesNote: "Home › note above the galleries",
    "services.heading": "Services › heading", "services.lead": "Services › introduction", "services.ratesHeading": "Services › rates heading", contactNote: "Contact › note",
    owner: "Contact › name", area: "Contact › area", phoneCell: "Contact › cell phone", phoneHome: "Contact › home phone", fax: "Contact › fax", email: "Contact › email" };
  function refLabel(ref) {
    if (!ref) return "";
    if (ref.kind === "text") {
      if (FIELD_LABELS[ref.path]) return FIELD_LABELS[ref.path];
      var m;
      if ((m = /^categories\.(\d+)\.(title|blurb)$/.exec(ref.path))) { var c = (st.site.categories || [])[+m[1]]; return "Gallery “" + (c ? c.title : m[1]) + "” › " + (m[2] === "title" ? "name" : "description"); }
      if ((m = /^categories\.(\d+)\.children\.(\d+)\.(title|blurb)$/.exec(ref.path))) { var pc = (st.site.categories || [])[+m[1]] || {}, kc = (pc.children || [])[+m[2]]; return "Project “" + (kc ? kc.title : m[2]) + "” in " + (pc.title || "") + " › " + (m[3] === "title" ? "name" : "description"); }
      if ((m = /^services\.items\.(\d+)$/.exec(ref.path))) return "Services › list item " + (+m[1] + 1) + (ref.text ? " (“" + ref.text + "…”)" : "");
      if ((m = /^services\.rates\.(\d+)\.(label|value|note)$/.exec(ref.path))) { var r = ((st.site.services || {}).rates || [])[+m[1]]; return "Services › rates › " + (r ? r.label : m[1]) + " › " + m[2]; }
      if ((m = /^services\.terms\.(\d+)$/.exec(ref.path))) return "Services › terms, paragraph " + (+m[1] + 1);
      if ((m = /^reviews\.items\.(\d+)\.(\w+)$/.exec(ref.path))) { var rv = (((st.site.reviews || {}).items) || [])[+m[1]]; return "Reviews › " + (rv ? rv.name : "review " + (+m[1] + 1)) + " › " + ({ text: "words", name: "name", project: "project" }[m[2]] || m[2]); }
      if (/^reviews\./.test(ref.path)) return "Reviews › " + ref.path.split(".").pop();
      if ((m = /^press\.items\.(\d+)\.(\w+)$/.exec(ref.path))) { var pa = (((st.site.press || {}).items) || [])[+m[1]]; return "Press › " + (pa ? (pa.headline || pa.outlet || "article " + (+m[1] + 1)) : "article " + (+m[1] + 1)) + " › " + ({ outlet: "publication", headline: "headline", date: "date", author: "writer", summary: "summary" }[m[2]] || m[2]); }
      if (/^press\./.test(ref.path)) return "Press › " + ref.path.split(".").pop();
      return ref.path;
    }
    if (ref.kind === "photo") return "Gallery “" + titleFor(ref.slug) + "” › photo " + (ref.index + 1) + " (" + ref.file + (ref.source === "legacy" ? ", old site" : "") + ")";
    if (ref.kind === "gallery") return "Home › gallery tile “" + titleFor(ref.slug) + "”";
    if (ref.kind === "press") { var pz = (((st.site.press || {}).items) || [])[ref.index]; return "Press › " + (pz ? (pz.headline || pz.outlet || "article " + (ref.index + 1)) : "article " + (ref.index + 1)); }
    if (ref.kind === "review") { var r2 = (((st.site.reviews || {}).items) || [])[ref.index]; return "Reviews › " + (r2 ? r2.name : "review " + (ref.index + 1)); }
    var page = { index: "Home", gallery: "Gallery “" + titleFor(ref.pageSlug || "") + "”", services: "Services", contact: "Contact", reviews: "Reviews", press: "Press" }[ref.page] || ref.page;
    return page + " › " + (ref.text ? "“" + ref.text + "”" : (ref.cls || ref.tag));
  }
  function setNoteMode(on) {
    st.noteMode = on; $("noteBtn").classList.toggle("on", on); $("noteBanner").hidden = !on;
    try { preview.contentWindow.postMessage({ type: "noteMode", on: on }, "*"); } catch (e) {}
  }
  $("noteBtn").addEventListener("click", function () { setNoteMode(!st.noteMode); if (st.noteMode) toast("Now click anything on the page."); });
  $("noteCancel").addEventListener("click", function () { setNoteMode(false); });
  $("noteSave").addEventListener("click", function () {
    var text = $("noteText").value.trim(); if (!text) { $("noteText").focus(); return; }
    st.notes.unshift({ id: Date.now().toString(36), when: new Date().toISOString(), ref: st.pendingRef, label: refLabel(st.pendingRef), text: text, done: false });
    st.pendingRef = null; $("noteForm").hidden = true; touchNotes(); renderNotes(); toast("Note saved. Save the site to keep it with the files, or copy the notes any time.");
  });
  $("noteDiscard").addEventListener("click", function () { st.pendingRef = null; $("noteForm").hidden = true; });
  function renderNotes() {
    var list = $("noteList"); list.innerHTML = "";
    var open = st.notes.filter(function (n) { return !n.done; }).length;
    $("noteCount").hidden = !open; $("noteCount").textContent = open;
    if (!st.notes.length) list.appendChild(el("p", { class: "hint", text: "No notes yet." }));
    st.notes.forEach(function (n) {
      list.appendChild(el("div", { class: "note" + (n.done ? " done" : "") }, [
        el("div", { class: "ref", text: n.label || refLabel(n.ref) }),
        el("div", { class: "txt", text: n.text }),
        el("div", { class: "meta" }, [
          new Date(n.when).toLocaleDateString(),
          el("button", { type: "button", text: n.done ? "Reopen" : "Done", onclick: function () { n.done = !n.done; touchNotes(); renderNotes(); } }),
          el("button", { type: "button", text: "Delete", onclick: function () { st.notes = st.notes.filter(function (x) { return x !== n; }); touchNotes(); renderNotes(); } })
        ])
      ]));
    });
  }
  function notesAsText() {
    var open = st.notes.filter(function (n) { return !n.done; });
    if (!open.length) return "";
    var lines = ["Notes from the site editor (" + open.length + "):"];
    open.slice().reverse().forEach(function (n, i) { lines.push((i + 1) + ". [" + (n.label || refLabel(n.ref)) + "] " + n.text); });
    return lines.join("\n");
  }
  $("copyNotes").addEventListener("click", async function () {
    var text = notesAsText(); if (!text) { toast("No open notes to copy."); return; }
    try { await navigator.clipboard.writeText(text); toast("Copied. Paste it into your chat with Claude."); }
    catch (e) { var ta = el("textarea", { style: "position:fixed;left:-9999px" }); ta.value = text; document.body.appendChild(ta); ta.select(); document.execCommand("copy"); ta.remove(); toast("Copied. Paste it into your chat with Claude."); }
  });
  $("clearDone").addEventListener("click", function () { st.notes = st.notes.filter(function (n) { return !n.done; }); touchNotes(); renderNotes(); });

  /* ---------------- settings ---------------- */
  function loadSettings() {
    try { var s = JSON.parse(localStorage.getItem("lhd-editor") || "{}"); if (s.gh) Object.assign(st.gh, s.gh); } catch (e) {}
    try { st.token = localStorage.getItem("lhd-editor-token") || ""; } catch (e) {}
    $("ghOwner").value = st.gh.owner; $("ghRepo").value = st.gh.repo; $("ghBranch").value = st.gh.branch || "main"; $("ghSite").value = st.gh.siteUrl; $("ghToken").value = st.token;
  }
  function saveSettings() {
    st.gh.owner = $("ghOwner").value.trim(); st.gh.repo = $("ghRepo").value.trim().replace(/\.git$/, ""); st.gh.branch = $("ghBranch").value.trim() || "main"; st.gh.siteUrl = $("ghSite").value.trim();
    st.token = $("ghToken").value.trim();
    try { localStorage.setItem("lhd-editor", JSON.stringify({ gh: st.gh })); if (st.token) localStorage.setItem("lhd-editor-token", st.token); else localStorage.removeItem("lhd-editor-token"); } catch (e) {}
    $("ghModeHint").textContent = st.dir ? "A folder is connected, so Save writes to the folder and Publish sends the whole folder to GitHub." : (st.gh.owner && st.token ? "No folder connected: Save goes straight to GitHub and is live within a minute or two." : "");
    updateStatus();
  }
  $("ghSave").addEventListener("click", async function () {
    saveSettings();
    if (!st.dir && st.gh.owner && st.gh.repo && st.token) {
      try { await loadFromGitHub(); $("setupCard").hidden = true; afterLoad("Connected to GitHub: " + st.gh.owner + "/" + st.gh.repo); }
      catch (e) { toast("Could not read the site from GitHub: " + e.message, true); }
    } else toast("Settings saved.");
  });
  $("ghTest").addEventListener("click", async function () {
    saveSettings(); $("ghStatus").textContent = "Testing…";
    try { var r = await gh("GET", ""); $("ghStatus").textContent = "Connected to " + r.full_name + (r.private ? " (private)" : "") + ". Default branch: " + r.default_branch + "."; }
    catch (e) { $("ghStatus").textContent = "Not connected: " + e.message; }
  });
  $("ghForget").addEventListener("click", function () { $("ghToken").value = ""; saveSettings(); toast("Token forgotten on this computer."); });
  $("ghPages").addEventListener("click", async function () {
    saveSettings(); $("ghStatus").textContent = "Turning on GitHub Pages…";
    try {
      await gh("POST", "pages", { source: { branch: st.gh.branch, path: "/" } });
      $("ghStatus").textContent = "GitHub Pages is on. The site will appear at https://" + st.gh.owner + ".github.io/" + st.gh.repo + "/ in a few minutes.";
      if (!$("ghSite").value) { $("ghSite").value = "https://" + st.gh.owner + ".github.io/" + st.gh.repo + "/"; saveSettings(); }
    } catch (e) {
      if (e.status === 409) $("ghStatus").textContent = "GitHub Pages is already on for this repository.";
      else $("ghStatus").textContent = "Could not turn it on from here (" + e.message + "). In GitHub: Settings › Pages › Branch: " + st.gh.branch + " / (root) › Save.";
    }
  });
  $("pickDir").addEventListener("click", pickDir);
  $("publishBtn").addEventListener("click", publishFolder);

  // logo
  $("logoInput").addEventListener("change", async function (e) {
    var f = e.target.files[0]; if (!f) return;
    var name = "logo." + (f.name.split(".").pop().toLowerCase().replace(/jpeg/, "jpg") || "png");
    var p = "images/site/" + name;
    markDirty(p, { blob: f }); st.blobUrls[p] = URL.createObjectURL(f);
    st.site.logo = p; touchContent(); $("logoPreview").src = st.blobUrls[p]; sendRender(); e.target.value = "";
  });
  // hero photos
  function heroSrc(ref) {
    if (/^(images\/|https?:)/.test(ref)) return st.blobUrls[ref] || ref;
    var i = ref.indexOf("/"), slug = ref.slice(0, i), name = ref.slice(i + 1);
    if (IMG_EXT.test(name)) return localUrl(slug, name, true);
    return st.legacy.sets[slug] ? legacyUrl(st.legacy.sets[slug], name, "mip") : "";
  }
  $("statementOnShow").addEventListener("change", function (e) {
    if (e.target.checked) st.site.statementOnSlideshow = true; else delete st.site.statementOnSlideshow;
    touchContent(); sendRender(); go("index.html");
  });
  function renderHero() {
    $("statementOnShow").checked = !!st.site.statementOnSlideshow;
    var list = $("heroList"); list.innerHTML = "";
    (st.site.heroPhotos || []).forEach(function (ref, i) {
      var item = el("div", { class: "hero-item", draggable: "true" }, [el("img", { src: heroSrc(ref), alt: "" }), el("small", { text: ref }), el("button", { class: "x", type: "button", title: "Remove from the slideshow", text: "✕", onclick: function () { removeHero(i); } })]);
      item.addEventListener("dragstart", function (e) { e.dataTransfer.setData("text/hero", String(i)); });
      item.addEventListener("dragover", function (e) { if (e.dataTransfer.types.indexOf("text/hero") >= 0) e.preventDefault(); });
      item.addEventListener("drop", function (e) { var from = +e.dataTransfer.getData("text/hero"); if (isNaN(from) || from === i) return; e.preventDefault(); var a = st.site.heroPhotos; a.splice(i, 0, a.splice(from, 1)[0]); touchContent(); renderHero(); sendRender(); });
      list.appendChild(item);
    });
    if (!(st.site.heroPhotos || []).length) list.appendChild(el("p", { class: "hint", text: "No slideshow photos yet: the home page starts with the logo and your statement." }));
  }
  var HERO_DIR = "images/site/slideshow/";
  function removeHero(i) {
    var ref = st.site.heroPhotos.splice(i, 1)[0]; touchContent();
    // a photo kept only for the slideshow is deleted from its folder on save
    if (ref && ref.indexOf(HERO_DIR) === 0 && st.site.heroPhotos.indexOf(ref) < 0) {
      if (st.dirty[ref] && st.dirty[ref].blob) { delete st.dirty[ref]; if (st.blobUrls[ref]) { URL.revokeObjectURL(st.blobUrls[ref]); delete st.blobUrls[ref]; } updateStatus(); }
      else markDirty(ref, { del: true });
    }
    renderHero(); sendRender();
  }
  async function addHeroFiles(fileList) {
    var files = Array.prototype.filter.call(fileList, function (f) { return /^image\//.test(f.type) || /\.(heic|heif|jpe?g|png|webp)$/i.test(f.name); });
    if (!files.length) return;
    st.site.heroPhotos = st.site.heroPhotos || [];
    var taken = {}; st.site.heroPhotos.forEach(function (r) { taken[r.toLowerCase()] = 1; });
    var added = 0, failed = [];
    for (var i = 0; i < files.length; i++) {
      $("status").textContent = "Preparing slideshow photo " + (i + 1) + " of " + files.length + "\u2026";
      try {
        var img = await decode(files[i]); var full = await toJpeg(img, MAX_SIDE, 0.86); if (img.close) img.close();
        var base = safeFileName(files[i].name), name = base + ".jpg", n = 2;
        while (taken[(HERO_DIR + name).toLowerCase()]) name = base + "-" + (n++) + ".jpg";
        var p = HERO_DIR + name; taken[p.toLowerCase()] = 1;
        markDirty(p, { blob: full }); st.blobUrls[p] = URL.createObjectURL(full);
        st.site.heroPhotos.push(p); added++;
      } catch (e) { failed.push(files[i].name); }
    }
    if (added) touchContent();
    renderHero(); sendRender(); updateStatus();
    if (failed.length) toast("Could not add: " + failed.join(", "), true); else toast(added + " added to the slideshow. Press Save to keep them.");
  }
  (function () {
    var dz = $("heroDrop"); if (!dz) return;
    ["dragenter", "dragover"].forEach(function (ev) { dz.addEventListener(ev, function (e) { if (e.dataTransfer && e.dataTransfer.types.indexOf("Files") >= 0) { e.preventDefault(); dz.classList.add("over"); } }); });
    ["dragleave", "drop"].forEach(function (ev) { dz.addEventListener(ev, function (e) { dz.classList.remove("over"); }); });
    dz.addEventListener("drop", function (e) { if (e.dataTransfer.files && e.dataTransfer.files.length) { e.preventDefault(); addHeroFiles(e.dataTransfer.files); } });
    $("heroInput").addEventListener("change", function (e) { addHeroFiles(e.target.files); e.target.value = ""; });
  })();
  function addHero(slug, kind, name) {
    st.site.heroPhotos = st.site.heroPhotos || [];
    var ref = slug + "/" + name;
    if (st.site.heroPhotos.indexOf(ref) >= 0) { toast("Already in the slideshow."); return; }
    st.site.heroPhotos.push(ref); touchContent(); renderHero(); sendRender(); toast("Added to the home-page slideshow.");
  }
  // menu
  function renderNav() {
    var list = $("navList"); list.innerHTML = "";
    (st.site.nav || []).forEach(function (item, i) {
      list.appendChild(el("div", { class: "kv" }, [
        el("input", { type: "text", value: item.label, placeholder: "Label", onchange: function (e) { item.label = e.target.value; touchContent(); sendRender(); } }),
        el("input", { type: "text", value: item.href, placeholder: "page.html or https://…", onchange: function (e) { item.href = e.target.value.trim(); touchContent(); sendRender(); } }),
        el("button", { class: "x", type: "button", text: "✕", title: "Remove", onclick: function () { st.site.nav.splice(i, 1); touchContent(); renderNav(); sendRender(); } })
      ]));
    });
  }
  // reviews
  function renderReviewsAdmin() {
    var list = $("reviewList"); if (!list) return; list.innerHTML = "";
    var R = st.site.reviews = st.site.reviews || { heading: "Reviews", intro: "", sources: [], items: [] };
    R.items = R.items || [];
    function changed() { touchContent(); renderReviewsAdmin(); sendRender(); }
    R.items.forEach(function (r, i) {
      var row = el("div", { class: "rv-admin" + (r.hidden ? " is-hidden" : "") }, [
        el("div", { class: "rv-admin-main" }, [
          el("input", { type: "text", value: r.name || "", placeholder: "Name", onchange: function (e) { r.name = e.target.value.trim(); changed(); } }),
          el("div", { class: "rv-admin-row" }, [
            el("select", { onchange: function (e) { r.source = e.target.value; changed(); } }, ["Houzz", "Google", "Houzz & Google", "Yelp", "Facebook", "Email", "Other"].map(function (o) { var op = el("option", { value: o, text: o }); if (o === r.source) op.selected = true; return op; })),
            el("select", { title: "Stars", onchange: function (e) { r.rating = +e.target.value; changed(); } }, [5, 4, 3, 2, 1].map(function (n) { var op = el("option", { value: n, text: n + "\u2605" }); if (n === +r.rating) op.selected = true; return op; })),
            el("input", { type: "text", value: r.date || "", placeholder: "Date", onchange: function (e) { r.date = e.target.value.trim(); changed(); } })
          ]),
          el("input", { type: "text", value: r.project || "", placeholder: "Project (optional)", onchange: function (e) { r.project = e.target.value.trim(); changed(); } }),
          el("div", { class: "muted", text: r.text ? (r.text.length > 70 ? r.text.slice(0, 70) + "\u2026" : r.text) : "No words yet \u2014 paste them on the Reviews page" })
        ]),
        el("div", { class: "rv-admin-ctl" }, [
          el("button", { class: "x", type: "button", title: "Move up", text: "\u25b2", onclick: function () { if (i > 0) { R.items.splice(i - 1, 0, R.items.splice(i, 1)[0]); changed(); } } }),
          el("button", { class: "x", type: "button", title: "Move down", text: "\u25bc", onclick: function () { if (i < R.items.length - 1) { R.items.splice(i + 1, 0, R.items.splice(i, 1)[0]); changed(); } } }),
          el("button", { class: "x", type: "button", title: r.hidden ? "Show on the site" : "Hide from the site", text: r.hidden ? "\u25cb" : "\u25cf", onclick: function () { if (r.hidden) delete r.hidden; else r.hidden = true; changed(); } }),
          el("button", { class: "x", type: "button", title: "Delete this review", text: "\u2715", onclick: function () { if (confirm("Delete the review from " + (r.name || "this reviewer") + "?")) { R.items.splice(i, 1); changed(); } } })
        ])
      ]);
      list.appendChild(row);
    });
  }
  $("reviewAdd").addEventListener("click", function () {
    var R = st.site.reviews = st.site.reviews || { heading: "Reviews", intro: "", sources: [], items: [] };
    R.items = R.items || []; R.items.unshift({ name: "New review", source: "Google", rating: 5, date: String(new Date().getFullYear()), project: "", text: "" });
    touchContent(); renderReviewsAdmin(); sendRender(); go("reviews.html"); toast("Added at the top. Click its words on the Reviews page to paste them.");
  });
  // press
  var PRESS_DIR = "images/press/";
  function pressData() {
    var PR = st.site.press = st.site.press || { heading: "Press", intro: "", items: [] };
    PR.items = PR.items || [];
    return PR;
  }
  function pressSrc(ref, thumb) {
    if (!ref) return "";
    if (ref.indexOf(PRESS_DIR) === 0) {
      var p = thumb && !/\.pdf$/i.test(ref) ? ref.replace(PRESS_DIR, PRESS_DIR + "thumbs/") : ref;
      if (st.blobUrls[p]) return st.blobUrls[p];
      if (st.blobUrls[ref]) return st.blobUrls[ref];
      return (st.dir || !st.gh.siteUrl) ? p : st.gh.siteUrl.replace(/\/?$/, "/") + p;
    }
    return heroSrc(ref);
  }
  function pressRefCount(ref) {
    var n = 0;
    pressData().items.forEach(function (it) { if (it.photo === ref) n++; (it.scans || []).forEach(function (s) { if (s === ref) n++; }); });
    return n;
  }
  // forget a press file that nothing uses any more (deleted from the folder on save)
  function dropPressFile(ref) {
    if (!ref || ref.indexOf(PRESS_DIR) !== 0 || pressRefCount(ref) > 0) return;
    [ref, /\.pdf$/i.test(ref) ? null : ref.replace(PRESS_DIR, PRESS_DIR + "thumbs/")].forEach(function (p) {
      if (!p) return;
      if (st.dirty[p] && st.dirty[p].blob) { delete st.dirty[p]; if (st.blobUrls[p]) { URL.revokeObjectURL(st.blobUrls[p]); delete st.blobUrls[p]; } }
      else markDirty(p, { del: true });
    });
    updateStatus();
  }
  function pressName(file, ext) {
    var base = safeFileName(file.name), taken = {};
    pressData().items.forEach(function (it) { [it.photo].concat(it.scans || []).forEach(function (r) { if (r) taken[r.toLowerCase()] = 1; }); });
    Object.keys(st.dirty).forEach(function (p) { taken[p.toLowerCase()] = 1; });
    var name = base + ext, n = 2;
    while (taken[(PRESS_DIR + name).toLowerCase()]) name = base + "-" + (n++) + ext;
    return PRESS_DIR + name;
  }
  // kind: "photo" (one picture of the work) or "scans" (pages of the article; images or PDFs)
  async function addPressFiles(item, fileList, kind) {
    var files = Array.prototype.filter.call(fileList, function (f) {
      return /^image\//.test(f.type) || /\.(heic|heif|jpe?g|png|webp|gif)$/i.test(f.name) || (kind === "scans" && (/pdf/.test(f.type) || /\.pdf$/i.test(f.name)));
    });
    if (!files.length) { toast(kind === "photo" ? "Choose a photo (JPG, PNG or HEIC)." : "Choose photos, scans or PDFs of the article.", true); return; }
    if (kind === "photo") files = files.slice(0, 1);
    var added = [], failed = [];
    for (var i = 0; i < files.length; i++) {
      var f = files[i];
      $("status").textContent = "Preparing " + (i + 1) + " of " + files.length + "…";
      try {
        if (/\.pdf$/i.test(f.name) || /pdf/.test(f.type)) {
          var pp = pressName(f, ".pdf");
          markDirty(pp, { blob: f }); st.blobUrls[pp] = URL.createObjectURL(f); added.push(pp);
          continue;
        }
        var img = await decode(f);
        var full = await toJpeg(img, kind === "photo" ? 1600 : MAX_SIDE, kind === "photo" ? 0.86 : 0.88);
        var thumb = await toJpeg(img, kind === "photo" ? 720 : 480, 0.82);
        if (img.close) img.close();
        var p = pressName(f, ".jpg"), tp = p.replace(PRESS_DIR, PRESS_DIR + "thumbs/");
        markDirty(p, { blob: full }); markDirty(tp, { blob: thumb });
        st.blobUrls[p] = URL.createObjectURL(full); st.blobUrls[tp] = URL.createObjectURL(thumb);
        added.push(p);
      } catch (e) { failed.push(f.name + " — " + e.message); }
    }
    if (added.length) {
      if (kind === "photo") { var old = item.photo; item.photo = added[0]; dropPressFile(old); }
      else item.scans = (item.scans || []).concat(added);
      touchContent();
    }
    renderPressAdmin(); sendRender(); updateStatus();
    if (failed.length) toast("Could not add: " + failed.join("; "), true);
    else if (added.length) toast((kind === "photo" ? "Photo added" : added.length + (added.length === 1 ? " page" : " pages") + " added") + ". Press Save to keep " + (added.length === 1 && kind === "photo" ? "it" : "them") + ".");
  }
  function pressFilePicker(label, accept, multiple, onFiles) {
    var input = el("input", { type: "file", accept: accept, hidden: "" });
    if (multiple) input.multiple = true;
    input.addEventListener("change", function (e) { if (e.target.files.length) onFiles(e.target.files); e.target.value = ""; });
    return el("label", { class: "btn small" }, [label, input]);
  }
  function renderPressAdmin() {
    var list = $("pressList"); if (!list) return; list.innerHTML = "";
    var PR = pressData();
    function changed(rerender) { touchContent(); if (rerender !== false) renderPressAdmin(); sendRender(); }
    PR.items.forEach(function (it, i) {
      function field(key, ph, type) {
        return el("input", { type: type || "text", value: it[key] || "", placeholder: ph, "aria-label": ph, onchange: function (e) { it[key] = e.target.value.trim(); changed(false); } });
      }
      var photoBox = el("div", { class: "pr-admin-photo" }, it.photo ? [
        el("img", { src: pressSrc(it.photo, true), alt: "" }),
        el("button", { class: "x", type: "button", title: "Remove this photo", text: "✕", onclick: function () { var old = it.photo; it.photo = ""; dropPressFile(old); changed(); } })
      ] : [el("span", { class: "muted", text: "No photo" })]);
      var scans = el("div", { class: "pr-admin-scans" }, (it.scans || []).map(function (s, k) {
        var thumb = /\.pdf$/i.test(s) ? el("span", { class: "pdf", text: "PDF" }) : el("img", { src: pressSrc(s, true), alt: "" });
        var cell = el("div", { class: "pr-admin-scan", draggable: "true", title: s.split("/").pop() + " — drag to reorder" }, [thumb,
          el("button", { class: "x", type: "button", title: "Remove this page", text: "✕", onclick: function () { it.scans.splice(k, 1); if (!it.scans.length) delete it.scans; dropPressFile(s); changed(); } })]);
        cell.addEventListener("dragstart", function (e) { e.dataTransfer.setData("text/prscan", i + ":" + k); });
        cell.addEventListener("dragover", function (e) { if (e.dataTransfer.types.indexOf("text/prscan") >= 0) e.preventDefault(); });
        cell.addEventListener("drop", function (e) {
          var v = (e.dataTransfer.getData("text/prscan") || "").split(":"); if (+v[0] !== i || isNaN(+v[1]) || +v[1] === k) return;
          e.preventDefault(); it.scans.splice(k, 0, it.scans.splice(+v[1], 1)[0]); changed();
        });
        return cell;
      }));
      var card = el("div", { class: "pr-admin" + (it.hidden ? " is-hidden" : "") }, [
        el("div", { class: "pr-admin-main" }, [
          el("div", { class: "pr-admin-row" }, [field("outlet", "Publication"), field("date", "Date, e.g. March 2025")]),
          field("headline", "Headline"),
          el("div", { class: "pr-admin-row" }, [field("author", "Writer"), field("url", "Link to the article (https://…)", "url")]),
          el("textarea", { rows: "2", placeholder: "One or two sentences about the article", "aria-label": "Summary", onchange: function (e) { it.summary = e.target.value.trim(); changed(false); } }, [it.summary || ""]),
          el("div", { class: "pr-admin-media" }, [
            el("div", null, [el("small", { class: "muted", text: "Photo of the work" }), photoBox,
              pressFilePicker(it.photo ? "Replace photo…" : "Add photo…", "image/*", false, function (files) { addPressFiles(it, files, "photo"); })]),
            el("div", null, [el("small", { class: "muted", text: "Scanned pages" + ((it.scans || []).length ? " (" + it.scans.length + ")" : "") }), scans,
              pressFilePicker("Add pages…", "image/*,application/pdf,.pdf", true, function (files) { addPressFiles(it, files, "scans"); })])
          ])
        ]),
        el("div", { class: "rv-admin-ctl" }, [
          el("button", { class: "x", type: "button", title: "Move up", text: "▲", onclick: function () { if (i > 0) { PR.items.splice(i - 1, 0, PR.items.splice(i, 1)[0]); changed(); } } }),
          el("button", { class: "x", type: "button", title: "Move down", text: "▼", onclick: function () { if (i < PR.items.length - 1) { PR.items.splice(i + 1, 0, PR.items.splice(i, 1)[0]); changed(); } } }),
          el("button", { class: "x", type: "button", title: it.hidden ? "Show on the site" : "Hide from the site", text: it.hidden ? "○" : "●", onclick: function () { if (it.hidden) delete it.hidden; else it.hidden = true; changed(); } }),
          el("button", { class: "x", type: "button", title: "Delete this article", text: "✕", onclick: function () {
            if (!confirm("Delete “" + (it.headline || it.outlet || "this article") + "” from the Press page?")) return;
            PR.items.splice(i, 1); [it.photo].concat(it.scans || []).forEach(dropPressFile); changed();
          } })
        ])
      ]);
      // drop photos straight onto an article to add them as pages
      card.addEventListener("dragover", function (e) { if (e.dataTransfer.types.indexOf("Files") >= 0) { e.preventDefault(); card.classList.add("over"); } });
      card.addEventListener("dragleave", function () { card.classList.remove("over"); });
      card.addEventListener("drop", function (e) { card.classList.remove("over"); if (e.dataTransfer.files && e.dataTransfer.files.length) { e.preventDefault(); addPressFiles(it, e.dataTransfer.files, "scans"); } });
      list.appendChild(card);
    });
    if (!PR.items.length) list.appendChild(el("p", { class: "hint", text: "No articles yet." }));
  }
  $("pressAdd").addEventListener("click", function () {
    var PR = pressData();
    PR.items.unshift({ outlet: "", headline: "", date: String(new Date().getFullYear()), author: "", summary: "", url: "", photo: "" });
    touchContent(); renderPressAdmin(); sendRender(); go("press.html");
    toast("Added at the top. Fill it in here, or click its words on the Press page.");
    var first = $("pressList").querySelector("input"); if (first) first.focus();
  });
  $("navAdd").addEventListener("click", function () { st.site.nav = st.site.nav || []; st.site.nav.push({ label: "New page", href: "new-page.html" }); touchContent(); renderNav(); });
  ["linkHouzz", "linkFacebook", "linkInstagram", "linkPress"].forEach(function (id) {
    $(id).addEventListener("change", function (e) { st.site.links = st.site.links || {}; st.site.links[id.replace("link", "").toLowerCase()] = e.target.value.trim(); touchContent(); sendRender(); });
  });

  /* ---------------- page navigation ---------------- */
  document.querySelectorAll(".pages [data-go]").forEach(function (b) { b.addEventListener("click", function () { go(b.getAttribute("data-go")); }); });
  $("goGallery").addEventListener("change", function (e) { if (e.target.value) { st.slug = e.target.value; $("gallerySelect").value = st.slug; renderPhotos(); go("gallery.html?c=" + encodeURIComponent(st.slug)); } });
  $("saveBtn").addEventListener("click", save);
  $("settingsBtn").addEventListener("click", function () { showTab("settings"); });
  document.addEventListener("keydown", function (e) { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") { e.preventDefault(); save(); } });

  /* ---------------- boot ---------------- */
  function renderAllPanels() {
    fillGallerySelects(); renderPhotos(); renderGalleryList(); renderNotes(); renderHero(); renderNav(); renderReviewsAdmin(); renderPressAdmin();
    $("logoPreview").src = st.blobUrls[st.site.logo] || st.site.logo || "";
    $("linkHouzz").value = (st.site.links || {}).houzz || ""; $("linkFacebook").value = (st.site.links || {}).facebook || ""; $("linkInstagram").value = (st.site.links || {}).instagram || ""; $("linkPress").value = (st.site.links || {}).press || "";
  }
  function afterLoad(msg) { renderAllPanels(); sendRender(); updateStatus(); if (msg) toast(msg); }
  async function boot() {
    loadSettings();
    useGlobals();
    renderAllPanels();
    updateStatus();
    var connected = await tryReconnectDir();
    if (!connected && !st.dir && st.gh.owner && st.gh.repo && st.token) {
      try { await loadFromGitHub(); $("setupCard").hidden = true; afterLoad("Connected to GitHub: " + st.gh.owner + "/" + st.gh.repo); }
      catch (e) { toast("Could not read the site from GitHub: " + e.message, true); showTab("settings"); }
    } else if (!connected && !st.dir) {
      showTab("settings");
    }
    saveSettings();
    if (!window.showDirectoryPicker) $("pickDir").title = "Not available in this browser";
  }
  // for troubleshooting from the browser console
  window.__LHD = { state: st, save: save, serialize: { content: serContent, photos: serPhotos, captions: serCaptions, legacy: serLegacy }, notesAsText: notesAsText, setDir: function (h) { st.dir = h; updateStatus(); }, loadDir: async function (h) { st.dir = h; await loadFromDir(); afterLoad(); }, refresh: refreshIfChanged };
  boot();
})();
