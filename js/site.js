/* ============================================================
   Lisa Haas Design & Paint — page builder
   You should not need to edit this file. Words, links and
   galleries live in content.js; photo lists in photos.js and
   legacy-photos.js (old-site photos); captions in captions.js.
   When opened with ?edit=1 inside admin.html, the page becomes
   editable and talks to the editor with postMessage.
   ============================================================ */
(function () {
  "use strict";
  var EDIT = /[?&]edit=1/.test(location.search) && window.parent !== window;
  var S, L, P, C;
  var IMG_EXT = /\.(jpe?g|png|webp|gif|avif)$/i;
  var noteMode = false;
  var lbKeyHandler = null;

  function loadGlobals() {
    S = window.SITE || {};
    L = window.LEGACY || { base: "", sets: {} };
    P = window.PHOTOS || {};
    C = window.CAPTIONS || {};
  }

  /* ---------- helpers ---------- */
  function editHref(href) {
    if (!EDIT || !href || /^(https?:|mailto:|tel:|#|javascript:)/i.test(href) || /[?&]edit=1/.test(href)) return href;
    var hash = "", q = href;
    var hi = href.indexOf("#");
    if (hi >= 0) { hash = href.slice(hi); q = href.slice(0, hi); }
    return q + (q.indexOf("?") >= 0 ? "&" : "?") + "edit=1" + hash;
  }
  function h(tag, attrs, children) {
    var el = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      if (k === "class") el.className = attrs[k];
      else if (k === "html") el.innerHTML = attrs[k];
      else if (k === "text") el.textContent = attrs[k];
      else if (k === "href") el.setAttribute("href", editHref(attrs[k]));
      else if (k.slice(0, 2) === "on") el.addEventListener(k.slice(2), attrs[k]);
      else if (attrs[k] !== null && attrs[k] !== undefined && attrs[k] !== false) el.setAttribute(k, attrs[k]);
    });
    (children || []).forEach(function (c) {
      if (c === null || c === undefined || c === false) return;
      el.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
    });
    return el;
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function param(name) {
    var m = new RegExp("[?&]" + name + "=([^&#]*)").exec(location.search);
    if (m) return decodeURIComponent(m[1].replace(/\+/g, " "));
    var hsh = location.hash.replace(/^#/, "");
    return name === "c" ? hsh : "";
  }
  function pageName() { return (location.pathname.split("/").pop() || "index.html").toLowerCase(); }
  function post(msg) { if (EDIT) { try { window.parent.postMessage(msg, "*"); } catch (e) {} } }
  // In the editor, photos that are not saved yet are shown from memory.
  function u(path) { return (window.__BLOBS__ && window.__BLOBS__[path]) || path; }

  /* ---------- search engines (Google etc.) ----------
     Each page gets its own title and description, photos get descriptions
     ("alt" text) Google Images can read, and the home page carries a small
     "business card" (structured data) with name, phone, area and specialties.
     The words come from content.js: each gallery's "seo" line, the area, etc. */
  function place() { return S.seoPlace || (S.area || "").split(",")[0]; }
  function areaName() { return (S.area || "Monterey Peninsula, California").split(",")[0]; }
  function clip(t, n) { t = String(t || "").replace(/\s+/g, " ").trim(); return t.length <= n ? t : t.slice(0, n - 1).replace(/[\s,;:]+\S*$/, "") + "…"; }
  function absUrl(p) { try { return new URL(p, /^https?:/.test(location.href) ? location.href : (S.siteUrl || "https://lisahaasdesign.com/")).href; } catch (e) { return p; } }
  function metaTag(attr, key, val) {
    var m = document.head.querySelector("meta[" + attr + '="' + key + '"]');
    if (!val) { if (m) m.parentNode.removeChild(m); return; }
    if (!m) { m = document.createElement("meta"); m.setAttribute(attr, key); document.head.appendChild(m); }
    m.setAttribute("content", val);
  }
  function setMeta(title, desc, image) {
    if (title) document.title = title;
    if (desc) metaTag("name", "description", clip(desc, 300));
    var d = desc || (document.head.querySelector('meta[name="description"]') || {}).content || "";
    metaTag("property", "og:site_name", S.name);
    metaTag("property", "og:type", "website");
    metaTag("property", "og:title", document.title);
    metaTag("property", "og:description", clip(d, 300));
    metaTag("property", "og:image", image ? absUrl(image) : "");
    metaTag("name", "twitter:card", image ? "summary_large_image" : "summary");
  }
  // The one address Google should use for this page, written exactly as the sitemap lists it.
  // (Without it Google sees /, /index.html and each gallery.html?c=… as possible duplicates.)
  function canonicalUrl() {
    var base = S.siteUrl || "https://lisahaasdesign.com/";
    var main = document.getElementById("main");
    var kind = (main && main.getAttribute("data-page")) || pageName().replace(/\.html$/, "");
    if (kind === "index" || kind === "home") return base;
    if (kind === "gallery") {
      var slug = param("c");
      var known = slug && categories().some(function (c) { return c.slug === slug; });
      return base + "gallery.html" + (known ? "?c=" + encodeURIComponent(slug) : "");
    }
    if (kind === "custom") return base + pageName();
    return base + kind + ".html";
  }
  function setCanonical() {
    if (EDIT) return;
    var url = canonicalUrl();
    var link = document.head.querySelector('link[rel="canonical"]');
    if (!link) { link = document.createElement("link"); link.rel = "canonical"; document.head.appendChild(link); }
    link.href = url;
    metaTag("property", "og:url", url);
  }
  // "Hand-painted mural – Murals, Realism & Art" or "Cabinets – Lisa Haas Design & Paint, Monterey Peninsula"
  function photoAlt(title, caption) { return caption ? caption + " – " + title : title + " – " + S.name + ", " + areaName(); }
  function nameFromFile(path) {
    return String(path || "").split("/").pop().replace(IMG_EXT, "").replace(/^\d+[-_ ]*/, "").replace(/[-_]+/g, " ").replace(/\b(\w)/, function (c) { return c.toUpperCase(); });
  }
  function seoFor(cat) { return cat.seo || clip(cat.blurb, 160) || (cat.title + " by " + S.name + ", decorative painters on the " + areaName() + "."); }
  function businessData() {
    var links = S.links || {};
    var data = {
      "@context": "https://schema.org", "@type": "HousePainter",
      name: S.name, url: S.siteUrl || absUrl("index.html"),
      logo: absUrl(S.logo), image: absUrl((S.heroPhotos || [])[0] || S.logo),
      description: clip(S.intro, 300),
      telephone: S.phoneCell || undefined, email: S.email || undefined,
      address: { "@type": "PostalAddress", addressRegion: "CA", addressCountry: "US" },
      areaServed: (S.areasServed || [areaName()]).map(function (n) { return { "@type": "City", name: n }; }),
      knowsAbout: S.specialties || undefined,
      sameAs: [links.instagram, links.facebook, links.houzz, links.google].filter(function (x) { return x && /^https?:/.test(x); })
    };
    var aka = String(S.aka || "").replace(/^aka\s+/i, "");
    if (aka) data.alternateName = aka;
    if (S.owner) data.founder = { "@type": "Person", name: S.owner };
    return data;
  }
  function addBusinessData() {
    if (EDIT) return;
    var tag = document.getElementById("business-data");
    if (!tag) { tag = document.createElement("script"); tag.type = "application/ld+json"; tag.id = "business-data"; document.head.appendChild(tag); }
    tag.textContent = JSON.stringify(businessData());
  }

  // Make an element editable in the editor. path = where the text lives in content.js.
  function editable(el, path, opts) {
    if (!EDIT || !path) return el;
    opts = opts || {};
    el.setAttribute("data-edit", path);
    el.setAttribute("title", "Click to edit");
    try { el.contentEditable = "plaintext-only"; if (el.contentEditable !== "plaintext-only") el.contentEditable = "true"; }
    catch (e) { el.contentEditable = "true"; }
    el.spellcheck = true;
    if (el.classList.contains("placeholder") && opts.placeholder) {
      el.addEventListener("focus", function () { if (el.classList.contains("placeholder")) { el.textContent = ""; el.classList.remove("placeholder"); } });
    }
    el.addEventListener("input", function () { post({ type: "edit", path: path, value: el.innerText.replace(/ /g, " ").trim() }); });
    el.addEventListener("blur", function () {
      if (!el.innerText.trim() && opts.placeholder) { el.textContent = opts.placeholder; el.classList.add("placeholder"); }
    });
    if (opts.single) el.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); el.blur(); } });
    el.addEventListener("click", function (e) { if (el.closest("a")) e.preventDefault(); });
    return el;
  }
  function textOrPlaceholder(value, placeholder) {
    return (value && value.trim()) ? { text: value, cls: "" } : { text: EDIT ? placeholder : "", cls: EDIT ? "placeholder" : "" };
  }

  /* ---------- photo sources ---------- */
  function legacyUrl(set, name, size) {
    var base = set.base || (L.base + set.page + "_files/");
    var file = size === "full" ? name + ".jpg" : size + ".jpg";
    return encodeURI(base + "Media/" + name + "/" + file);
  }
  // Returns [{full, grid, fallback, caption, src}] for a gallery: your own files first, then old-site photos.
  function photosFor(slug) {
    var out = [];
    (P[slug] || []).forEach(function (p, i) {
      var file = typeof p === "string" ? p : p.f;
      if (!file || !IMG_EXT.test(file)) return;
      out.push({
        kind: "local", slug: slug, file: file, index: i,
        full: u("images/" + slug + "/" + file),
        grid: u("images/" + slug + "/thumbs/" + file),
        fallback: u("images/" + slug + "/" + file),
        caption: (typeof p === "object" && p.c) || C[slug + "/" + file] || ""
      });
    });
    var set = L.sets && L.sets[slug];
    if (set) (set.photos || []).forEach(function (p, i) {
      var name = typeof p === "string" ? p : p.f;
      if (!name) return;
      out.push({
        kind: "legacy", slug: slug, file: name, index: i,
        full: legacyUrl(set, name, "full"),
        grid: legacyUrl(set, name, "mip"),
        fallback: legacyUrl(set, name, "full"),
        caption: (typeof p === "object" && p.c) || C[slug + "/" + name] || ""
      });
    });
    return out;
  }
  // "slug/NAME" (old-site photo), "images/..." or "http..." -> a usable URL
  function resolveRef(ref, size) {
    if (!ref) return "";
    if (/^(images\/|https?:|data:|blob:)/i.test(ref)) return u(ref);
    var i = ref.indexOf("/");
    if (i < 0) return ref;
    var slug = ref.slice(0, i), name = ref.slice(i + 1);
    var set = L.sets && L.sets[slug];
    if (set && !IMG_EXT.test(name)) return legacyUrl(set, name, size || "full");
    if (IMG_EXT.test(name)) return u("images/" + slug + "/" + (size === "full" ? "" : "thumbs/") + name);
    return ref;
  }
  function coverFor(cat) {
    if (cat.cover) {
      var ref = cat.cover.indexOf("/") >= 0 ? cat.cover : cat.slug + "/" + cat.cover;
      return { src: resolveRef(ref, "mip"), fallback: resolveRef(ref, "full") };
    }
    var ph = photosFor(cat.slug)[0];
    if (ph) return { src: ph.grid, fallback: ph.fallback };
    var kid = childrenOf(cat).filter(function (k) { return photosFor(k.slug).length; })[0];
    return kid ? coverFor(kid) : { src: "", fallback: "" };
  }
  // A gallery can hold sub-galleries ("children"), e.g. Cool Projects > one gallery per project.
  // On the public site a sub-gallery shows once it has photos (and isn't hidden).
  function childrenOf(cat) {
    return categories().filter(function (k) { return k.parent === cat.slug && (EDIT || (!k.hidden && photosFor(k.slug).length)); });
  }
  function categories() {
    var list = [];
    (S.categories || []).forEach(function (c, i) {
      c._i = i; c._path = "categories." + i + "."; list.push(c);
      (c.children || []).forEach(function (k, j) { k._i = -1; k._path = "categories." + i + ".children." + j + "."; k.parent = c.slug; list.push(k); });
    });
    // Folders in images/ that are not in content.js still get a gallery.
    Object.keys(P).forEach(function (slug) {
      if (!list.some(function (c) { return c.slug === slug; }) && (P[slug] || []).length) {
        list.push({ slug: slug, _i: -1, title: slug.replace(/[-_]+/g, " ").replace(/\b\w/g, function (c) { return c.toUpperCase(); }) });
      }
    });
    return list;
  }
  // Galleries shown on the site: not hidden, not a project, and (for visitors) not empty.
  function visibleCategories() {
    return categories().filter(function (c) {
      if (c.hidden || c.parent) return false;
      return EDIT || photosFor(c.slug).length || ((c.children || []).length && childrenOf(c).length);
    });
  }

  /* ---------- shared chrome ---------- */
  function renderHeader(mount) {
    var current = pageName() + (location.search || "").replace(/[?&]edit=1/, "").replace(/^&/, "?");
    var nav = h("nav", { class: "site-nav", id: "site-nav", "aria-label": "Site" });
    // on a project page, its section (e.g. Special Projects) is the current menu item
    var parentLink = null, here = (/[?&]c=([^&]+)/.exec(location.search) || [])[1];
    if (pageName() === "gallery.html" && here) categories().forEach(function (c) { if (c.slug === decodeURIComponent(here) && c.parent) parentLink = "gallery.html?c=" + c.parent; });
    (S.nav || []).forEach(function (item) {
      var a = h("a", { href: item.href, text: item.label });
      var isCurrent = item.href === current || (item.href === "index.html" && current === "index.html") || item.href === parentLink;
      if (isCurrent) a.setAttribute("aria-current", "page");
      if (/^https?:/i.test(item.href)) { a.target = "_blank"; a.rel = "noopener"; }
      nav.appendChild(a);
    });
    var toggle = h("button", { class: "nav-toggle", "aria-expanded": "false", "aria-controls": "site-nav", text: "Menu",
      onclick: function () { var open = nav.classList.toggle("open"); toggle.setAttribute("aria-expanded", open ? "true" : "false"); } });
    var header = h("header", { class: "site-header" }, [
      h("a", { class: "brand", href: "index.html", "aria-label": S.name + " home" }, [h("img", { src: u(S.logo), alt: S.name })]),
      toggle, nav
    ]);
    mount.appendChild(header);
  }
  function renderFooter(mount) {
    var year = new Date().getFullYear();
    var footer = h("footer", { class: "site-footer" }, [
      h("div", { class: "foot-grid" }, [
        h("div", null, [
          h("div", { class: "foot-name", text: S.name }),
          h("div", { class: "foot-aka", text: S.aka }),
          h("p", { text: S.area }),
          h("p", { text: "Licensed, bonded and insured. " + S.license })
        ]),
        h("div", null, [
          h("p", null, [h("a", { href: "tel:" + (S.phoneCell || "").replace(/\D/g, ""), text: S.phoneCell })]),
          h("p", null, [h("a", { href: "mailto:" + S.email, text: S.email })]),
          h("p", null, [h("a", { href: "contact.html", text: "Contact page" })])
        ]),
        h("div", null, [
          S.links && S.links.facebook ? h("p", null, [h("a", { href: S.links.facebook, target: "_blank", rel: "noopener", text: "Facebook" })]) : null,
          S.links && S.links.instagram ? h("p", null, [h("a", { href: S.links.instagram, target: "_blank", rel: "noopener", text: "Instagram" })]) : null,
          S.links && S.links.press ? h("p", null, [/^https?:/i.test(S.links.press) ? h("a", { href: S.links.press, target: "_blank", rel: "noopener", text: "Press" }) : h("a", { href: S.links.press, text: "Press" })]) : null
        ])
      ]),
      h("p", { class: "foot-fine", text: "© " + year + " " + S.owner + ". All photographs are of our own work." })
    ]);
    mount.appendChild(footer);
  }

  /* ---------- home-page slideshow ----------
     A thin band of photos that slowly cross-fade and melt into the page at the
     edges. Photos fill the band; each is pre-cropped to its main artwork.
     Photos load one ahead. */
  function buildSlideshow(srcs, overlay) {
    var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var band = h("section", { class: "show", "aria-label": "Featured work" });
    var slides = srcs.map(function (src, i) {
      var img = h("img", { class: "show-img", alt: photoAlt(nameFromFile(src)), decoding: "async", draggable: "false" });
      img._src = src; band.appendChild(img); return img;
    });
    // the logo sits outside the faded band so its edges stay crisp
    var wrap = h("div", { class: "show-wrap" }, [band, overlay || null]);
    function load(i) { var im = slides[(i + slides.length) % slides.length]; if (!im.getAttribute("src")) im.src = im._src; }
    var cur = 0;
    function go(i) {
      slides[cur].classList.remove("on");
      cur = (i + slides.length) % slides.length;
      load(cur); load(cur + 1);
      slides[cur].classList.add("on");
    }
    go(0);
    if (slides.length > 1 && !reduce) {
      var t = setInterval(function () { if (!document.body.contains(band)) { clearInterval(t); return; } if (!document.hidden) go(cur + 1); }, 6000);
    }
    return wrap;
  }

  /* ---------- home ---------- */
  // On wide screens the logo sits up top, just to the left of "Home" in the menu.
  // Where there isn't room for that, it stays in the slideshow's top-left corner (set in style.css).
  function placeLogoByMenu(logo) {
    function place() {
      logo.style.left = ""; logo.style.top = "";
      if (window.innerWidth <= 820 || !logo.parentNode) return;
      var home = document.querySelector(".site-nav a"), header = document.querySelector(".site-header");
      if (!home || !header) return;
      var hr = home.getBoundingClientRect(), hd = header.getBoundingClientRect();
      var wr = logo.parentNode.getBoundingClientRect(), lr = logo.getBoundingClientRect();
      if (!lr.width) return;
      var left = hr.left - 28 - lr.width;          // right edge just before "Home"
      if (left < 8) return;                         // not enough room beside the menu
      logo.style.left = (left - wr.left) + "px";
      logo.style.top = (hd.top + 6 - wr.top + lr.height / 2) + "px";   // style.css centres it with translateY(-50%)
    }
    function soon() { (window.requestAnimationFrame || setTimeout)(place); }
    soon();
    logo.addEventListener("load", soon);
    window.addEventListener("resize", soon);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(soon);
  }

  function renderHome(root) {
    var cats = visibleCategories();
    var heroRefs = (S.heroPhotos || []).map(function (r) { return resolveRef(r, "full"); }).filter(Boolean);
    var logo = h("img", { class: "show-logo", src: u(S.logo), alt: S.name });
    // With slideshow photos, the logo sits on top of them; without, it stands on its own.
    var show = heroRefs.length ? buildSlideshow(heroRefs, logo) : null;
    var masthead = show ? null : h("div", { class: "masthead" }, [logo]);
    if (show) placeLogoByMenu(logo);
    setMeta(null, null, heroRefs[0] || S.logo);
    addBusinessData();
    var note = textOrPlaceholder(S.introNote, "Short line under the statement");
    var hero = h("section", { class: "statement-wrap" }, [
      editable(h("p", { class: "statement", text: S.intro }), "intro"),
      h("p", { class: "statement-note" }, [
        editable(h("span", { class: note.cls, text: note.text }), "introNote", { single: true, placeholder: "Short line under the statement" }),
        " ", editable(h("b", { text: S.license || "" }), "license", { single: true })
      ])
    ]);
    var intro = h("div", { class: "wall-intro center", id: "galleries" }, [
      h("h2", { text: "Galleries" }),
      editable(h("p", { class: "measure", text: S.galleriesNote }), "galleriesNote")
    ]);
    var wall = h("div", { class: "wall" });
    cats.forEach(function (cat) {
      wall.appendChild(galleryTile(cat));
    });
    // the statement can sit over the bottom of the slideshow (Settings › Home-page slideshow)
    var onShow = show && S.statementOnSlideshow;
    if (onShow) { hero.classList.add("on-show"); show.classList.add("has-text"); show.appendChild(hero); }
    if (masthead) root.appendChild(masthead);
    if (show) root.appendChild(show);
    if (!onShow) root.appendChild(hero);
    root.appendChild(h("div", { class: "wrap" }, [intro, wall]));
  }

  // Tiles show no photo counts (big numbers can put visitors off); the editor still flags empty galleries.
  function tileCount(cat) {
    if (!EDIT) return "";
    var kids = (cat.children || []).length ? childrenOf(cat) : [];
    return kids.length || photosFor(cat.slug).length ? "" : "no photos yet";
  }
  function galleryTile(cat) {
    var cover = coverFor(cat);
    var img = h("img", { src: cover.src, alt: photoAlt(cat.title), loading: "lazy" });
    if (cover.fallback && cover.fallback !== cover.src) img.onerror = function () { img.onerror = null; img.src = cover.fallback; };
    return h("a", { class: "tile" + (cover.src ? "" : " tile-empty"), href: "gallery.html?c=" + encodeURIComponent(cat.slug), "data-slug": cat.slug }, [
      img,
      h("span", { class: "tile-title" }, [cat.title, tileCount(cat) ? h("span", { class: "tile-count", text: tileCount(cat) }) : null])
    ]);
  }

  /* ---------- gallery ---------- */
  function renderGallery(root) {
    var slug = param("c");
    var cats = categories();
    var cat = null;
    cats.forEach(function (c) { if (c.slug === slug) cat = c; });
    var wrap = h("div", { class: "wrap" });
    root.appendChild(wrap);
    if (!cat) {
      setMeta("Galleries | " + S.name + ", " + place(), "Galleries of decorative painting, murals, cabinets, faux finishes, plaster, stencils, signage and more by " + S.name + " on the " + areaName() + ".");
      wrap.appendChild(h("div", { class: "gallery-head" }, [h("div", null, [h("h1", { text: "Galleries" })])]));
      var wall = h("div", { class: "wall" });
      visibleCategories().forEach(function (c) {
        var cover = coverFor(c);
        wall.appendChild(h("a", { class: "tile", href: "gallery.html?c=" + encodeURIComponent(c.slug) }, [
          h("img", { src: cover.src, alt: photoAlt(c.title), loading: "lazy" }),
          h("span", { class: "tile-title" }, [c.title])
        ]));
      });
      wrap.appendChild(wall);
      return;
    }
    var photos = photosFor(slug);
    var base = cat._path || null;
    var parent = null;
    if (cat.parent) cats.forEach(function (c) { if (c.slug === cat.parent) parent = c; });
    var altTitle = parent ? cat.title + ", " + parent.title : cat.title;
    setMeta(cat.title + " | " + S.name + ", " + place(), seoFor(cat), (photos[0] && (photos[0].full || photos[0].grid)) || coverFor(cat).src);
    var kids = (cat.children || []).length ? childrenOf(cat) : [];

    var playBtn = h("button", { class: "btn", type: "button" }, [
      h("span", { html: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 2l11 6-11 6z"/></svg>' }), "Play slideshow"
    ]);
    var blurb = textOrPlaceholder(cat.blurb, "Click to add a short description for this gallery");
    var head = h("div", { class: "gallery-head" }, [
      h("div", null, [
        parent ? h("a", { class: "crumb", href: "gallery.html?c=" + encodeURIComponent(parent.slug), text: "← " + parent.title }) : null,
        editable(h("h1", { text: cat.title }), base && base + "title", { single: true }),
        h("div", { class: "meta", text: photos.length ? photos.length + (photos.length === 1 ? " photo" : " photos") : "" }),
        (cat.blurb || EDIT) && base ? editable(h("p", { class: "blurb " + blurb.cls, text: blurb.text }), base + "blurb", { placeholder: "Click to add a short description for this gallery" }) : (cat.blurb ? h("p", { class: "blurb", text: cat.blurb }) : null)
      ]),
      photos.length ? playBtn : null
    ]);
    wrap.appendChild(head);

    // projects inside this gallery
    if (kids.length) {
      var sub = h("div", { class: "wall sub-wall" });
      kids.forEach(function (k) { sub.appendChild(galleryTile(k)); });
      wrap.appendChild(sub);
      if (photos.length) wrap.appendChild(h("h2", { class: "more-photos", text: "More photos" }));
    }
    if (!photos.length && kids.length) {
      // nothing more to show
    } else if (!photos.length) {
      if (!EDIT) metaTag("name", "robots", "noindex"); // an empty gallery shouldn't show up in Google
      wrap.appendChild(h("div", { class: "empty", html:
        "<p>No photos in this gallery yet.</p><p>" + (EDIT ? "Use the Photos panel on the right to add some." : "Drop photos into the folder <code>images/" + esc(slug) + "/</code>, then save in the editor or double-click <code>Update photo lists.command</code>.") + "</p>" }));
    } else {
      var grid = h("div", { class: "masonry" });
      var figs = [];
      photos.forEach(function (ph, i) {
        var img = h("img", { src: ph.grid, alt: photoAlt(altTitle, ph.caption), loading: "lazy", decoding: "async" });
        if (ph.fallback && ph.fallback !== ph.grid) img.onerror = function () { img.onerror = null; img.src = ph.fallback; };
        var fig = h("figure", { "data-photo": i, "data-file": ph.file, "data-kind": ph.kind }, [
          h("button", { type: "button", "aria-label": "Open photo " + (i + 1) + " of " + photos.length, title: EDIT ? ph.file : null,
            onclick: function () { if (EDIT) post({ type: "select", slug: slug, index: i, kind: ph.kind, file: ph.file }); else openLightbox(i); } }, [img]),
          ph.caption ? h("figcaption", { text: ph.caption }) : null
        ]);
        figs.push(fig);
      });
      wrap.appendChild(grid);
      // Lay photos out left to right, row by row, so the first photos are the
      // top row: photo 1 in column 1, photo 2 in column 2, and so on.
      // On phones they become a compact grid of small squares, 3 per row (tap one to see it whole),
      // so a big gallery isn't an endless scroll.
      var colCount = "";
      function layout() {
        var w = grid.clientWidth || window.innerWidth;
        var tight = !EDIT && w < 560;
        var n = tight ? 3 : Math.max(1, Math.min(4, Math.floor((w + 14) / 254)));
        var key = (tight ? "t" : "m") + n;
        if (key === colCount) return;
        colCount = key;
        grid.innerHTML = "";
        grid.classList.toggle("tight", tight);
        if (tight) { figs.forEach(function (f) { grid.appendChild(f); }); return; }
        var cols = [];
        for (var c = 0; c < n; c++) { cols.push(h("div", { class: "col" })); grid.appendChild(cols[c]); }
        figs.forEach(function (f, i) { cols[i % n].appendChild(f); });
      }
      layout();
      var rt;
      window.addEventListener("resize", function () { clearTimeout(rt); rt = setTimeout(layout, 120); });
    }

    if (!EDIT && photos.length > 12) {
      var topBtn = h("button", { class: "to-top", type: "button", "aria-label": "Back to the top", title: "Back to the top",
        html: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 14l6-6 6 6"/></svg>',
        onclick: function () { var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches; window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" }); } });
      document.body.appendChild(topBtn);
      var onScroll = function () { topBtn.classList.toggle("show", window.scrollY > window.innerHeight * 1.2); };
      window.addEventListener("scroll", onScroll, { passive: true }); onScroll();
    }

    var vis = parent ? childrenOf(parent) : visibleCategories();
    var vi = -1; vis.forEach(function (c, i) { if (c.slug === slug) vi = i; });
    var word = parent ? "project" : "gallery";
    if (vi >= 0 && vis.length > 1) {
      var prev = vis[(vi - 1 + vis.length) % vis.length], next = vis[(vi + 1) % vis.length];
      wrap.appendChild(h("div", { class: "gallery-foot" }, [
        h("a", { href: "gallery.html?c=" + encodeURIComponent(prev.slug) }, [h("span", { text: "Previous " + word }), "← " + prev.title]),
        parent ? h("a", { href: "gallery.html?c=" + encodeURIComponent(parent.slug) }, [h("span", { text: "All" }), parent.title])
               : h("a", { href: "index.html#galleries" }, [h("span", { text: "All" }), "Galleries"]),
        h("a", { href: "gallery.html?c=" + encodeURIComponent(next.slug), style: "text-align:right" }, [h("span", { text: "Next " + word }), next.title + " →"])
      ]));
    } else {
      wrap.appendChild(h("div", { class: "gallery-foot" }, [h("a", { href: "index.html#galleries" }, [h("span", { text: "All" }), "Galleries"])]));
    }

    /* ----- lightbox ----- */
    var lb, view, count, cap, playing = false, timer = null, cur = 0;
    var ICON = {
      prev: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>',
      next: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>',
      close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
      play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>',
      pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14M16 5v14"/></svg>'
    };
    function buildLightbox() {
      view = h("img", { class: "view", alt: "" });
      count = h("div", { class: "lb-count" });
      cap = h("div", { class: "lb-caption" });
      var playB = h("button", { class: "lb-btn lb-play", type: "button", "aria-label": "Play slideshow", html: ICON.play, onclick: function () { togglePlay(); } });
      lb = h("div", { class: "lightbox", role: "dialog", "aria-modal": "true", "aria-label": cat.title + " slideshow" }, [
        view,
        h("button", { class: "lb-btn lb-prev", type: "button", "aria-label": "Previous photo", html: ICON.prev, onclick: function () { show(cur - 1, true); } }),
        h("button", { class: "lb-btn lb-next", type: "button", "aria-label": "Next photo", html: ICON.next, onclick: function () { show(cur + 1, true); } }),
        h("button", { class: "lb-btn lb-close", type: "button", "aria-label": "Close", html: ICON.close, onclick: closeLightbox }),
        playB, count,
        h("div", { class: "lb-bar" }, [cap])
      ]);
      lb.playB = playB;
      lb.addEventListener("click", function (e) { if (e.target === lb) closeLightbox(); });
      var sx = null;
      lb.addEventListener("touchstart", function (e) { sx = e.touches[0].clientX; }, { passive: true });
      lb.addEventListener("touchend", function (e) {
        if (sx === null) return;
        var dx = e.changedTouches[0].clientX - sx; sx = null;
        if (Math.abs(dx) > 40) show(cur + (dx < 0 ? 1 : -1), true);
      });
      document.body.appendChild(lb);
    }
    function preload(i) { var p = photos[(i + photos.length) % photos.length]; if (p) { var im = new Image(); im.src = p.full; } }
    function show(i, manual) {
      cur = (i + photos.length) % photos.length;
      var ph = photos[cur];
      view.src = ph.full;
      view.alt = photoAlt(altTitle, ph.caption);
      count.textContent = (cur + 1) + " / " + photos.length;
      cap.textContent = ph.caption || "";
      preload(cur + 1); preload(cur - 1);
      if (manual && playing) restartTimer();
    }
    function restartTimer() { clearInterval(timer); timer = setInterval(function () { show(cur + 1); }, 4000); }
    function togglePlay(force) {
      playing = typeof force === "boolean" ? force : !playing;
      lb.playB.innerHTML = playing ? ICON.pause : ICON.play;
      lb.playB.setAttribute("aria-label", playing ? "Pause slideshow" : "Play slideshow");
      if (playing) restartTimer(); else clearInterval(timer);
    }
    function openLightbox(i, autoplay) {
      if (!lb) buildLightbox();
      lb.classList.add("open");
      document.body.classList.add("no-scroll");
      show(i);
      togglePlay(!!autoplay);
      lb.querySelector(".lb-close").focus();
    }
    function closeLightbox() {
      togglePlay(false);
      lb.classList.remove("open");
      document.body.classList.remove("no-scroll");
    }
    if (lbKeyHandler) document.removeEventListener("keydown", lbKeyHandler);
    lbKeyHandler = function (e) {
      if (!lb || !lb.classList.contains("open")) return;
      if (e.key === "ArrowRight") show(cur + 1, true);
      else if (e.key === "ArrowLeft") show(cur - 1, true);
      else if (e.key === "Escape") closeLightbox();
      else if (e.key === " ") { e.preventDefault(); togglePlay(); }
    };
    document.addEventListener("keydown", lbKeyHandler);
    playBtn.addEventListener("click", function () { openLightbox(0, true); });
  }

  /* ---------- services ---------- */
  function renderServices(root) {
    var sv = S.services || {};
    setMeta("Services & rates | " + S.name + ", " + place(), (S.services && S.services.lead) || ("Decorative painting, murals, faux finishes, cabinets and color consulting by " + S.name + " on the " + areaName() + "."));
    var page = h("div", { class: "wrap page" }, [
      editable(h("h1", { text: sv.heading || "What we do" }), "services.heading", { single: true }),
      editable(h("p", { class: "lead", text: sv.lead || "" }), "services.lead"),
      h("ul", { class: "measure" }, (sv.items || []).map(function (t, i) { return editable(h("li", { text: t }), "services.items." + i); })),
      editable(h("h2", { text: sv.ratesHeading || "Rates and terms" }), "services.ratesHeading", { single: true }),
      h("dl", { class: "rates" }, (sv.rates || []).map(function (r, i) {
        var note = textOrPlaceholder(r.note, "Add a note");
        return h("div", null, [
          editable(h("dt", { text: r.label }), "services.rates." + i + ".label", { single: true }),
          h("dd", null, [
            editable(h("div", { class: "value", text: r.value }), "services.rates." + i + ".value", { single: true }),
            (r.note || EDIT) ? editable(h("div", { class: "note " + note.cls, text: note.text }), "services.rates." + i + ".note", { placeholder: "Add a note" }) : null
          ])
        ]);
      })),
      h("div", { class: "terms" }, (sv.terms || []).map(function (t, i) { return editable(h("p", { text: t }), "services.terms." + i); }))
    ]);
    root.appendChild(page);
  }

  /* ---------- contact ---------- */
  function renderContact(root) {
    setMeta("Contact | " + S.name + ", " + place(), "Contact " + (S.owner || S.name) + " for decorative painting, murals and finishes on the " + areaName() + (S.phoneCell ? ". Call " + S.phoneCell : "") + ".");
    function line(label, text, href, path) {
      var a = href ? h("a", { href: href, text: text }) : h("b", { text: text });
      return h("div", null, [h("span", { text: label }), editable(a, path, { single: true })]);
    }
    var lead = h("p", { class: "lead" }, [editable(h("span", { text: S.owner }), "owner", { single: true }), ", ", editable(h("span", { text: S.area }), "area", { single: true })]);
    var page = h("div", { class: "wrap page" }, [
      h("h1", { text: "Contact us" }),
      h("div", { class: "contact-grid" + (S.contactPhoto ? " has-photo" : "") }, [
        lead,
        S.contactPhoto ? h("figure", { class: "contact-photo" }, [
          h("img", { src: u(S.contactPhoto), alt: (S.contactPhotoCaption || (S.owner || "Lisa Haas") + " at work") + " – " + S.name, loading: "lazy", decoding: "async" }),
          (S.contactPhotoCaption || EDIT) ? editable(h("figcaption", { text: S.contactPhotoCaption || "" }), "contactPhotoCaption", { single: true, placeholder: "Click to add a caption" }) : null
        ]) : null,
        h("div", { class: "contact-lines" }, [
          (S.phoneCell || EDIT) ? line("Cell", S.phoneCell || "", "tel:" + (S.phoneCell || "").replace(/\D/g, ""), "phoneCell") : null,
          (S.phoneHome || EDIT) ? line("Home", S.phoneHome || "", "tel:" + (S.phoneHome || "").replace(/\D/g, ""), "phoneHome") : null,
          (S.fax || EDIT) ? line("Fax", S.fax || "", null, "fax") : null,
          (S.email || EDIT) ? line("Email", S.email || "", "mailto:" + S.email, "email") : null
        ]),
        h("div", { class: "contact-note" }, [
          editable(h("p", { text: S.contactNote || "" }), "contactNote"),
          h("p", { text: "Licensed, bonded and insured. " + (S.license || "") }),
          (S.areasNote || EDIT) ? h("div", { class: "contact-areas" }, [
            h("div", { class: "ca-title", text: "Areas served" }),
            editable(h("p", { text: S.areasNote || "" }), "areasNote", { placeholder: "Click to add the areas you serve" })
          ]) : null,
          S.links && S.links.houzz ? h("p", null, [h("a", { href: S.links.houzz, target: "_blank", rel: "noopener", text: "Read our reviews on Houzz" })]) : null
        ])
      ])
    ]);
    root.appendChild(page);
  }


  /* ---------- reviews ---------- */
  function stars(n) {
    n = Math.max(0, Math.min(5, Math.round(+n || 0)));
    return h("span", { class: "stars", role: "img", "aria-label": n + " out of 5 stars" }, [
      h("span", { class: "on", text: "★★★★★".slice(0, n) }),
      h("span", { class: "off", text: "★★★★★".slice(0, 5 - n) })
    ]);
  }
  function renderReviews(root) {
    var R = S.reviews || {};
    var items = (R.items || []).map(function (r, i) { return { r: r, i: i }; }).filter(function (x) { return EDIT || !x.r.hidden; });
    setMeta("Reviews | " + S.name + ", " + place(), "What clients say about " + S.name + ": reviews of our decorative painting, murals, cabinets and finishes on the " + areaName() + ".");
    var srcMap = {};
    (R.sources || []).forEach(function (s) { srcMap[s.name] = s; });
    var summary = h("div", { class: "rv-summary" }, (R.sources || []).map(function (s, i) {
      return h("a", { class: "rv-source", href: s.url, target: "_blank", rel: "noopener" }, [
        h("span", { class: "rv-score", text: (+s.rating).toFixed(1) }),
        h("span", { class: "rv-src-text" }, [stars(s.rating), h("span", { text: s.count + " reviews on " + s.name })])
      ]);
    }));
    var filters = h("div", { class: "rv-filters", role: "group", "aria-label": "Show reviews from" });
    var list = h("div", { class: "rv-list" });
    var current = "All";
    function draw() {
      list.innerHTML = "";
      items.forEach(function (x) {
        var r = x.r, base = "reviews.items." + x.i + ".";
        var srcs = (r.source || "").split(/\s*&\s*/);
        if (current !== "All" && srcs.indexOf(current) < 0) return;
        var hasText = !!(r.text && r.text.trim());
        var text = textOrPlaceholder(r.text, "Click here and paste this review’s words");
        var quote = (hasText || EDIT) ? editable(h("blockquote", { class: "rv-text " + text.cls, text: text.text }), base + "text", { placeholder: "Click here and paste this review’s words" }) : null;
        var links = srcs.map(function (s) { var src = srcMap[s]; return src ? h("a", { href: r.url || src.url, target: "_blank", rel: "noopener", text: s }) : h("span", { text: s }); });
        var meta = [];
        links.forEach(function (l, k) { if (k) meta.push(" & "); meta.push(l); });
        var card = h("article", { class: "rv" + (hasText ? "" : " rv-short") + (r.hidden ? " rv-hidden" : ""), "data-review": x.i }, [
          h("div", { class: "rv-top" }, [stars(r.rating), r.project ? editable(h("span", { class: "rv-project", text: r.project }), base + "project", { single: true }) : null]),
          quote,
          h("footer", { class: "rv-by" }, [
            editable(h("span", { class: "rv-name", text: r.name }), base + "name", { single: true }),
            h("span", { class: "rv-where" }, meta.concat([r.date ? ", " + r.date : ""]))
          ]),
          r.hidden ? h("div", { class: "rv-flag", text: "Hidden from the site" }) : null
        ]);
        list.appendChild(card);
        // long reviews: show the start, with a Read more button
        if (quote && !EDIT) {
          requestAnimationFrame(function () {
            if (quote.scrollHeight > quote.clientHeight + 4) {
              var more = h("button", { class: "rv-more", type: "button", text: "Read more", onclick: function () {
                var open = card.classList.toggle("open"); more.textContent = open ? "Show less" : "Read more";
              } });
              quote.parentNode.insertBefore(more, quote.nextSibling);
            }
          });
        }
      });
    }
    ["All"].concat((R.sources || []).map(function (s) { return s.name; })).forEach(function (name) {
      var b = h("button", { type: "button", class: "rv-chip", "aria-pressed": name === current ? "true" : "false", text: name, onclick: function () {
        current = name; filters.querySelectorAll("button").forEach(function (x) { x.setAttribute("aria-pressed", x === b ? "true" : "false"); }); draw();
      } });
      filters.appendChild(b);
    });
    var intro = textOrPlaceholder(R.intro, "A sentence to introduce your reviews");
    root.appendChild(h("div", { class: "wrap page rv-page" }, [
      editable(h("h1", { text: R.heading || "Reviews" }), "reviews.heading", { single: true }),
      editable(h("p", { class: "lead " + intro.cls, text: intro.text }), "reviews.intro", { placeholder: "A sentence to introduce your reviews" }),
      summary, filters, list,
      R.writeUrl ? h("p", { class: "rv-write" }, [h("a", { class: "btn", href: R.writeUrl, target: "_blank", rel: "noopener", text: "Write a review on Google" })]) : null
    ]));
    draw();
  }

  /* ---------- press ----------
     Articles grouped by year (newest first, in the order set in the editor).
     Each can link to the article online and/or show scanned pages. */
  var PR_ICON = {
    prev: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>',
    next: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>',
    close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>'
  };
  var prKeyHandler = null;
  function pressFull(ref) { return resolveRef(ref, "full"); }
  function pressThumb(ref) {
    if (/^images\/press\//.test(ref) && !/\.pdf$/i.test(ref)) return u(ref.replace(/^images\/press\//, "images/press/thumbs/"));
    return resolveRef(ref, "mip");
  }
  function pressImg(ref, cls, alt) {
    var img = h("img", { class: cls || "", src: pressThumb(ref), alt: alt || "", loading: "lazy", decoding: "async" });
    var full = pressFull(ref);
    if (full && full !== img.getAttribute("src")) img.onerror = function () { img.onerror = null; img.src = full; };
    return img;
  }
  function yearOf(date) { var m = /\b(19|20)\d\d\b/.exec(date || ""); return m ? m[0] : ""; }
  function openPages(item, start) {
    var pages = (item.scans || []).filter(function (s) { return !/\.pdf$/i.test(s); });
    if (!pages.length) return;
    var cur = Math.max(0, pages.indexOf((item.scans || [])[start]));
    var view = h("img", { class: "view", alt: "" });
    var count = h("div", { class: "lb-count" });
    var cap = h("div", { class: "lb-caption", text: [item.outlet, item.date].filter(Boolean).join(", ") });
    var multi = pages.length > 1;
    var lb = h("div", { class: "lightbox pr-viewer open", role: "dialog", "aria-modal": "true", "aria-label": (item.headline || "Article") + ", pages" }, [
      view,
      multi ? h("button", { class: "lb-btn lb-prev", type: "button", "aria-label": "Previous page", html: PR_ICON.prev, onclick: function () { show(cur - 1); } }) : null,
      multi ? h("button", { class: "lb-btn lb-next", type: "button", "aria-label": "Next page", html: PR_ICON.next, onclick: function () { show(cur + 1); } }) : null,
      h("button", { class: "lb-btn lb-close", type: "button", "aria-label": "Close", html: PR_ICON.close, onclick: close }),
      multi ? count : null,
      h("div", { class: "lb-bar" }, [cap])
    ]);
    function show(i) {
      cur = (i + pages.length) % pages.length;
      view.src = pressFull(pages[cur]);
      view.alt = (item.headline || "Article") + ", page " + (cur + 1);
      count.textContent = "Page " + (cur + 1) + " of " + pages.length;
      var nx = new Image(); nx.src = pressFull(pages[(cur + 1) % pages.length]);
    }
    function close() {
      document.removeEventListener("keydown", prKeyHandler); prKeyHandler = null;
      if (lb.parentNode) lb.parentNode.removeChild(lb);
      document.body.classList.remove("no-scroll");
    }
    lb.addEventListener("click", function (e) { if (e.target === lb) close(); });
    var sx = null;
    lb.addEventListener("touchstart", function (e) { sx = e.touches[0].clientX; }, { passive: true });
    lb.addEventListener("touchend", function (e) { if (sx === null) return; var dx = e.changedTouches[0].clientX - sx; sx = null; if (multi && Math.abs(dx) > 40) show(cur + (dx < 0 ? 1 : -1)); });
    if (prKeyHandler) document.removeEventListener("keydown", prKeyHandler);
    prKeyHandler = function (e) {
      if (e.key === "Escape") close();
      else if (multi && e.key === "ArrowRight") show(cur + 1);
      else if (multi && e.key === "ArrowLeft") show(cur - 1);
    };
    document.addEventListener("keydown", prKeyHandler);
    document.body.appendChild(lb);
    document.body.classList.add("no-scroll");
    show(cur);
    lb.querySelector(".lb-close").focus();
  }
  function renderPress(root) {
    var PR = S.press || {};
    setMeta((PR.heading || "Press") + " | " + S.name + ", " + place(), PR.intro || ("Articles about " + S.owner + " and the " + S.name + " team in Carmel Magazine, Monterey County Weekly, The Carmel Pine Cone and more."));
    var items = (PR.items || []).map(function (it, i) { return { it: it, i: i }; }).filter(function (x) { return EDIT || !x.it.hidden; });
    var intro = textOrPlaceholder(PR.intro, "A sentence to introduce the articles");
    var list = h("div", { class: "pr-list" });
    var group = null, groupYear = null;
    items.forEach(function (x) {
      var it = x.it, base = "press.items." + x.i + ".";
      var yr = yearOf(it.date);
      if (!group || yr !== groupYear) {
        groupYear = yr;
        group = h("div", { class: "pr-items" });
        list.appendChild(h("section", { class: "pr-year" + (yr ? "" : " pr-undated"), "aria-label": yr || "More articles" }, [
          h("h2", { class: "pr-yr", text: yr || "" }), group
        ]));
      }
      var scans = it.scans || [];
      var pages = scans.filter(function (s) { return !/\.pdf$/i.test(s); });
      var pdfs = scans.filter(function (s) { return /\.pdf$/i.test(s); });
      // headline: a link to the article (or to the scanned pages when there is no link)
      var headText = it.headline || (EDIT ? "" : it.outlet);
      var head;
      var hl = textOrPlaceholder(it.headline, "Headline");
      if (EDIT) head = h("h3", { class: "pr-head" }, [editable(h("span", { class: hl.cls, text: hl.text }), base + "headline", { single: true, placeholder: "Headline" })]);
      else if (it.url) head = h("h3", { class: "pr-head" }, [h("a", { href: it.url, target: "_blank", rel: "noopener", text: headText })]);
      else if (pages.length) head = h("h3", { class: "pr-head" }, [h("button", { type: "button", class: "pr-head-btn", text: headText, onclick: function () { openPages(it, 0); } })]);
      else head = h("h3", { class: "pr-head", text: headText });
      var date = textOrPlaceholder(it.date, "Date");
      var author = textOrPlaceholder(it.author, "Writer");
      var meta = h("p", { class: "pr-meta" }, EDIT ? [
        editable(h("span", { class: date.cls, text: date.text }), base + "date", { single: true, placeholder: "Date" }), ", by ",
        editable(h("span", { class: author.cls, text: author.text }), base + "author", { single: true, placeholder: "Writer" })
      ] : [it.date || "", it.date && it.author ? ", " : "", it.author ? "by " + it.author : ""]);
      var sum = textOrPlaceholder(it.summary, "One or two sentences about the article");
      var outlet = textOrPlaceholder(it.outlet, "Publication");
      var actions = [];
      if (it.url) actions.push(h("a", { class: "pr-link", href: it.url, target: "_blank", rel: "noopener", text: "Read the article" }));
      if (pages.length) actions.push(h("button", { type: "button", class: "pr-link", text: pages.length === 1 ? "See the page" : "See the " + pages.length + " pages", onclick: function () { openPages(it, 0); } }));
      pdfs.forEach(function (p, k) { actions.push(h("a", { class: "pr-link", href: u(p), target: "_blank", rel: "noopener", text: pdfs.length > 1 ? "PDF " + (k + 1) : "PDF" })); });
      var strip = pages.length ? h("div", { class: "pr-scans" }, pages.map(function (p, k) {
        return h("button", { type: "button", class: "pr-scan", "aria-label": "Page " + (k + 1) + " of the article", onclick: function () { openPages(it, scans.indexOf(p)); } }, [pressImg(p, "", "")]);
      })) : null;
      var photoRef = it.photo || pages[0] || "";
      var fig = null;
      if (photoRef) {
        var pic = pressImg(photoRef, "", it.photo ? "Our work: " + (it.headline || it.outlet || "") : "First page of the article");
        fig = h("figure", { class: "pr-photo" + (it.photo ? (/cover/i.test(it.photo) ? " is-cover" : "") : " is-scan") }, [
          !it.photo && pages.length ? h("button", { type: "button", "aria-label": "See the pages", onclick: function () { openPages(it, 0); } }, [pic]) : pic
        ]);
      } else if (EDIT) fig = h("figure", { class: "pr-photo pr-empty" }, [h("span", { text: "Add a photo in Settings › Press page" })]);
      group.appendChild(h("article", { class: "pr" + (it.hidden ? " pr-hidden" : "") + (fig ? "" : " no-photo"), "data-press": x.i }, [
        h("div", { class: "pr-body" }, [
          (EDIT || (it.outlet && it.headline)) ? editable(h("p", { class: "pr-outlet " + outlet.cls, text: outlet.text }), base + "outlet", { single: true, placeholder: "Publication" }) : null,
          head, meta,
          (it.summary || EDIT) ? editable(h("p", { class: "pr-sum " + sum.cls, text: sum.text }), base + "summary", { placeholder: "One or two sentences about the article" }) : null,
          actions.length ? h("p", { class: "pr-actions" }, actions) : null,
          pages.length > 1 ? strip : null,
          it.hidden ? h("div", { class: "pr-flag", text: "Hidden from the site" }) : null
        ]),
        fig
      ]));
    });
    if (!items.length) list.appendChild(h("p", { class: "empty", text: EDIT ? "No articles yet. Add one in Settings › Press page." : "Articles coming soon." }));
    root.appendChild(h("div", { class: "wrap page pr-page" }, [
      editable(h("h1", { text: PR.heading || "Press" }), "press.heading", { single: true }),
      editable(h("p", { class: "lead " + intro.cls, text: intro.text }), "press.intro", { placeholder: "A sentence to introduce the articles" }),
      list
    ]));
  }

  /* ---------- editor bridge ---------- */
  function currentPage() {
    var main = document.getElementById("main");
    var kind = (main && main.getAttribute("data-page")) || pageName().replace(".html", "");
    return { page: kind, slug: kind === "gallery" ? param("c") : "" };
  }
  function refFor(target) {
    var ed = target.closest("[data-edit]");
    if (ed) return { kind: "text", path: ed.getAttribute("data-edit"), text: ed.innerText.slice(0, 60) };
    var fig = target.closest("figure[data-photo]");
    if (fig) return { kind: "photo", slug: param("c"), index: +fig.getAttribute("data-photo"), file: fig.getAttribute("data-file"), source: fig.getAttribute("data-kind") };
    var rv = target.closest("[data-review]");
    if (rv) return { kind: "review", index: +rv.getAttribute("data-review"), text: (rv.querySelector(".rv-name") || {}).innerText || "" };
    var pr = target.closest("[data-press]");
    if (pr) return { kind: "press", index: +pr.getAttribute("data-press"), text: ((pr.querySelector(".pr-head") || {}).innerText || "").slice(0, 60) };
    var tile = target.closest(".tile[data-slug]");
    if (tile) return { kind: "gallery", slug: tile.getAttribute("data-slug") };
    var txt = (target.innerText || target.alt || target.getAttribute("aria-label") || "").trim().slice(0, 60);
    return { kind: "element", tag: target.tagName.toLowerCase(), text: txt, cls: target.className && String(target.className).split(" ")[0] };
  }
  function setupEditBridge() {
    if (!EDIT) return;
    var style = document.createElement("style");
    style.textContent =
      "[data-edit]{outline:1px dashed rgba(159,174,118,.45);outline-offset:3px;border-radius:2px;cursor:text;min-width:1em;display:inline-block;min-height:1em}" +
      "p[data-edit],h1[data-edit],h2[data-edit],li[data-edit],dt[data-edit],div[data-edit]{display:block}" +
      "[data-edit]:hover{outline-color:#9fae76}[data-edit]:focus{outline:2px solid #9fae76;background:rgba(159,174,118,.08)}" +
      ".placeholder{opacity:.5;font-style:italic}" +
      "body.note-mode *{cursor:crosshair!important}body.note-mode .masonry figure:hover,body.note-mode .tile:hover,body.note-mode [data-edit]:hover{outline:3px solid #c89b4a!important;outline-offset:2px}" +
      "body.note-mode [data-edit]{pointer-events:auto}";
    document.head.appendChild(style);
    document.addEventListener("click", function (e) {
      if (!noteMode) return;
      e.preventDefault(); e.stopPropagation();
      var ref = refFor(e.target);
      ref.page = currentPage().page; ref.pageSlug = currentPage().slug;
      post({ type: "note", ref: ref });
    }, true);
    window.addEventListener("message", function (e) {
      var m = e.data || {};
      if (m.type === "render") {
        if (m.site) window.SITE = m.site;
        if (m.photos) window.PHOTOS = m.photos;
        if (m.legacy) window.LEGACY = m.legacy;
        if (m.captions) window.CAPTIONS = m.captions;
        window.__BLOBS__ = m.blobs || {};
        build();
      } else if (m.type === "noteMode") {
        noteMode = !!m.on;
        document.body.classList.toggle("note-mode", noteMode);
        document.querySelectorAll("[data-edit]").forEach(function (el) { el.contentEditable = noteMode ? "false" : (el.getAttribute("data-ce") || "true"); });
      } else if (m.type === "highlight") {
        document.querySelectorAll("figure.selected").forEach(function (f) { f.classList.remove("selected"); });
        var f = document.querySelector('figure[data-photo="' + m.index + '"]');
        if (f) { f.classList.add("selected"); f.scrollIntoView({ block: "center", behavior: "smooth" }); }
      }
    });
    window.addEventListener("beforeunload", function () { post({ type: "leaving" }); });
  }

  /* ---------- boot ---------- */
  function build() {
    loadGlobals();
    var head = document.getElementById("header");
    var main = document.getElementById("main");
    var foot = document.getElementById("footer");
    document.querySelectorAll(".lightbox").forEach(function (old) { old.parentNode.removeChild(old); });
    if (prKeyHandler) { document.removeEventListener("keydown", prKeyHandler); prKeyHandler = null; }
    document.body.classList.remove("no-scroll");
    if (head) { head.innerHTML = ""; renderHeader(head); }
    if (main) {
      var kind = main.getAttribute("data-page") || pageName().replace(".html", "");
      if (kind === "index" || kind === "home" || kind === "gallery" || kind === "services" || kind === "contact" || kind === "reviews" || kind === "press") main.innerHTML = "";
      if (kind === "index" || kind === "home") renderHome(main);
      else if (kind === "gallery") renderGallery(main);
      else if (kind === "services") renderServices(main);
      else if (kind === "contact") renderContact(main);
      else if (kind === "reviews") renderReviews(main);
      else if (kind === "press") renderPress(main);
      /* any other page: its HTML is written directly in the file */
    }
    if (foot) { foot.innerHTML = ""; renderFooter(foot); }
    setCanonical();
    if (EDIT) {
      document.querySelectorAll("[data-edit]").forEach(function (el) { el.setAttribute("data-ce", el.contentEditable); });
      var style = document.getElementById("edit-select-style");
      if (!style) { style = document.createElement("style"); style.id = "edit-select-style"; style.textContent = "figure.selected button{outline:3px solid #9fae76;outline-offset:2px}"; document.head.appendChild(style); }
    }
  }
  document.addEventListener("DOMContentLoaded", function () {
    setupEditBridge();
    build();
    var cp = currentPage();
    post({ type: "ready", page: cp.page, slug: cp.slug, href: location.href });
  });
})();
