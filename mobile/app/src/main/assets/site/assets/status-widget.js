/* Shared by the full and simple toolbars. */
(function () {
  if (!window.MutationObserver) return;
  var tag = "flashduty-status-widget";
  var page = "https://statuspage.flashcat.cloud/homeworkshower";
  var initialDone, initialTimeout, abandoned = false;
  if (window.hsBoot && window.hsBoot.active &&
      (document.querySelector(".status-topbar") || document.getElementById("topbar-host"))) {
    window.hsBoot.waitFor(new Promise(function (resolve) {
      initialDone = resolve;
      initialTimeout = window.setTimeout(function () { abandoned = true; settle(); }, 2200);
    }));
  }

  function settle() {
    if (!initialDone) return;
    window.clearTimeout(initialTimeout);
    initialDone();
    initialDone = null;
  }

  function setup(bar) {
    var label = bar.querySelector("[data-status-badge]");
    if (!label) return settle();
    var button = label.parentElement;
    var actions = bar.querySelector("[data-status-actions]");
    var frame;

    function queueFit() {
      if (frame) return;
      frame = window.requestAnimationFrame(function () {
        frame = 0;
        bar.classList.remove("status-topbar--stacked");
        var style = window.getComputedStyle(bar);
        var edge = bar.getBoundingClientRect().right - parseFloat(style.paddingRight);
        var last = actions && actions.children.length ? actions : button;
        bar.classList.toggle("status-topbar--stacked", last.getBoundingClientRect().right > edge + 1);
      });
    }

    queueFit();
    window.addEventListener("resize", queueFit);
    if (document.fonts) document.fonts.ready.then(queueFit);
    if (window.ResizeObserver) {
      var sizeObserver = new ResizeObserver(queueFit);
      sizeObserver.observe(button);
      if (actions) sizeObserver.observe(actions);
    }
    if (!window.customElements || !window.AbortController || !window.matchMedia) return settle();

    var compact = window.matchMedia("(max-width: 700px)");
    var loader = document.createElement("script");
    loader.async = true;
    loader.integrity = "sha384-UPNiiTsMdVbjrBGP/eTAW+OBpaWrL5bFa4L0IJkxrGelurQ+sELET6of/tdLcrOn";
    loader.crossOrigin = "anonymous";
    loader.src = "https://statuspage.flashcat.cloud/status-page-widget/1.0.1/widget.js";
    loader.onerror = settle;
    loader.onload = function () {
      if (abandoned || !window.customElements.get(tag)) return settle();
      var widget = document.createElement(tag);
      widget.setAttribute("page", page);
      widget.setAttribute("type", "badge");
      widget.setAttribute("theme", "auto");
      widget.setAttribute("locale", "zh");
      widget.setAttribute("inert", "");
      widget.setAttribute("aria-hidden", "true");
      widget.hidden = true;

      function sync() {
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
      if (compact.addEventListener) compact.addEventListener("change", setSize);
      else compact.addListener(setSize);
      label.appendChild(widget);
      if (widget.shadowRoot) {
        var shape = document.createElement("style");
        shape.textContent = ".badge { border-radius: 999px; }";
        widget.shadowRoot.appendChild(shape);
        new MutationObserver(sync).observe(widget.shadowRoot, { childList: true, subtree: true });
        sync();
      }
    };
    document.head.appendChild(loader);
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
