/* Shared startup. Keep this ES5 so Lite does not depend on M3E. */
(function () {
  var script = document.currentScript;
  var root = document.documentElement;
  var page = script.getAttribute("data-page");
  var edition = script.getAttribute("data-edition") || "full";
  var inApp = location.hostname === "appassets.androidplatform.net";
  var base = script.src.split("assets/bootstrap.js")[0];
  var version = script.src.split("assets/bootstrap.js")[1];
  if (!window.Promise) {
    if (edition === "static") root.classList.remove("hs-booting");
    return;
  }

  var waiting = [];
  var CONTINUE_LOAD_KEY = "hs-continue-load";
  var FIRST_LOAD_KEY = "hs-first-load-state";
  var boot = window.hsBoot = {
    active: true,
    internalNavigation: edition === "simple" && isInternalNavigation(),
    limit: limit,
    page: null,
    waitFor: function (work) {
      if (!boot.active) return;
      var pending = Promise.resolve(work);
      pending.catch(function () {}); // The pipeline joins these after script evaluation.
      waiting.push(pending);
    },
    navigate: navigateRoute,
    beginPage: function (pageName) {
      if (boot.page) boot.page.destroy();
      boot.page = createPageScope(pageName, false);
      waiting = [];
      boot.active = true;
      return boot.page;
    }
  };

  function createPageScope(pageName, initial) {
    var controller = window.AbortController ? new AbortController() : null;
    var listeners = [];
    var disposers = [];
    var active = true;
    return {
      name: pageName,
      initial: initial,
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

  var RESOURCE_MAX_ATTEMPTS = 4;
  var RESOURCE_RETRY_DELAYS = [500, 1200, 2500];
  var RESOURCE_TIMEOUT = 90000;
  var IMAGE_RETRY_DELAYS = [500, 1000, 2000, 4000, 8000];

  function withRetryParam(url, attempt) {
    if (attempt <= 1) return url;
    var hashIndex = url.indexOf("#");
    var hash = hashIndex >= 0 ? url.slice(hashIndex) : "";
    var clean = hashIndex >= 0 ? url.slice(0, hashIndex) : url;
    clean = clean.replace(/([?&])hs-retry=\d+/g, "$1").replace(/[?&]$/, "");
    return clean + (clean.indexOf("?") >= 0 ? "&" : "?") + "hs-retry=" + attempt + hash;
  }

  function resource(file, kind, ms, temporary, attempts) {
    var url = base + file + version;
    var timeoutMs = ms || RESOURCE_TIMEOUT;
    var maxAttempts = attempts || RESOURCE_MAX_ATTEMPTS;
    return new Promise(function (resolve, reject) {
      var attempt = 0;
      var settled = false;

      function load() {
        if (settled) return;
        attempt += 1;
        var active = true;
        var node = document.createElement(kind === "style" ? "link" : "script");
        var nodeUrl = withRetryParam(url, attempt);
        if (kind === "style") {
          node.rel = "stylesheet";
          node.href = nodeUrl;
        } else {
          node.async = kind === "async-script"; // Only standalone scripts may bypass dependency order.
          node.src = nodeUrl;
        }

        function detach() {
          window.clearTimeout(timer);
          node.onload = null;
          node.onerror = null;
          if (node.parentNode) node.parentNode.removeChild(node);
        }

        function done() {
          if (!active || settled) return;
          active = false;
          window.clearTimeout(timer);
          node.onload = null;
          node.onerror = null;
          if (temporary && kind !== "style" && node.parentNode) node.parentNode.removeChild(node);
          settled = true;
          resolve();
        }

        function fail(error) {
          if (!active || settled) return;
          active = false;
          detach();
          if (attempt >= maxAttempts) {
            settled = true;
            reject(error);
            return;
          }
          var delay = RESOURCE_RETRY_DELAYS[Math.min(attempt - 1, RESOURCE_RETRY_DELAYS.length - 1)];
          window.setTimeout(load, delay);
        }

        var timer = window.setTimeout(function () {
          fail(new Error("Cannot load " + file));
        }, timeoutMs);
        node.onload = done;
        node.onerror = function () { fail(new Error("Cannot load " + file)); };
        document.head.appendChild(node);
      }

      load();
    });
  }

  function loadRetryingImage(image, url) {
    var attempt = 0;

    function start() {
      if (!document.documentElement.contains(image)) return;
      attempt += 1;
      image.src = withRetryParam(url, attempt);
    }

    image.addEventListener("load", function () {
      image.style.visibility = "";
      image.removeAttribute("data-hs-image-failed");
    });
    image.addEventListener("error", function () {
      if (!document.documentElement.contains(image)) return;
      if (attempt >= IMAGE_RETRY_DELAYS.length + 1) {
        image.style.visibility = "";
        image.setAttribute("data-hs-image-failed", "1");
        return;
      }
      image.style.visibility = "hidden";
      var delay = IMAGE_RETRY_DELAYS[Math.min(attempt - 1, IMAGE_RETRY_DELAYS.length - 1)];
      window.setTimeout(start, delay);
    });
    image.__hsRetryImage = function () {
      image.removeAttribute("data-hs-image-failed");
      image.style.visibility = "hidden";
      attempt = 0;
      start();
    };
    image.style.visibility = "hidden";
    start();
  }

  function hydrateLocalImages(root) {
    var images = (root || document).querySelectorAll("img[data-hs-src]");
    for (var i = 0; i < images.length; i++) {
      var image = images[i];
      if (image.getAttribute("data-hs-hydrated") === "1") continue;
      image.setAttribute("data-hs-hydrated", "1");
      loadRetryingImage(image, base + image.getAttribute("data-hs-src") + version);
    }
  }

  function retryFailedLocalImages() {
    var images = document.querySelectorAll("img[data-hs-image-failed]");
    for (var i = 0; i < images.length; i++) {
      if (typeof images[i].__hsRetryImage === "function") images[i].__hsRetryImage();
    }
  }

  function sequence(items, loader) {
    var chain = Promise.resolve();
    for (var i = 0; i < items.length; i++) {
      (function (item) {
        chain = chain.then(function () { return loader(item); });
      })(items[i]);
    }
    return chain;
  }

  // 必须按依赖顺序执行：前面的脚本失败重试时，后面的脚本不能抢先运行。
  function scripts(files) {
    return sequence(files, function (file) { return resource(file, "script"); });
  }

  function staticCacheSw() {
    var sw = navigator.serviceWorker;
    var host = location.hostname;
    var dev = /^(127\.0\.0\.1|localhost|\[::1\])$/.test(host);
    if (!sw || !window.isSecureContext || inApp ||
        (dev && !/[?&]cache=1(?:&|$)/.test(location.search))) return null;
    return sw;
  }

  function readFirstLoadState() {
    try {
      return window.localStorage.getItem(FIRST_LOAD_KEY) || "";
    } catch (error) {
      return "";
    }
  }

  function writeFirstLoadState(value) {
    try {
      window.localStorage.setItem(FIRST_LOAD_KEY, value);
    } catch (error) {
      /* 无痕模式或存储被禁用时退回缓存状态判断 */
    }
  }

  // 静态缓存是否已经完整落地。null = 当前环境不走静态缓存（App 本地资源 / 本地开发）。
  function checkStaticCache() {
    if (!staticCacheSw() || !window.caches) return Promise.resolve(null);
    try {
      var scope = new URL(base);
      var cacheName = "hs-static-v2:" + scope.pathname;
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
            if (edition === "simple" && file.path.indexOf("vendor/") === 0) continue;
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
        message.simple = edition === "simple";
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
    window.addEventListener("online", function () {
      check();
      if (!boot.active && boot.warm) boot.warm();
    });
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
    var styles = ["assets/holiday-skins.css"];
    if (page === "index" || page === "timemachine" || page === "holidays") {
      styles.push("assets/holidays.css");
    }
    return Promise.all([
      sequence(styles, function (file) { return resource(file, "style"); }),
      scripts(["assets/config.js", "assets/holiday-dates.js", "assets/holidays.js"])
    ]).then(function () { return limit(window.hsHolidays.mount(), 20000); });
  }

  function showMaterialLoader(splash, indicator) {
    if (edition !== "full") return;
    return resource("vendor/m3e-loader.js", "async-script", 8000, false, 2).then(function () {
      if (!customElements.get("m3e-loading-indicator")) return;
      var material = document.createElement("m3e-loading-indicator");
      indicator.appendChild(material);
      return Promise.resolve(material.updateComplete).then(function () {
        if (splash.classList.contains("is-error")) return;
        indicator.classList.add("has-material");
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

  // 简版通过新文档切页。与完整版一样，内部跳转及历史恢复不重新开场，也不增加访问量。
  function isInternalNavigation() {
    var perf = window.performance;
    var nav = perf && perf.getEntriesByType && perf.getEntriesByType("navigation")[0];
    var type = nav ? nav.type : perf && perf.navigation && perf.navigation.type;
    if (type === "back_forward" || type === 2) return true;
    if (type === "reload" || type === 1) return false;
    return document.referrer.indexOf(base) === 0;
  }

  // 简版和静态页需要跨文档跳转。只让同标签页的下一次目标导航跳过标题动画。
  function continueLoad() {
    try {
      var saved = sessionStorage.getItem(CONTINUE_LOAD_KEY);
      if (!saved) return false;
      sessionStorage.removeItem(CONTINUE_LOAD_KEY);
      var next = JSON.parse(saved);
      var navigation = window.performance && performance.getEntriesByType && performance.getEntriesByType("navigation")[0];
      return (!navigation || navigation.type === "navigate") && next.path === location.pathname && next.until > Date.now();
    } catch (error) { return false; }
  }

  /* 浏览器开场与资源加载并行。App 在原生检查更新前已经播过开场。 */
  function playSplashIntro(splash) {
    if (continueLoad() || boot.internalNavigation || inApp || prefersReducedMotion()) return Promise.resolve();
    splash.classList.add("is-intro");
    return new Promise(function (resolve) {
      window.setTimeout(resolve, 500);
    }).then(function () {
      if (splash.classList.contains("is-error")) return;
      splash.classList.remove("is-intro");
      return waitForTransition(splash.querySelector(".hs-splash__title"), 660);
    });
  }

  // 完整版、简版和站内切页共用同一份底栏，原有许可证和社交链接保持不变。
  function addFooterSupport() {
    var footer = document.getElementById("license-footer");
    if (!footer || footer.querySelector(".footer-layout")) return;
    var layout = document.createElement("div");
    layout.className = "footer-layout";
    var info = document.createElement("div");
    info.className = "footer-info";
    while (footer.firstChild) info.appendChild(footer.firstChild);
    layout.appendChild(info);

    var divider = document.createElement("div");
    divider.className = "footer-divider";
    divider.setAttribute("aria-hidden", "true");
    layout.appendChild(divider);

    var support = document.createElement("section");
    support.className = "footer-support";
    support.setAttribute("aria-labelledby", "footer-support-title");
    support.innerHTML = '<h2 id="footer-support-title">技术支持</h2>' +
      '<a class="footer-support__github" href="http://github.com/" target="_blank" rel="noopener noreferrer" aria-label="GitHub">' +
        '<img data-hs-src="assets/github.svg" width="38" height="38" alt="GitHub">' +
        '<img data-hs-src="assets/githubpages.svg" width="144" height="38" alt="GitHub Pages">' +
      '</a>' +
      '<a href="https://supabase.com/" target="_blank" rel="noopener noreferrer">' +
        '<picture><source media="(prefers-color-scheme: dark)" srcset="' + base + 'assets/supabase-dark.svg' + version + '">' +
          '<img data-hs-src="assets/supabase-light.svg" width="186" height="36" alt="Supabase"></picture>' +
      '</a>' +
      '<a href="https://www.cloudflare.com/" target="_blank" rel="noopener noreferrer">' +
        '<picture><source media="(prefers-color-scheme: dark)" srcset="' + base + 'assets/cloudflare-dark.svg' + version + '">' +
          '<img data-hs-src="assets/cloudflare-light.svg" width="190" height="28" alt="Cloudflare"></picture>' +
      '</a>';
    layout.appendChild(support);
    footer.appendChild(layout);
    hydrateLocalImages(support);
  }

  function loadPage() {
    hydrateLocalImages(document);
    var styles = [];
    if (edition === "full" || edition === "simple") styles.push("assets/footer.css");
    var files = ["assets/content-scrollbar.js"];
    if (edition === "simple") styles.push("assets/theme.css", "simple/style.css");
    if (needsCaptcha(page)) {
      styles.push("assets/turnstile.css");
      files.push("assets/turnstile.js");
    }
    if (page === "login") files.push("assets/auth-fields.js");
    var badge = page === "index";
    if (edition === "full") {
      styles.push("assets/app.css");
      styles.push("assets/cursor.css");
      files.push("vendor/m3e.js", "vendor/supabase.js", "assets/client.js");
      files.push("assets/" + (page === "index" || page === "timemachine" ? "board" :
        page === "holidays" ? "holiday-management" : page) + ".js");
      files.push("assets/cursor.js");
    } else if (edition === "simple") {
      if (/^(index|timemachine|publish)$/.test(page)) files.push("simple/content.js");
      if (page === "holidays") files.push("assets/holiday-management.js");
      files.push("simple/core.js");
      // 光标是站点自绘的原生脚本；纯触屏和减少动态效果的设备无需加载。
      if (window.MutationObserver && window.matchMedia &&
          window.matchMedia("(any-pointer: fine) and (prefers-reduced-motion: no-preference)").matches) {
        styles.push("assets/cursor.css");
        files.push("assets/cursor.js");
      }
    }
    if (badge) styles.push("assets/status-widget.css");
    // Page initialization can measure layout, so complete the CSS before running those scripts.
    return sequence(styles, function (file) { return resource(file, "style"); }).then(function () {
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
      return limit(Promise.all(waiting), 50000).then(addFooterSupport);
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
    var attempt = 0;

    function load() {
      attempt += 1;
      return fetch(withRetryParam(fileUrl, attempt), {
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
      }).catch(function (error) {
        if (attempt >= 3) throw error;
        return new Promise(function (resolve) {
          window.setTimeout(resolve, attempt === 1 ? 500 : 1200);
        }).then(load);
      });
    }

    return load();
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
    var files = [];
    if (needsCaptcha(routePage)) files.push("assets/turnstile.css");
    if (routePage === "index" || routePage === "timemachine" || routePage === "holidays") {
      files.push("assets/holidays.css");
    }
    if (routePage === "index") files.push("assets/status-widget.css");
    return sequence(files, function (file) { return ensureRouteStyle(file); });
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

  function needsCaptcha(routePage) {
    return /^(login|security|auth)$/.test(routePage) && !window.hsTurnstile;
  }

  function loadRouteScripts(routePage) {
    var files = ROUTE_SCRIPTS[routePage] || [];
    if (routePage === "login" && !window.hsAuthFields) files = ["assets/auth-fields.js"].concat(files);
    if (needsCaptcha(routePage)) files = ["assets/turnstile.js"].concat(files);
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
    addFooterSupport();
    hydrateLocalImages(document);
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
    }).then(function () {
      document.dispatchEvent(new Event("hs-page-shown"));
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
    var routePage = SPA_PAGES[page] && routePageForUrl(url);
    if (!routePage) {
      if (boot.active && url.origin === location.origin) {
        try {
          sessionStorage.setItem(CONTINUE_LOAD_KEY, JSON.stringify({ path: url.pathname, until: Date.now() + 30000 }));
        } catch (error) { /* 禁用存储时仍正常导航。 */ }
      }
      if (options.replace) location.replace(url.href);
      else location.assign(url.href);
      return Promise.resolve(false);
    }
    // 首屏鉴权和站内切页的重定向共用队列，在现有遮罩下挂载最终页面。
    if (activeNavigation || root.classList.contains("hs-booting")) {
      if (url.href === location.href && currentRoutePage === routePage) return Promise.resolve(true);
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
  }

  function start() {
    if (!boot.page) boot.page = createPageScope(page, true);
    var splash = document.createElement("div");
    splash.id = "hs-splash";
    splash.hidden = false;
    splash.innerHTML = '<strong class="hs-splash__title">\u4f5c\u4e1a</strong>' +
      '<div class="hs-splash__center"><div class="hs-splash__indicator" aria-hidden="true">' +
      '<svg class="hs-splash__check" viewBox="0 0 32 32" focusable="false">' +
      '<path d="M8.5 16.5 14 22 24 10.5"></path></svg></div>' +
      '<span role="status">\u6b63\u5728\u8f7d\u5165\u9875\u9762\u2026</span>' +
      '<span class="hs-splash__hint" hidden>\u9996\u6b21\u52a0\u8f7d\u53ef\u80fd\u9700\u8981\u4e00\u70b9\u65f6\u95f4</span>' +
      '<button type="button" class="hs-splash__retry" hidden>\u91cd\u8bd5</button></div>';
    var intro = playSplashIntro(splash);
    document.body.insertBefore(splash, document.body.firstChild);
    var indicator = splash.querySelector(".hs-splash__indicator");
    var hint = splash.querySelector(".hs-splash__hint");
    var retry = splash.querySelector(".hs-splash__retry");
    retry.onclick = function () { location.reload(); };

    if (readFirstLoadState() !== "ok") {
      checkStaticCache().then(function (cached) {
        if (cached === null) return;
        var state = readFirstLoadState();
        if (state === "ok") return;
        if (cached === false && state !== "pending") {
          state = "pending";
          writeFirstLoadState("pending");
        }
        if (state !== "pending" && cached !== false) return;
        if (indicator.classList.contains("is-success") || splash.classList.contains("is-error")) return;
        if (hint) hint.hidden = false;
      }).catch(function () {});
    }

    var ready = Promise.resolve().then(setupCache).then(function () {
      var theme = loadTheme().then(function () {
        var ink = root.style.getPropertyValue("--holiday-ink");
        if (ink) splash.style.setProperty("--hs-splash-accent", ink);
      });
      return Promise.all([theme, showMaterialLoader(splash, indicator)]);
    }).then(loadPage).then(setupRouter).then(drainQueuedNavigation).then(imagesAndFonts).then(afterPaint).then(function () {
      return settleSplash(splash);
    });

    Promise.all([intro, ready]).then(drainQueuedNavigation).then(function () {
      return setLoadingSuccess(splash);
    }).then(drainQueuedNavigation).then(function () {
      if (staticCacheSw()) writeFirstLoadState("ok");
      boot.active = false;
      root.classList.add("hs-splash-exiting");
      root.classList.remove("hs-booting");
      splash.classList.add("is-done");
      splash.setAttribute("aria-hidden", "true");
      waitForTransition(splash, prefersReducedMotion() ? 0 : TRANSITION_MS).then(function () {
        if (splash.parentNode) splash.parentNode.removeChild(splash);
        root.classList.remove("hs-splash-exiting");
        document.dispatchEvent(new Event("hs-page-shown"));
      });
      if (boot.warm) boot.warm();
    }).catch(function (error) {
      if (window.console) console.error("[HomeworkShower]", error);
      if (staticCacheSw() && readFirstLoadState() !== "ok") writeFirstLoadState("pending");
      splash.classList.remove("is-intro");
      splash.classList.add("is-error");
      indicator.hidden = true;
      if (hint) hint.hidden = true;
      splash.querySelector('[role="status"]').textContent = "\u52a0\u8f7d\u5931\u8d25\uff0c\u8bf7\u91cd\u8bd5\u3002";
      retry.hidden = false;
      splash.hidden = false;
    });
  }

  window.addEventListener("online", retryFailedLocalImages);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
