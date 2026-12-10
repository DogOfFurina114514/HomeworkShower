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
  var boot = window.hsBoot = {
    active: true,
    limit: limit,
    waitFor: function (work) {
      if (!boot.active) return;
      var pending = Promise.resolve(work);
      pending.catch(function () {}); // The pipeline joins these after script evaluation.
      waiting.push(pending);
    }
  };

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

  function resource(file, kind, ms) {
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
      node.onload = resolve;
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

  function setupCache() {
    var sw = navigator.serviceWorker;
    var host = location.hostname;
    var dev = /^(127\.0\.0\.1|localhost|\[::1\])$/.test(host);
    if (!sw || !window.isSecureContext || host === "appassets.androidplatform.net" ||
        (dev && !/[?&]cache=1(?:&|$)/.test(location.search))) return Promise.resolve();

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
      files.push("vendor/m3e.js", "vendor/supabase.js", "assets/client.js");
      files.push("assets/" + (page === "index" || page === "timemachine" ? "board" :
        page === "holidays" ? "holiday-management" : page) + ".js");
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

  function start() {
    var splash = document.createElement("div");
    splash.id = "hs-splash";
    splash.hidden = edition === "full";
    splash.innerHTML = '<strong class="hs-splash__title">\u4f5c\u4e1a</strong>' +
      '<div class="hs-splash__center"><div class="hs-splash__indicator" aria-hidden="true" hidden></div>' +
      '<span role="status">\u52a0\u8f7d\u4e2d\u2026</span>' +
      '<button type="button" class="hs-splash__retry" hidden>\u91cd\u8bd5</button></div>';
    document.body.insertBefore(splash, document.body.firstChild);
    var indicator = splash.querySelector(".hs-splash__indicator");
    var retry = splash.querySelector(".hs-splash__retry");
    retry.onclick = function () { location.reload(); };

    Promise.resolve().then(setupCache).then(function () {
      var theme = loadTheme().then(function () {
        var ink = root.style.getPropertyValue("--holiday-ink");
        if (ink) splash.style.setProperty("--hs-splash-accent", ink);
      });
      return Promise.all([theme, showMaterialLoader(splash, indicator)]);
    }).then(loadPage).then(imagesAndFonts).then(afterPaint).then(function () {
      return settleSplash(splash);
    }).then(function () {
      boot.active = false;
      root.classList.add("hs-splash-exiting");
      root.classList.remove("hs-booting");
      splash.classList.add("is-done");
      splash.setAttribute("aria-hidden", "true");
      window.setTimeout(function () {
        if (splash.parentNode) splash.parentNode.removeChild(splash);
        root.classList.remove("hs-splash-exiting");
      }, 180);
      if (boot.warm) boot.warm();
    }).catch(function (error) {
      if (window.console) console.error("[HomeworkShower]", error);
      splash.classList.add("is-error");
      indicator.hidden = true;
      splash.querySelector('[role="status"]').textContent = "\u52a0\u8f7d\u5931\u8d25\uff0c\u8bf7\u91cd\u8bd5\u3002";
      retry.hidden = false;
      splash.hidden = false;
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
