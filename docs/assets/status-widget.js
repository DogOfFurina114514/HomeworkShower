/* Shared by the full and simple toolbars. */
(function () {
  if (!window.MutationObserver) return;
  var tag = "flashduty-status-widget";
  var pageUrl = "https://statuspage.flashcat.cloud/homeworkshower";
  var pageScope = window.hsBoot && window.hsBoot.page;
  var initialDone = null;
  var initialTimeout = 0;
  var abandoned = false;
  var frame = 0;

  function listen(target, type, handler, options) {
    if (pageScope && pageScope.on) pageScope.on(target, type, handler, options);
    else target.addEventListener(type, handler, options);
  }

  function observe(observer, target, options) {
    if (pageScope && pageScope.observe) pageScope.observe(observer, target, options);
    else observer.observe(target, options);
    return observer;
  }

  function settle() {
    if (!initialDone) return;
    window.clearTimeout(initialTimeout);
    initialDone();
    initialDone = null;
  }

  function loadExternalWidget() {
    if (window.customElements && window.customElements.get(tag)) return Promise.resolve(true);
    if (window.__hsStatusWidgetLoaderPromise) return window.__hsStatusWidgetLoaderPromise;
    window.__hsStatusWidgetLoaderPromise = new Promise(function (resolve) {
      var loader = document.createElement("script");
      loader.async = true;
      loader.integrity = "sha384-UPNiiTsMdVbjrBGP/eTAW+OBpaWrL5bFa4L0IJkxrGelurQ+sELET6of/tdLcrOn";
      loader.crossOrigin = "anonymous";
      loader.src = "https://statuspage.flashcat.cloud/status-page-widget/1.0.1/widget.js";
      loader.onerror = function () {
        delete window.__hsStatusWidgetLoaderPromise;
        resolve(false);
      };
      loader.onload = function () {
        resolve(Boolean(window.customElements && window.customElements.get(tag)));
      };
      document.head.appendChild(loader);
    });
    return window.__hsStatusWidgetLoaderPromise;
  }

  if (document.getElementById("hs-splash") && window.hsBoot && window.hsBoot.active &&
      (document.querySelector(".status-topbar") || document.getElementById("topbar-host"))) {
    window.hsBoot.waitFor(new Promise(function (resolve) {
      initialDone = resolve;
      initialTimeout = window.setTimeout(function () {
        abandoned = true;
        settle();
      }, 2200);
    }));
  }

  function setup(bar) {
    var label = bar.querySelector("[data-status-badge]");
    if (!label) return settle();
    var button = label.parentElement;
    var actions = bar.querySelector("[data-status-actions]");
    var controller = window.AbortController ? new AbortController() : null;
    var localListen = function (target, type, handler, options) {
      var opts = options;
      if (controller) {
        if (typeof options === "boolean") opts = { capture: options, signal: controller.signal };
        else opts = Object.assign({}, options, { signal: controller.signal });
      }
      target.addEventListener(type, handler, opts);
    };

    function queueFit() {
      if (frame || (pageScope && !pageScope.active) || !document.contains(bar)) return;
      frame = window.requestAnimationFrame(function () {
        frame = 0;
        if (pageScope && !pageScope.active) return;
        bar.classList.remove("status-topbar--stacked");
        var style = window.getComputedStyle(bar);
        var edge = bar.getBoundingClientRect().right - parseFloat(style.paddingRight);
        var last = actions && actions.children.length ? actions : button;
        bar.classList.toggle("status-topbar--stacked", last.getBoundingClientRect().right > edge + 1);
      });
    }

    queueFit();
    localListen(window, "resize", queueFit);
    if (document.fonts) {
      document.fonts.ready.then(function () {
        if (!controller || !controller.signal.aborted) queueFit();
      });
    }
    if (window.ResizeObserver) {
      var sizeObserver = new ResizeObserver(queueFit);
      sizeObserver.observe(button);
      if (actions) sizeObserver.observe(actions);
      if (pageScope && pageScope.add) pageScope.add(function () { sizeObserver.disconnect(); });
    }
    if (!window.customElements || !window.matchMedia) return settle();

    var compact = window.matchMedia("(max-width: 700px)");

    function attachWidget() {
      if (abandoned || (pageScope && !pageScope.active) ||
          !document.contains(bar) || !window.customElements.get(tag)) {
        return settle();
      }
      var widget = document.createElement(tag);
      widget.setAttribute("page", pageUrl);
      widget.setAttribute("type", "badge");
      widget.setAttribute("theme", "auto");
      widget.setAttribute("locale", "zh");
      widget.setAttribute("inert", "");
      widget.setAttribute("aria-hidden", "true");
      widget.hidden = true;

      function sync() {
        if (!widget.shadowRoot || (pageScope && !pageScope.active)) return;
        var badge = widget.shadowRoot.querySelector("a.badge");
        // This is the pinned widget's fallback tone when live status is unavailable.
        var visible = Boolean(!abandoned && badge && badge.style.getPropertyValue("--tone") !== "#737373");
        if (badge) badge.tabIndex = -1;
        widget.hidden = !visible;
        if (visible) {
          var size = widget.getAttribute("size");
          if (button.getAttribute("data-badge-size") !== size) button.setAttribute("data-badge-size", size);
          settle();
        } else {
          button.removeAttribute("data-badge-size");
        }
        queueFit();
      }

      function setSize() {
        widget.setAttribute("size", compact.matches ? "small" : "medium");
      }

      setSize();
      if (compact.addEventListener) listen(compact, "change", setSize);
      else compact.addListener(setSize);
      label.appendChild(widget);
      if (widget.shadowRoot) {
        var shape = document.createElement("style");
        shape.textContent = ".badge { border-radius: 999px; }";
        widget.shadowRoot.appendChild(shape);
        observe(
          new MutationObserver(sync),
          widget.shadowRoot,
          { childList: true, subtree: true }
        );
        sync();
      }
      return widget;
    }

    loadExternalWidget().then(function (ready) {
      if (ready) attachWidget();
      else settle();
    });
  }

  var bar = document.querySelector(".status-topbar");
  if (bar) {
    setup(bar);
  } else {
    // The simple edition inserts its toolbar after looking up the signed-in user.
    var host = document.getElementById("topbar-host");
    if (!host) return;
    var observer = new MutationObserver(function () {
      observer.disconnect();
      var next = host.querySelector(".status-topbar");
      if (next) setup(next);
      else settle();
    });
    observer.observe(host, { childList: true });
  }
})();
