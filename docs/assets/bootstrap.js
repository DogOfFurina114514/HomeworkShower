/* Shared startup. Keep this ES5 so Lite does not depend on M3E. */
(function () {
  var script = document.currentScript;
  var root = document.documentElement;
  var page = script.getAttribute("data-page");
  var edition = script.getAttribute("data-edition") || "full";
  var base = script.src.split("assets/bootstrap.js")[0];
  var version = script.src.split("assets/bootstrap.js")[1];
  if (!window.Promise) {
    if (edition === "static") root.classList.remove("hs-booting");
    return;
  }

  var waiting = [];
  var router = null;
  var boot = window.hsBoot = {
    active: true,
    limit: limit,
    page: null,
    waitFor: function (work) {
      if (!boot.active) return;
      var pending = Promise.resolve(work);
      pending.catch(function () {}); // The pipeline joins these after script evaluation.
      waiting.push(pending);
    },
    navigate: function (url, options) {
      if (router) return router.navigate(url, options);
      var target = new URL(String(url), location.href);
      if (options && options.replace) location.replace(target.href);
      else location.assign(target.href);
      return Promise.resolve(false);
    },
    beginPage: function (pageName) {
      if (boot.page) boot.page.destroy();
      boot.page = createPageScope(pageName);
      waiting = [];
      boot.active = true;
      return boot.page;
    }
  };

  function createPageScope(pageName) {
    var controller = window.AbortController ? new AbortController() : null;
    var listeners = [];
    var disposers = [];
    var active = true;
    return {
      name: pageName,
      active: true,
      on: function (target, type, handler, options) {
        var opts = options;
        if (controller) {
          if (typeof options === "boolean") {
            opts = { capture: options, signal: controller.signal };
          } else {
            opts = {};
            if (options) {
              for (var key in options) {
                if (Object.prototype.hasOwnProperty.call(options, key)) opts[key] = options[key];
              }
            }
            opts.signal = controller.signal;
          }
        }
        target.addEventListener(type, handler, opts);
        listeners.push([target, type, handler, options]);
        return handler;
      },
      observe: function (observer, target, options) {
        observer.observe(target, options);
        disposers.push(function () { observer.disconnect(); });
        return observer;
      },
      interval: function (handler, ms) {
        var timer = window.setInterval(handler, ms);
        disposers.push(function () { window.clearInterval(timer); });
        return timer;
      },
      add: function (fn) {
        if (typeof fn === "function") disposers.push(fn);
      },
      destroy: function () {
        if (!active) return;
        active = false;
        this.active = false;
        if (controller) controller.abort();
        while (listeners.length) {
          var item = listeners.pop();
          try {
            item[0].removeEventListener(item[1], item[2], item[3]);
          } catch (error) {
            /* 节点已随页面移除 */
          }
        }
        while (disposers.length) {
          try {
            disposers.pop()();
          } catch (error) {
            /* 单条清理失败不阻断切页 */
          }
        }
      }
    };
  }

  function limit(work, ms) {
    return new Promise(function (resolve, reject) {
      var timeout = window.setTimeout(function () { reject(new Error("Startup timed out")); }, ms);
      Promise.resolve(work).then(function (value) {
        window.clearTimeout(timeout);
        resolve(value);
      }, function (error) {
        window.clearTimeout(timeout);
        reject(error);
      });
    });
  }

  function afterPaint() {
    return new Promise(function (resolve) {
      var timer = window.setTimeout(resolve, 120);
      if (window.requestAnimationFrame) requestAnimationFrame(function () {
        requestAnimationFrame(function () { window.clearTimeout(timer); resolve(); });
      });
    });
  }

  function resource(file, kind, ms, temporary) {
    var node = document.createElement(kind === "style" ? "link" : "script");
    var url = base + file + version;
    if (kind === "style") {
      node.rel = "stylesheet";
      node.href = url;
    } else {
      node.async = kind === "async-script"; // Only standalone scripts may bypass dependency order.
      node.src = url;
    }
    return limit(new Promise(function (resolve, reject) {
      node.onload = function () {
        if (temporary && kind !== "style" && node.parentNode) node.parentNode.removeChild(node);
        resolve();
      };
      node.onerror = function () { reject(new Error("Cannot load " + file)); };
      document.head.appendChild(node);
    }), ms || 30000).catch(function (error) {
      if (node.parentNode) node.parentNode.removeChild(node);
      throw error;
    });
  }

  function scripts(files) {
    return Promise.all(files.map(function (file) { return resource(file, "script"); }));
  }

  function staticCacheSw() {
    var sw = navigator.serviceWorker;
    var host = location.hostname;
    var dev = /^(127\.0\.0\.1|localhost|\[::1\])$/.test(host);
    if (!sw || !window.isSecureContext || host === "appassets.androidplatform.net" ||
        (dev && !/[?&]cache=1(?:&|$)/.test(location.search))) return null;
    return sw;
  }

  // 静态缓存是否已经完整落地。null = 当前环境不走静态缓存（App 本地资源 / 本地开发）。
  function checkStaticCache() {
    if (!staticCacheSw() || !window.caches) return Promise.resolve(null);
    try {
      var scope = new URL(base);
      var cacheName = "hs-static-v1:" + scope.pathname;
      var catalogUrl = new URL("__hs_release__", scope).href;
      return caches.has(cacheName).then(function (exists) {
        if (!exists) return false;
        return caches.open(cacheName).then(function (cache) {
          return Promise.all([
            cache.match(catalogUrl, { ignoreVary: true }),
            cache.keys()
          ]);
        });
      }).then(function (results) {
        if (!results) return false;
        var saved = results[0];
        var keys = results[1] || [];
        if (!saved) return false;
        return saved.json().then(function (releases) {
          var release = releases && releases[0];
          var files = release && release.files;
          if (!files || !files.length) return false;
          var cached = {};
          for (var i = 0; i < keys.length; i++) cached[keys[i].url] = true;
          var counted = 0;
          for (var j = 0; j < files.length; j++) {
            var file = files[j];
            if (!file || !file.path || !file.hash) continue;
            // 与 sw.js 的 excluded 保持一致：这些文件永远不会进入静态缓存。
            if (/^(?:\.nojekyll|CNAME|manifest\.json|version\.json|sw\.js)$/.test(file.path)) continue;
            counted += 1;
            var url = new URL(file.path, scope);
            url.searchParams.set("hs-sha256", file.hash);
            if (!cached[url.href]) return false;
          }
          return counted > 0;
        });
      }).catch(function () { return false; });
    } catch (error) {
      return Promise.resolve(false);
    }
  }

  function setupCache() {
    var sw = staticCacheSw();
    if (!sw) return Promise.resolve();

    function send(type) {
      if (!sw.controller) return;
      var message = { type: type };
      if (type === "hs-warm") {
        message.tag = version.slice(1);
        message.paths = [location.pathname];
        // These can finish before the worker controls the page, including the browser's favicon request.
        ["assets/splash.css", "assets/bootstrap.js", "assets/icon.svg"].forEach(function (file) {
          message.paths.push(new URL(file, base).pathname);
        });
        if (window.performance && performance.getEntriesByType) {
          var paths = performance.getEntriesByType("resource");
          for (var i = 0; i < paths.length; i++) {
            if (paths[i].name.indexOf(base) === 0) {
              message.paths.push(new URL(paths[i].name).pathname);
            }
          }
        }
      }
      sw.controller.postMessage(message);
    }
    boot.warm = function () { send("hs-warm"); };
    function check() { send("hs-check"); }
    window.addEventListener("online", check);
    document.addEventListener("visibilitychange", function () { if (!document.hidden) check(); });
    window.setInterval(function () { if (!document.hidden) check(); }, 180000);

    var registration = sw.register(base + "sw.js", { scope: base, updateViaCache: "none" });
    return limit(registration.then(function () {
      if (sw.controller) { check(); return; }
      return new Promise(function (resolve) {
        function controlled() {
          if (!sw.controller) return;
          sw.removeEventListener("controllerchange", controlled);
          check();
          if (!boot.active) boot.warm();
          resolve();
        }
        sw.addEventListener("controllerchange", controlled);
        controlled();
      });
    }), 1200).catch(function () {});
  }

  function loadTheme() {
    var styles = [resource("assets/holiday-skins.css", "style")];
    if (page === "index" || page === "timemachine" || page === "holidays") {
      styles.push(resource("assets/holidays.css", "style"));
    }
    return Promise.all(styles.concat(scripts(["assets/config.js", "assets/holiday-dates.js", "assets/holidays.js"])))
      .then(function () { return limit(window.hsHolidays.mount(), 20000); });
  }

  function showMaterialLoader(splash, indicator) {
    if (edition !== "full") return;
    return resource("vendor/m3e-loader.js", "async-script", 8000).then(function () {
      if (!customElements.get("m3e-loading-indicator")) return;
      var material = document.createElement("m3e-loading-indicator");
      indicator.appendChild(material);
      return Promise.resolve(material.updateComplete).then(function () {
        if (splash.classList.contains("is-error")) return;
        indicator.hidden = false;
        splash.hidden = false;
        return afterPaint();
      });
    }).catch(function () { /* An optional indicator must not block the page. */ });
  }

  function settleSplash(splash) {
    if (!splash.getAnimations) return;
    var pending = splash.getAnimations().filter(function (animation) {
      return animation.transitionProperty === "color";
    }).map(function (animation) { return animation.finished.catch(function () {}); });
    if (pending.length) return limit(Promise.all(pending), 400).catch(function () {});
  }

  function loadPage() {
    var icons = document.querySelectorAll("img[data-hs-src]");
    for (var i = 0; i < icons.length; i++) icons[i].src = base + icons[i].getAttribute("data-hs-src");
    var styles = [];
    var files = ["assets/content-scrollbar.js"];
    var badge = page === "index" || (edition === "simple" && /^(auth|login|publish)$/.test(page));
    if (edition === "full") {
      styles.push(resource("assets/app.css", "style"));
      styles.push(resource("assets/cursor.css", "style"));
      files.push("vendor/m3e.js", "vendor/supabase.js", "assets/client.js");
      files.push("assets/" + (page === "index" || page === "timemachine" ? "board" :
        page === "holidays" ? "holiday-management" : page) + ".js");
      files.push("assets/cursor.js");
    } else if (edition === "simple") {
      if (/^(index|timemachine|publish)$/.test(page)) files.push("simple/content.js");
      if (page === "holidays") files.push("assets/holiday-management.js");
      files.push("simple/core.js");
    }
    if (badge) styles.push(resource("assets/status-widget.css", "style"));
    // Page initialization can measure layout, so complete the CSS before running those scripts.
    return Promise.all(styles).then(function () {
      if (badge) files.push("assets/status-widget.js");
      return scripts(files);
    }).then(function () {
      if (edition === "full" && !customElements.get("m3e-theme")) throw new Error("M3E did not initialize");
      if (edition === "simple") boot.waitFor(window.hsSimple.render(page));
      var inline = document.querySelectorAll('script[type="application/x-hs-startup"]');
      for (var i = 0; i < inline.length; i++) {
        var deferred = document.createElement("script");
        deferred.textContent = inline[i].textContent;
        document.body.appendChild(deferred);
      }
      return limit(Promise.all(waiting), 50000);
    });
  }

  function imagesAndFonts() {
    var parts = [];
    for (var i = 0; i < document.images.length; i++) {
      var image = document.images[i];
      if (image.loading === "lazy" || (!image.src && !image.srcset)) continue;
      parts.push(waitForImage(image));
    }
    if (document.fonts) parts.push(document.fonts.ready);
    return limit(Promise.all(parts), 25000);
  }

  function waitForImage(image) {
    if (image.decode) return image.decode().catch(function () {});
    if (image.complete) return Promise.resolve();
    return new Promise(function (resolve) {
      function done() {
        image.removeEventListener("load", done);
        image.removeEventListener("error", done);
        resolve();
      }
      image.addEventListener("load", done);
      image.addEventListener("error", done);
    });
  }

  var SPA_PAGES = {
    index: true,
    timemachine: true,
    login: true,
    auth: true,
    publish: true,
    security: true,
    holidays: true
  };
  var ROUTE_SCRIPTS = {
    index: ["assets/board.js", "assets/status-widget.js"],
    timemachine: ["assets/board.js"],
    login: ["assets/login.js"],
    auth: ["assets/auth.js"],
    publish: ["assets/publish.js"],
    security: ["assets/security.js"],
    holidays: ["assets/holiday-management.js"]
  };
  var routeStyleLoads = {};
  var transitionEl = null;
  var activeNavigation = null;
  var queuedNavigation = null;
  var currentRoutePage = page;
  var TRANSITION_MS = 520;
  var TRANSITION_ENTER_EASE = "cubic-bezier(0.16, 1, 0.3, 1)";
  var TRANSITION_LEAVE_EASE = "cubic-bezier(0.7, 0, 0.84, 0)";

  function routePageForUrl(input) {
    if (edition !== "full") return null;
    var url = input instanceof URL ? input : new URL(String(input), location.href);
    var baseUrl = new URL(base);
    if (url.origin !== baseUrl.origin) return null;
    var basePath = baseUrl.pathname;
    if (url.pathname.indexOf(basePath) !== 0) return null;
    var relative = url.pathname.slice(basePath.length).replace(/^\/+|\/+$/g, "");
    if (relative.indexOf("simple/") === 0) return null;
    if (!relative || relative === "index" || relative === "index.html") return "index";
    relative = relative.replace(/\.html$/, "");
    return SPA_PAGES[relative] ? relative : null;
  }

  function fetchRouteDocument(routePage) {
    var fileUrl = new URL(routePage + ".html", base).href;
    return fetch(fileUrl, {
      credentials: "same-origin",
      cache: "no-cache",
      headers: { Accept: "text/html" }
    }).then(function (response) {
      if (!response.ok) throw new Error("Page " + routePage + " returned " + response.status);
      return response.text();
    }).then(function (source) {
      var parsed = new DOMParser().parseFromString(source, "text/html");
      if (!parsed.querySelector("body > m3e-theme")) throw new Error("Page " + routePage + " has no theme");
      return parsed;
    });
  }

  function ensureRouteStyle(file) {
    if (!routeStyleLoads[file]) {
      routeStyleLoads[file] = resource(file, "style").catch(function (error) {
        delete routeStyleLoads[file];
        throw error;
      });
    }
    return routeStyleLoads[file];
  }

  function ensureRouteStyles(routePage) {
    var loads = [];
    if (routePage === "index" || routePage === "timemachine" || routePage === "holidays") {
      loads.push(ensureRouteStyle("assets/holidays.css"));
    }
    if (routePage === "index") loads.push(ensureRouteStyle("assets/status-widget.css"));
    return Promise.all(loads);
  }

  function createTransitionLayer() {
    if (transitionEl) return transitionEl;
    var layer = document.createElement("div");
    layer.id = "hs-page-transition";
    layer.hidden = true;
    layer.setAttribute("popover", "manual");
    layer.setAttribute("aria-hidden", "true");
    layer.innerHTML =
      '<div class="hs-splash__center">' +
        '<strong class="hs-splash__title">\u4f5c\u4e1a</strong>' +
        '<div class="hs-splash__indicator" aria-hidden="true">' +
          '<m3e-loading-indicator></m3e-loading-indicator>' +
          '<svg class="hs-splash__check" viewBox="0 0 32 32" focusable="false">' +
            '<path d="M8.5 16.5 14 22 24 10.5"></path>' +
          '</svg>' +
        '</div>' +
        '<span role="status">\u6b63\u5728\u8f7d\u5165\u9875\u9762\u2026</span>' +
      '</div>';
    document.body.appendChild(layer);
    transitionEl = layer;
    return layer;
  }

  function prefersReducedMotion() {
    return window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  function setLoadingSuccess(scope, text) {
    var indicator = scope.querySelector(".hs-splash__indicator");
    var status = scope.querySelector('[role="status"]');
    var hint = scope.querySelector(".hs-splash__hint");
    if (indicator) {
      indicator.hidden = false;
      indicator.classList.add("is-success");
    }
    if (hint) hint.hidden = true;
    if (status) status.textContent = text || "\u52a0\u8f7d\u5b8c\u6210";
    var hold = prefersReducedMotion() ? 0 : 480;
    if (!hold) return Promise.resolve();
    return new Promise(function (resolve) {
      window.setTimeout(resolve, hold);
    });
  }

  function resetTransitionLoading(layer) {
    var ink = root.style.getPropertyValue("--holiday-ink");
    layer.style.setProperty("--hs-splash-accent", ink || "#006877");
    var indicator = layer.querySelector(".hs-splash__indicator");
    if (indicator) {
      indicator.hidden = false;
      indicator.classList.remove("is-success");
    }
    var status = layer.querySelector('[role="status"]');
    if (status) status.textContent = "\u6b63\u5728\u8f7d\u5165\u9875\u9762\u2026";
  }

  function waitForTransition(element, duration) {
    if (!duration) return Promise.resolve();
    return new Promise(function (resolve) {
      var settled = false;
      var timer = window.setTimeout(finish, duration + 140);
      function finish() {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        element.removeEventListener("transitionend", onEnd);
        resolve();
      }
      function onEnd(event) {
        if (event.target === element && event.propertyName === "transform") finish();
      }
      element.addEventListener("transitionend", onEnd);
    });
  }

  function transitionIn() {
    var layer = createTransitionLayer();
    var duration = prefersReducedMotion() ? 0 : TRANSITION_MS;
    layer.hidden = false;
    resetTransitionLoading(layer);
    layer.classList.add("is-active");
    layer.style.transition = "none";
    layer.style.transform = "translateX(-100%)";
    if (layer.showPopover && !layer.matches(":popover-open")) {
      try { layer.showPopover(); } catch (error) { /* fixed z-index fallback */ }
    }
    if (window.hsCustomCursor && window.hsCustomCursor.bringToFront) {
      try { window.hsCustomCursor.bringToFront(); } catch (error) {}
    }
    if (!duration) {
      layer.style.transform = "translateX(0)";
      return Promise.resolve();
    }
    void layer.offsetWidth;
    layer.style.transition =
      "transform " + duration + "ms " + TRANSITION_ENTER_EASE;
    layer.style.transform = "translateX(0)";
    return waitForTransition(layer, duration);
  }

  function transitionOut() {
    var layer = transitionEl;
    if (!layer) return Promise.resolve();
    var duration = prefersReducedMotion() ? 0 : TRANSITION_MS;
    if (!duration) {
      if (layer.hidePopover && layer.matches(":popover-open")) {
        try { layer.hidePopover(); } catch (error) {}
      }
      layer.classList.remove("is-active");
      layer.hidden = true;
      return Promise.resolve();
    }
    layer.style.transition =
      "transform " + duration + "ms " + TRANSITION_LEAVE_EASE;
    layer.style.transform = "translateX(100%)";
    return waitForTransition(layer, duration).then(function () {
      if (layer.hidePopover && layer.matches(":popover-open")) {
        try { layer.hidePopover(); } catch (error) {}
      }
      layer.classList.remove("is-active");
      layer.hidden = true;
      layer.style.transition = "none";
      layer.style.transform = "translateX(-100%)";
    });
  }

  function closeTopLayers() {
    var pending = [];
    var dialogs = document.querySelectorAll("m3e-dialog[open]");
    for (var index = 0; index < dialogs.length; index++) {
      var dialog = dialogs[index];
      if (typeof dialog.hide === "function") {
        try {
          pending.push(Promise.resolve(dialog.hide()).catch(function () {}));
        } catch (error) {
          dialog.removeAttribute("open");
        }
      } else {
        dialog.removeAttribute("open");
      }
    }
    var popovers = document.querySelectorAll(
      "m3e-datepicker:popover-open, m3e-timepicker:popover-open, m3e-menu:popover-open, " +
      "m3e-bottom-sheet:popover-open, m3e-fab-menu:popover-open, m3e-option-panel:popover-open"
    );
    for (var popIndex = 0; popIndex < popovers.length; popIndex++) {
      try { popovers[popIndex].hidePopover(); } catch (error) {}
    }
    return limit(Promise.all(pending), 400).catch(function () {});
  }

  function collectInlineScripts(doc) {
    var result = [];
    var scripts = doc.body ? doc.body.querySelectorAll("script:not([src])") : [];
    for (var index = 0; index < scripts.length; index++) {
      var type = scripts[index].getAttribute("type");
      if (type && type !== "text/javascript" && type !== "application/javascript") continue;
      if (scripts[index].textContent.trim()) result.push(scripts[index].textContent);
    }
    return result;
  }

  function executeInlineScripts(codes) {
    for (var index = 0; index < codes.length; index++) {
      var node = document.createElement("script");
      node.textContent = codes[index];
      document.body.appendChild(node);
      node.remove();
    }
  }

  function applyRouteInlineStyles(doc) {
    var initial = document.head.querySelectorAll("style[data-hs-initial-style]");
    for (var initialIndex = 0; initialIndex < initial.length; initialIndex++) {
      initial[initialIndex].remove();
    }
    var previous = document.head.querySelector('style[data-hs-route-style="1"]');
    if (previous) previous.remove();
    var css = [];
    var styles = doc.head ? doc.head.querySelectorAll("style") : [];
    for (var index = 0; index < styles.length; index++) {
      var text = styles[index].textContent || "";
      if (text.indexOf("html.hs-booting") >= 0 || !text.trim()) continue;
      css.push(text);
    }
    if (!css.length) return;
    var style = document.createElement("style");
    style.setAttribute("data-hs-route-style", "1");
    style.textContent = css.join("\n");
    document.head.appendChild(style);
  }

  function replaceRouteDom(doc) {
    var liveTheme = document.querySelector("body > m3e-theme");
    var nextTheme = doc.querySelector("body > m3e-theme");
    if (!nextTheme) throw new Error("Target page has no m3e-theme");
    if (!liveTheme) {
      liveTheme = document.importNode(nextTheme, true);
      document.body.appendChild(liveTheme);
    } else {
      var savedBaseColor = liveTheme.getAttribute("data-base-color");
      for (var attrIndex = 0; attrIndex < nextTheme.attributes.length; attrIndex++) {
        var themeAttr = nextTheme.attributes[attrIndex];
        if (themeAttr.name !== "data-base-color") liveTheme.setAttribute(themeAttr.name, themeAttr.value);
      }
      if (savedBaseColor) liveTheme.setAttribute("data-base-color", savedBaseColor);
      liveTheme.innerHTML = nextTheme.innerHTML;
    }

    var liveFooter = document.querySelector("body > .license-footer");
    var nextFooter = doc.querySelector("body > .license-footer");
    if (nextFooter) {
      if (liveFooter) {
        liveFooter.className = nextFooter.className;
        liveFooter.innerHTML = nextFooter.innerHTML;
      } else {
        document.body.insertBefore(
          document.importNode(nextFooter, true),
          liveTheme.nextSibling
        );
      }
    } else if (liveFooter) {
      liveFooter.remove();
    }

    var nextBody = doc.body;
    var wantedAttributes = {};
    for (var nextIndex = 0; nextIndex < nextBody.attributes.length; nextIndex++) {
      wantedAttributes[nextBody.attributes[nextIndex].name] = true;
    }
    for (var liveIndex = document.body.attributes.length - 1; liveIndex >= 0; liveIndex--) {
      var liveAttr = document.body.attributes[liveIndex];
      if (liveAttr.name !== "class" && !wantedAttributes[liveAttr.name]) {
        document.body.removeAttribute(liveAttr.name);
      }
    }
    document.body.className = nextBody.className;
    for (var copyIndex = 0; copyIndex < nextBody.attributes.length; copyIndex++) {
      var bodyAttr = nextBody.attributes[copyIndex];
      if (bodyAttr.name !== "class") document.body.setAttribute(bodyAttr.name, bodyAttr.value);
    }

    var bodyScripts = document.body.querySelectorAll(":scope > script");
    for (var scriptIndex = 0; scriptIndex < bodyScripts.length; scriptIndex++) {
      if (bodyScripts[scriptIndex].type !== "application/x-hs-startup") bodyScripts[scriptIndex].remove();
    }
    document.title = doc.title;
    applyRouteInlineStyles(doc);
  }

  function loadRouteScripts(routePage) {
    var files = ROUTE_SCRIPTS[routePage] || [];
    var chain = Promise.resolve();
    for (var index = 0; index < files.length; index++) {
      chain = chain.then(function (file) {
        return function () { return resource(file, "script", 30000, true); };
      }(files[index]));
    }
    return chain;
  }

  function mountRoute(routePage, url, historyMode, doc) {
    if (!SPA_PAGES[routePage]) return Promise.reject(new Error("Unknown page " + routePage));
    if (boot.page) boot.page.destroy();
    boot.beginPage(routePage);
    var inlineScripts = collectInlineScripts(doc);
    replaceRouteDom(doc);
    currentRoutePage = routePage;
    if (historyMode === "push") {
      history.pushState({ hsRoute: routePage }, "", url.pathname + url.search + url.hash);
    } else if (historyMode === "replace") {
      history.replaceState({ hsRoute: routePage }, "", url.pathname + url.search + url.hash);
    }
    return ensureRouteStyles(routePage).then(function () {
      if (window.hs && window.hs.mountPageChrome) window.hs.mountPageChrome();
      if (window.hsHolidays && window.hsHolidays.syncPage) {
        waiting.push(Promise.resolve(window.hsHolidays.syncPage()));
      }
      return loadRouteScripts(routePage);
    }).then(function () {
      executeInlineScripts(inlineScripts);
      var pending = waiting.slice();
      var settled = pending.map(function (promise) {
        return promise.catch(function (error) {
          if (window.console) console.error("[HomeworkShower]", error);
          return null;
        });
      });
      return limit(Promise.all(settled), 12000).catch(function () {});
    }).then(function () {
      return imagesAndFonts().catch(function () {});
    }).then(function () {
      return afterPaint();
    }).then(function () {
      boot.active = false;
      if (boot.warm) boot.warm();
    });
  }

  function drainQueuedNavigation() {
    if (!queuedNavigation) return Promise.resolve();
    var next = queuedNavigation;
    queuedNavigation = null;
    var routePage = routePageForUrl(next.url);
    if (!routePage) return Promise.reject(new Error("Queued target is not an SPA page"));
    var mode = next.options.historyMode || (next.options.replace ? "replace" : "push");
    return fetchRouteDocument(routePage).then(function (doc) {
      return mountRoute(routePage, next.url, mode, doc);
    }).then(drainQueuedNavigation);
  }

  function runNavigation(url, routePage, options) {
    var historyMode = options.historyMode || (options.replace ? "replace" : "push");
    var fetchPromise = fetchRouteDocument(routePage).then(
      function (doc) { return { doc: doc }; },
      function (error) { return { error: error }; }
    );
    if (window.hsCustomCursor && window.hsCustomCursor.prepareNavigation) {
      try { window.hsCustomCursor.prepareNavigation(); } catch (error) {}
    }
    var enterPromise = closeTopLayers().then(transitionIn, transitionIn);
    return Promise.all([fetchPromise, enterPromise]).then(function (results) {
      if (results[0].error) throw results[0].error;
      return mountRoute(routePage, url, historyMode, results[0].doc);
    }).then(function () {
      return drainQueuedNavigation();
    }).then(function () {
      boot.active = false;
      return setLoadingSuccess(transitionEl, "\u52a0\u8f7d\u5b8c\u6210");
    }).then(function () {
      return transitionOut();
    }).catch(function (error) {
      if (window.console) console.error("[HomeworkShower] navigation failed", error);
      boot.active = false;
      return transitionOut().then(function () {
        if (window.hs && window.hs.toast) window.hs.toast("\u9875\u9762\u52a0\u8f7d\u5931\u8d25\uff0c\u8bf7\u91cd\u8bd5");
      }, function () {});
    });
  }

  function navigateRoute(target, options) {
    options = options || {};
    var url;
    try {
      url = target instanceof URL ? target : new URL(String(target), location.href);
    } catch (error) {
      return Promise.resolve(false);
    }
    if (url.origin !== location.origin) {
      if (options.replace) location.replace(url.href);
      else location.assign(url.href);
      return Promise.resolve(false);
    }
    var routePage = routePageForUrl(url);
    if (!routePage) {
      if (options.replace) location.replace(url.href);
      else location.assign(url.href);
      return Promise.resolve(false);
    }
    if (activeNavigation) {
      queuedNavigation = { url: url, options: options };
      return Promise.resolve(false);
    }
    if (
      url.pathname === location.pathname &&
      url.search === location.search &&
      currentRoutePage === routePage
    ) {
      if (url.hash && url.hash !== location.hash) {
        history.pushState({ hsRoute: routePage }, "", url.pathname + url.search + url.hash);
        var anchor = document.getElementById(url.hash.slice(1));
        if (anchor) anchor.scrollIntoView();
      }
      return Promise.resolve(true);
    }
    activeNavigation = runNavigation(url, routePage, options);
    var clear = function () { activeNavigation = null; };
    activeNavigation.then(clear, clear);
    return activeNavigation;
  }

  function handleInternalClick(event) {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) return;
    var path = event.composedPath ? event.composedPath() : [event.target];
    var link = null;
    for (var index = 0; index < path.length; index++) {
      var node = path[index];
      if (!node || node.nodeType !== 1) continue;
      if (node.tagName === "A" && node.href) {
        link = node;
        break;
      }
      if (
        node.hasAttribute &&
        node.hasAttribute("href") &&
        /^(M3E-BUTTON|M3E-FAB|M3E-LIST-ACTION)$/.test(node.tagName)
      ) {
        link = node;
        break;
      }
    }
    if (!link) return;
    if (link.getAttribute("target") && link.getAttribute("target") !== "_self") return;
    if (link.hasAttribute("download")) return;
    var href = link.href || link.getAttribute("href");
    if (!href) return;
    var url;
    try { url = new URL(href, location.href); } catch (error) { return; }
    if (url.origin !== location.origin || !routePageForUrl(url)) return;
    if (url.pathname === location.pathname && url.search === location.search) return;
    event.preventDefault();
    event.stopPropagation();
    navigateRoute(url, { historyMode: "push" });
  }

  function setupRouter() {
    if (edition !== "full" || !SPA_PAGES[page]) return;
    if (page === "index" || page === "timemachine" || page === "holidays") {
      routeStyleLoads["assets/holidays.css"] = Promise.resolve();
    }
    if (page === "index") routeStyleLoads["assets/status-widget.css"] = Promise.resolve();

    var initialStyles = document.head.querySelectorAll("style");
    for (var styleIndex = 0; styleIndex < initialStyles.length; styleIndex++) {
      var styleNode = initialStyles[styleIndex];
      var styleText = styleNode.textContent || "";
      if (styleText.indexOf("html.hs-booting") >= 0) continue;
      if (styleNode.hasAttribute("data-holiday-style")) continue;
      if (styleNode.hasAttribute("data-hs-route-style")) continue;
      styleNode.setAttribute("data-hs-initial-style", "1");
    }
    var initialScripts = document.body.querySelectorAll(":scope > script");
    for (var index = 0; index < initialScripts.length; index++) {
      if (initialScripts[index].type !== "application/x-hs-startup") initialScripts[index].remove();
    }
    createTransitionLayer();
    document.addEventListener("click", handleInternalClick, true);
    window.addEventListener("popstate", function () {
      if (activeNavigation) return;
      var url = new URL(location.href);
      var routePage = routePageForUrl(url);
      if (!routePage) {
        location.reload();
        return;
      }
      navigateRoute(url, { historyMode: "none" });
    });
    try {
      if (!history.state) history.replaceState({ hsRoute: page }, "", location.href);
    } catch (error) {
      /* 某些内嵌 WebView 禁止改 history.state，不影响站内导航 */
    }
    router = { navigate: navigateRoute, page: page };
  }

  function start() {
    if (!boot.page) boot.page = createPageScope(page);
    var splash = document.createElement("div");
    splash.id = "hs-splash";
    splash.hidden = edition === "full";
    splash.innerHTML = '<strong class="hs-splash__title">\u4f5c\u4e1a</strong>' +
      '<div class="hs-splash__center"><div class="hs-splash__indicator" aria-hidden="true" hidden>' +
      '<svg class="hs-splash__check" viewBox="0 0 32 32" focusable="false">' +
      '<path d="M8.5 16.5 14 22 24 10.5"></path></svg></div>' +
      '<span role="status">\u6b63\u5728\u8f7d\u5165\u9875\u9762\u2026</span>' +
      '<span class="hs-splash__hint" hidden>\u9996\u6b21\u52a0\u8f7d\u53ef\u80fd\u9700\u8981\u4e00\u70b9\u65f6\u95f4</span>' +
      '<button type="button" class="hs-splash__retry" hidden>\u91cd\u8bd5</button></div>';
    document.body.insertBefore(splash, document.body.firstChild);
    var indicator = splash.querySelector(".hs-splash__indicator");
    var hint = splash.querySelector(".hs-splash__hint");
    var retry = splash.querySelector(".hs-splash__retry");
    retry.onclick = function () { location.reload(); };

    checkStaticCache().then(function (cached) {
      if (cached !== false || !hint) return;
      if (splash.classList.contains("is-done") || splash.classList.contains("is-error")) return;
      hint.hidden = false;
    }).catch(function () {});

    Promise.resolve().then(setupCache).then(function () {
      var theme = loadTheme().then(function () {
        var ink = root.style.getPropertyValue("--holiday-ink");
        if (ink) splash.style.setProperty("--hs-splash-accent", ink);
      });
      return Promise.all([theme, showMaterialLoader(splash, indicator)]);
    }).then(loadPage).then(imagesAndFonts).then(afterPaint).then(function () {
      return settleSplash(splash);
    }).then(function () {
      return setLoadingSuccess(splash, "\u52a0\u8f7d\u5b8c\u6210");
    }).then(function () {
      boot.active = false;
      root.classList.add("hs-splash-exiting");
      root.classList.remove("hs-booting");
      splash.classList.add("is-done");
      splash.setAttribute("aria-hidden", "true");
      var exitDuration = prefersReducedMotion() ? 0 : TRANSITION_MS;
      window.setTimeout(function () {
        if (splash.parentNode) splash.parentNode.removeChild(splash);
        root.classList.remove("hs-splash-exiting");
      }, exitDuration + 80);
      setupRouter();
      if (boot.warm) boot.warm();
    }).catch(function (error) {
      if (window.console) console.error("[HomeworkShower]", error);
      splash.classList.add("is-error");
      indicator.hidden = true;
      if (hint) hint.hidden = true;
      splash.querySelector('[role="status"]').textContent = "\u52a0\u8f7d\u5931\u8d25\uff0c\u8bf7\u91cd\u8bd5\u3002";
      retry.hidden = false;
      splash.hidden = false;
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
