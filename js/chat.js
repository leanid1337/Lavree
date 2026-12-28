/* LAVREE studio - AI order chat (floating button + panel, built here for every page) */
(function () {
  "use strict";

  var L = window.LAVREE;

  var ENDPOINT = "https://primary-production-da5be7bb.up.railway.app/webhook/012df32e-31e9-47f8-901a-fc8e629bf4fc/chat";
  var STORE_KEY = "lavree_chat";
  var TIMEOUT = 60000;
  var MAX = 500;
  var COUNT_FROM = 400; /* the counter only appears once the limit is near */

  /* The language is whatever <html lang> says, so a page (or a future language
     switch) only has to set that attribute; the chat follows it live. */
  var TEXT = {
    cs: {
      order: "Objednat v chatu",
      open: "Objednat v chatu s AI asistentem",
      unread: "Objednat v chatu s AI asistentem, nová zpráva",
      viaInstagram: "nebo přes Instagram",
      pickSize: "Nejdříve prosím vyberte velikost.",
      bagTitle: "Vaše taška",
      bagText: "Objednávku přijme náš AI asistent v chatu.",
      bagEmpty: "Taška je zatím prázdná. S výběrem vám poradí náš AI asistent v chatu.",
      wish: "Chci si objednat: ",
      color: "barva ",
      size: "velikost ",
      title: "AI asistent",
      close: "Zavřít chat",
      reset: "Nová konverzace",
      log: "Konverzace",
      greeting: "Dobrý den! Jsem AI asistent studia LAVREE. Pomůžu vám vybrat kousek a rovnou přijmu objednávku. Co hledáte?",
      you: "Vy: ",
      bot: "Asistent: ",
      typing: "Píše odpověď",
      input: "Napište zprávu",
      send: "Odeslat",
      note: "V chatu odpovídá AI.",
      privacy: "Ochrana osobních údajů",
      failed: "Odpověď nedorazila. Vaše objednávka už ale může být uložená. Než ji znovu potvrdíte, zeptejte se prosím tady v chatu, jestli ji máme."
    },
    en: {
      order: "Order in chat",
      open: "Order in chat with the AI assistant",
      unread: "Order in chat with the AI assistant, new message",
      viaInstagram: "or order via Instagram",
      pickSize: "Please choose a size first.",
      bagTitle: "Your bag",
      bagText: "Our AI assistant takes the order in the chat.",
      bagEmpty: "Your bag is empty for now. Our AI assistant in the chat can help you choose.",
      wish: "I would like to order: ",
      color: "color ",
      size: "size ",
      title: "AI assistant",
      close: "Close chat",
      reset: "New conversation",
      log: "Conversation",
      greeting: "Hello! I am the AI assistant of LAVREE studio. I will help you choose a piece and can take your order right here. What are you looking for?",
      you: "You: ",
      bot: "Assistant: ",
      typing: "Writing a reply",
      input: "Write a message",
      send: "Send",
      note: "This chat is answered by AI.",
      privacy: "Privacy policy",
      failed: "The reply did not arrive. Your order may already be saved, so before you confirm it again, please ask here in the chat whether we have it."
    }
  };
  function t(key) {
    var lang = (document.documentElement.lang || "").toLowerCase();
    return TEXT[lang.indexOf("cs") === 0 ? "cs" : "en"][key];
  }

  /* ---------- session ---------- */
  function newId() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    /* Safari before 15.4 has no randomUUID: same v4 format from the same source */
    var b = crypto.getRandomValues(new Uint8Array(16));
    b[6] = (b[6] & 15) | 64;
    b[8] = (b[8] & 63) | 128;
    var hex = Array.prototype.map.call(b, function (x) {
      return (x + 256).toString(16).slice(1);
    }).join("");
    return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
  }

  /* items: { role: "user" | "bot", text } or { role: "failed" }
     order: key of the last order request sent from a button
     queue: order requests { key, text } waiting for the current reply */
  function fresh() {
    return { id: newId(), items: [], pending: false, unread: false, order: "", queue: [] };
  }
  function save() {
    try { sessionStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) {}
  }
  function load() {
    var s = null;
    try { s = JSON.parse(sessionStorage.getItem(STORE_KEY)); } catch (e) {}
    if (!s || typeof s.id !== "string" || !Array.isArray(s.items)) return fresh();
    s.items = s.items.filter(function (m) {
      return m && (m.role === "failed" ||
        ((m.role === "user" || m.role === "bot") && typeof m.text === "string"));
    });
    s.queue = (Array.isArray(s.queue) ? s.queue : []).filter(function (q) {
      return q && typeof q.text === "string";
    });
    /* The page was left while a reply was on its way. That reply is gone, but
       the message may have been handled, so say so instead of resending it. */
    if (s.pending) {
      s.pending = false;
      s.unread = true;
      s.items.push({ role: "failed" });
    }
    return s;
  }
  var state;

  /* ---------- message text -> DOM nodes (never innerHTML) ---------- */
  function linkify(parent, text) {
    var re = /https:\/\/[^\s<>"*]+/gi;
    var last = 0, m;
    while ((m = re.exec(text))) {
      var raw = m[0].replace(/[.,;:!?'\u2019\u201d\u201c\]]+$/, "");
      /* a closing bracket belongs to the sentence unless the URL opened one */
      while (/\)$/.test(raw) && raw.split("(").length < raw.split(")").length) {
        raw = raw.slice(0, -1).replace(/[.,;:!?]+$/, "");
      }
      var url = null;
      try { url = new URL(raw); } catch (e) {}
      if (!url || url.protocol !== "https:") continue;
      parent.appendChild(document.createTextNode(text.slice(last, m.index)));
      var a = document.createElement("a");
      a.href = url.href;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.textContent = raw;
      parent.appendChild(a);
      last = m.index + raw.length;
      re.lastIndex = last;
    }
    parent.appendChild(document.createTextNode(text.slice(last)));
  }
  function rich(parent, text) {
    text.split(/\*\*(?=\S)([^\n]+?)\*\*/).forEach(function (part, i) {
      if (!part) return;
      var into = parent;
      if (i % 2) into = parent.appendChild(document.createElement("strong"));
      linkify(into, part);
    });
  }

  /* ---------- markup ---------- */
  function el(tag, cls, attrs) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    Object.keys(attrs || {}).forEach(function (k) { n.setAttribute(k, attrs[k]); });
    return n;
  }
  function closeIcon() {
    var NS = "http://www.w3.org/2000/svg";
    var svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    [["5", "19"], ["19", "5"]].forEach(function (x) { /* same cross as ICONS.close */
      var l = document.createElementNS(NS, "line");
      l.setAttribute("x1", x[0]); l.setAttribute("y1", "5");
      l.setAttribute("x2", x[1]); l.setAttribute("y2", "19");
      svg.appendChild(l);
    });
    return svg;
  }

  var ui = {};
  function build() {
    ui.launcher = el("button", "chat-launcher", {
      type: "button", "aria-haspopup": "dialog", "aria-expanded": "false", "aria-controls": "chat-panel"
    });
    ui.panel = el("section", "chat-panel", {
      id: "chat-panel", role: "dialog", "aria-labelledby": "chat-title", tabindex: "-1"
    });

    var head = el("div", "chat-panel__head");
    ui.title = el("h2", "chat-panel__title", { id: "chat-title" });
    ui.reset = el("button", "chat-panel__reset", { type: "button" });
    ui.close = el("button", "chat-panel__close", { type: "button" });
    ui.close.appendChild(closeIcon());
    head.append(ui.title, ui.reset, ui.close);

    ui.log = el("div", "chat-log", { role: "log", "aria-live": "polite", tabindex: "0" });

    ui.form = el("form", "chat-form");
    ui.label = el("label", "visually-hidden", { "for": "chat-input" });
    ui.input = el("textarea", "chat-form__input", {
      id: "chat-input", rows: "1", maxlength: String(MAX), autocomplete: "off", enterkeyhint: "send"
    });
    ui.send = el("button", "chat-form__send", { type: "submit" });
    ui.form.append(ui.label, ui.input, ui.send);

    var foot = el("div", "chat-panel__foot");
    var note = el("p", "chat-panel__note");
    ui.note = el("span");
    ui.privacy = el("a", "", { href: "legal.html#privacy" });
    note.append(ui.note, " ", ui.privacy);
    ui.count = el("span", "chat-panel__count");
    foot.append(note, ui.count);

    ui.panel.append(head, ui.log, ui.form, foot);
    document.body.append(ui.launcher, ui.panel);
  }

  /* ---------- rendering ---------- */
  function addMessage(role, text) {
    var row = el("div", "chat-msg chat-msg--" + role);
    if (role !== "failed") {
      var who = el("span", "visually-hidden");
      who.textContent = t(role === "user" ? "you" : "bot");
      row.appendChild(who);
    }
    var body = el("p");
    if (role === "bot") rich(body, text);
    else body.textContent = role === "failed" ? t("failed") : text;
    row.appendChild(body);
    ui.log.appendChild(row);
    return row;
  }
  /* A reply longer than the window is shown from its first line, not its last. */
  function scrollTo(row) {
    ui.log.scrollTop = Math.min(row.offsetTop - 20, ui.log.scrollHeight);
  }
  function showTyping() {
    ui.typing = el("p", "chat-typing");
    ui.typing.textContent = t("typing");
    ui.log.appendChild(ui.typing);
    ui.log.scrollTop = ui.log.scrollHeight;
  }
  function hideTyping() {
    if (ui.typing) ui.typing.remove();
    ui.typing = null;
  }
  function renderLog() {
    ui.log.textContent = "";
    ui.typing = null;
    addMessage("bot", t("greeting"));
    state.items.forEach(function (m) { addMessage(m.role, m.text); });
    if (state.pending) showTyping();
    ui.log.scrollTop = ui.log.scrollHeight;
  }
  function renderLabels() {
    /* the page's own order buttons share these texts */
    document.querySelectorAll("[data-chat-text]").forEach(function (n) {
      n.textContent = t(n.getAttribute("data-chat-text"));
    });
    ui.title.textContent = t("title");
    ui.reset.textContent = t("reset");
    ui.close.setAttribute("aria-label", t("close"));
    ui.log.setAttribute("aria-label", t("log"));
    ui.label.textContent = t("input");
    ui.input.placeholder = t("input");
    ui.send.textContent = t("send");
    ui.note.textContent = t("note");
    ui.privacy.textContent = t("privacy");
  }
  function sync() {
    ui.launcher.textContent = t(isOpen ? "close" : "order");
    ui.launcher.setAttribute("aria-label", t(isOpen ? "close" : state.unread ? "unread" : "open"));
    ui.launcher.classList.toggle("has-unread", state.unread);
    ui.reset.hidden = !state.items.length;
    ui.reset.disabled = state.pending;
    ui.input.readOnly = state.pending; /* not disabled: that would drop the focus */
    ui.form.classList.toggle("is-waiting", state.pending);
    ui.send.disabled = state.pending || !ui.input.value.trim();
  }
  function fitInput() {
    ui.input.style.height = "auto";
    ui.input.style.height = ui.input.scrollHeight + "px";
    var n = ui.input.value.length;
    ui.count.textContent = n >= COUNT_FROM ? n + " / " + MAX : "";
  }

  /* ---------- sending ---------- */
  var turn = 0; /* a reply that belongs to an earlier turn is ignored */
  var request = null;

  function ask(text) {
    var ctrl = request = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, TIMEOUT);
    function done() { clearTimeout(timer); }
    var reply = fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "sendMessage", sessionId: state.id, chatInput: text }),
      signal: ctrl.signal
    }).then(function (res) {
      if (!res.ok) throw new Error("HTTP " + res.status);
      return res.json(); /* rejects when the body is not JSON */
    }).then(function (data) {
      var out = data && data.output;
      if (typeof out !== "string" || !out.trim()) throw new Error("No output");
      return out.trim();
    });
    reply.then(done, done);
    return reply;
  }

  /* One message, one request. A failed one is never sent again from here: a
     repeated confirmation could place the same order twice. */
  function send() {
    var text = ui.input.value.trim().slice(0, MAX);
    if (!text || state.pending) return;
    ui.input.value = "";
    fitInput();
    dispatch(text);
  }
  function dispatch(text, key) {
    state.items.push({ role: "user", text: text });
    state.pending = true;
    if (key) state.order = key;
    save();
    scrollTo(addMessage("user", text));
    showTyping();
    sync();

    var mine = ++turn;
    function finish(item) {
      if (mine !== turn) return;
      state.pending = false;
      state.items.push(item);
      state.unread = !isOpen;
      save();
      hideTyping();
      scrollTo(addMessage(item.role, item.text));
      sync();
      if (state.queue.length) {
        var next = state.queue.shift();
        showQueue();
        dispatch(next.text, next.key);
      }
    }
    ask(text).then(function (out) {
      finish({ role: "bot", text: out });
    }, function () {
      finish({ role: "failed" });
    });
  }

  /* ---------- order buttons (product page, bag) ----------
     item: { id, color, size }; a missing color or size is simply left out */
  function describe(item) {
    var p = L.productById(item.id);
    if (!p) return "";
    return p.name + (item.color ? ", " + t("color") + item.color : "") +
      (item.size ? ", " + t("size") + item.size : "");
  }
  /* the waiting requests sit in the locked field until their turn */
  function showQueue() {
    ui.input.value = state.queue.map(function (q) { return q.text; }).join("\n");
    fitInput();
  }
  /* A request that never left (the page was closed first) comes back as a
     draft: the visitor sends it, the page does not. */
  function restoreDraft() {
    if (!state.queue.length) return;
    showQueue();
    state.queue = [];
  }
  /* Opens the chat and sends one request for all the items. Returns false when
     nothing was sent because the same request already is in the conversation. */
  function orderItems(items) {
    var counts = {}, first = {};
    items.forEach(function (item) {
      if (!L.productById(item.id)) return;
      var k = [item.id, item.color || "", item.size || ""].join("|");
      counts[k] = (counts[k] || 0) + 1;
      first[k] = item;
    });
    var keys = Object.keys(counts).sort();
    if (!isOpen) open();
    if (!keys.length) return false;
    var key = keys.map(function (k) { return counts[k] + "x" + k; }).join(";");
    var last = state.queue.length ? state.queue[state.queue.length - 1].key : state.order;
    if (key === last) return false;
    var text = t("wish") + keys.map(function (k) {
      return (counts[k] > 1 ? counts[k] + "x " : "") + describe(first[k]);
    }).join("; ") + ".";
    if (state.pending) {
      state.queue.push({ key: key, text: text });
      save();
      showQueue();
    } else {
      dispatch(text, key);
    }
    return true;
  }
  L.chat = { text: t, describe: describe, orderItems: orderItems };

  function reset() {
    if (state.pending) return;
    state = fresh();
    save();
    ui.input.value = "";
    fitInput();
    renderLog();
    sync();
    ui.input.focus();
  }

  /* ---------- open / close ---------- */
  var isOpen = false;
  /* the same condition as the full screen rule in chat.css */
  var full = window.matchMedia("(max-width: 768px), (max-height: 600px)");
  var pointer = window.matchMedia("(hover: hover) and (pointer: fine)");

  /* Full screen the panel is a modal; as a corner panel the page stays usable. */
  function applyMode() {
    var modal = isOpen && full.matches;
    document.documentElement.classList.toggle("chat-lock", modal);
    if (modal) ui.panel.setAttribute("aria-modal", "true");
    else ui.panel.removeAttribute("aria-modal");
    fitViewport();
  }
  /* The on-screen keyboard shrinks the visual viewport only, so the full screen
     panel is sized to that and the input stays above the keys. */
  function fitViewport() {
    var v = window.visualViewport;
    var on = v && isOpen && full.matches && Math.abs(v.scale - 1) < 0.01;
    ui.panel.style.height = on ? v.height + "px" : "";
    ui.panel.style.top = on ? v.offsetTop + "px" : "";
  }

  var opener = null; /* where the focus goes back to */
  function open() {
    opener = document.activeElement;
    isOpen = true;
    state.unread = false;
    save();
    ui.panel.classList.add("is-open");
    ui.launcher.classList.add("is-open");
    ui.launcher.setAttribute("aria-expanded", "true");
    applyMode();
    applyGate();
    place();
    sync();
    ui.log.scrollTop = ui.log.scrollHeight;
    /* on a touch screen focusing the field would throw the keyboard up at once */
    (pointer.matches ? ui.input : ui.panel).focus({ preventScroll: true });
  }
  function close() {
    isOpen = false;
    ui.panel.classList.remove("is-open");
    ui.launcher.classList.remove("is-open");
    ui.launcher.setAttribute("aria-expanded", "false");
    applyMode();
    readScroll();
    place();
    sync();
    var back = [opener, ui.launcher].filter(function (n) {
      return n && n !== document.body && n.isConnected && getComputedStyle(n).visibility === "visible";
    })[0];
    if (back) back.focus({ preventScroll: true });
    else if (document.activeElement) document.activeElement.blur();
  }

  /* ---------- when the button is there at all ----------
     Homepage: not while the hero section is on screen. Other pages: after a
     first stretch of scrolling, or at once if the page has none to offer.
     An open chat keeps its button wherever the page is. */
  var START = 300;
  var hero = null, due = false;
  function applyGate() { ui.launcher.classList.toggle("is-off", !(due || isOpen)); }
  function readScroll() {
    if (!hero) {
      var room = document.documentElement.scrollHeight - window.innerHeight;
      due = room < START || window.scrollY >= START;
    }
    applyGate();
  }
  function initGate() {
    var first = document.querySelector("[data-home-slider] [data-slide]");
    if (first && "IntersectionObserver" in window) {
      hero = first;
      /* a tenth, not zero: a section resting exactly on the edge still counts
         as intersecting */
      new IntersectionObserver(function (entries) {
        due = entries[entries.length - 1].intersectionRatio < 0.1;
        applyGate();
        settleIn(180);
      }, { threshold: 0.1 }).observe(hero);
    } else if (first) {
      hero = first;
      due = true;
    }
    readScroll();
  }

  /* ---------- keeping the button off the page's own controls ----------
     It fades out the moment a control scrolls under it and comes back, above
     that control if need be, once the page is still. Anything added later (a
     cookie banner, say) only needs the data-chat-avoid attribute. */
  var AVOID = "[data-chat-avoid], .card__wish, .pdp-nav, .pdp-wish, .pdp-swatches button, " +
    ".pdp-sizes button, .pdp-findsize, .info-tip__btn, .pdp-cta, .accordion__trigger, " +
    ".pdp-dm, .editorial-cta a, .campaign-content a, .plp-tools button, .newsletter form, " +
    ".country-switch, .footer-col a, .slide-dots button";
  var GAP = 12;
  var REACH = 0.4; /* share of the window it may climb before it steps aside instead */
  var lift = 0, idle = null, ticking = false;

  /* rect of the button's slot at a given lift, whatever it is doing right now */
  function slot(up) {
    var h = ui.launcher.offsetHeight, w = ui.launcher.offsetWidth;
    var cs = getComputedStyle(ui.launcher);
    var right = document.documentElement.clientWidth - parseFloat(cs.right);
    var bottom = window.innerHeight - parseFloat(cs.bottom) + lift - up;
    return { left: right - w, right: right, top: bottom - h, bottom: bottom };
  }
  function hits(box) {
    return Array.prototype.map.call(document.querySelectorAll(AVOID), function (n) {
      return n.getBoundingClientRect();
    }).filter(function (r) {
      return r.width && r.height && r.left < box.right + GAP && r.right > box.left - GAP &&
        r.top < box.bottom + GAP && r.bottom > box.top - GAP;
    });
  }
  function place() {
    if (isOpen) { /* the panel stands on the button, so both stay in the corner */
      lift = 0;
      ui.launcher.style.setProperty("--chat-lift", "0px");
      ui.launcher.classList.remove("is-yielding");
      return;
    }
    var header = document.querySelector(".site-header");
    var ceiling = (header ? header.offsetHeight : 0) + GAP;
    var up = 0, base = slot(0).bottom, found = false;
    for (var i = 0; i < 12; i++) {
      var box = slot(up);
      if (box.top < ceiling || up > window.innerHeight * REACH) break;
      var under = hits(box);
      if (!under.length) { found = true; break; }
      var top = Math.min.apply(null, under.map(function (r) { return r.top; }));
      up = base - top + GAP + 1;
    }
    if (found) {
      lift = up;
      ui.launcher.style.setProperty("--chat-lift", up + "px");
    }
    ui.launcher.classList.toggle("is-yielding", !found);
  }
  function settleIn(ms) {
    clearTimeout(idle);
    idle = setTimeout(function () { if (!isOpen) place(); }, ms);
  }
  function onMove() {
    settleIn(180);
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(function () {
      ticking = false;
      readScroll();
      if (!isOpen && hits(slot(lift)).length) ui.launcher.classList.add("is-yielding");
    });
  }

  /* ---------- events ---------- */
  function bind() {
    ui.launcher.addEventListener("click", function (e) {
      if (e.detail > 1) return; /* a double click must not open and close at once */
      if (isOpen) close(); else open();
    });
    ui.close.addEventListener("click", close);
    ui.reset.addEventListener("click", reset);
    ui.privacy.addEventListener("click", function () { if (full.matches) close(); });

    ui.form.addEventListener("submit", function (e) { e.preventDefault(); send(); });
    ui.input.addEventListener("input", function () { fitInput(); sync(); });
    ui.input.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        send();
      }
    });

    ui.panel.addEventListener("keydown", function (e) {
      if (e.key === "Escape") return;
      e.stopPropagation(); /* arrow keys here must not turn the product gallery */
      if (e.key !== "Tab" || !full.matches) return;
      var stops = Array.prototype.filter.call(
        ui.panel.querySelectorAll("button, textarea, a[href], [tabindex='0']"),
        function (n) { return !n.disabled && n.offsetParent; }
      );
      var first = stops[0], last = stops[stops.length - 1];
      var at = document.activeElement;
      if (e.shiftKey && (at === first || at === ui.panel)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && at === last) { e.preventDefault(); first.focus(); }
    });
    /* Capture: seen before the site's own Escape handler closes the menu or the
       preorder window, so one press closes only what is on top. */
    document.addEventListener("keydown", function (e) {
      if (e.key !== "Escape" || e.isComposing || !isOpen) return;
      if (document.querySelector(".modal.is-open, .menu-overlay.is-open")) return;
      close();
    }, true);

    full.addEventListener("change", applyMode);
    if (window.visualViewport) {
      visualViewport.addEventListener("resize", fitViewport);
      visualViewport.addEventListener("scroll", fitViewport);
    }

    /* capture: the homepage scrolls inside its slider, not the window */
    document.addEventListener("scroll", onMove, { passive: true, capture: true });
    window.addEventListener("resize", onMove);
    window.addEventListener("load", onMove);
    /* an accordion or filter panel opening moves the controls without a scroll */
    document.addEventListener("click", function () { settleIn(600); });

    new MutationObserver(function () { renderLabels(); renderLog(); sync(); })
      .observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });

    /* Leaving cancels a waiting request, and some browsers report that as a
       failure on the way out. Ignored here, it stays pending in the session, so
       the next page is the one to tell the visitor. */
    window.addEventListener("pagehide", function () { turn++; });

    /* Back button: this page can return from memory with an older conversation
       than the one the visitor carried on elsewhere in the tab. */
    window.addEventListener("pageshow", function (e) {
      if (!e.persisted) return;
      turn++;
      if (request) request.abort();
      state = load();
      if (isOpen) state.unread = false;
      restoreDraft();
      save();
      renderLog();
      sync();
    });
  }

  document.addEventListener("DOMContentLoaded", function () {
    state = load();
    build();
    restoreDraft();
    save();
    renderLabels();
    renderLog();
    sync();
    bind();
    initGate();
    place();
    /* photos and filters change how much there is to scroll */
    if ("ResizeObserver" in window) new ResizeObserver(onMove).observe(document.body);
  });
})();
