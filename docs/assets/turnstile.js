/* 完整版与简版共用。仅在需要验证时加载官方脚本，不阻塞开屏。 */
(function () {
  var loading;
  function loadApi() {
    if (window.turnstile) return Promise.resolve(window.turnstile);
    if (loading) return loading;
    loading = new Promise(function (resolve, reject) {
      var script = document.createElement("script");
      var timer = setTimeout(fail, 15000);
      function fail() {
        clearTimeout(timer);
        script.onload = script.onerror = null;
        script.remove();
        loading = null;
        reject(new Error("Turnstile unavailable"));
      }
      script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      script.async = true;
      script.onerror = fail;
      script.onload = function () {
        clearTimeout(timer);
        if (!window.turnstile) return fail();
        resolve(window.turnstile);
      };
      document.head.appendChild(script);
    });
    return loading;
  }

  // 按 Turnstile 的实际尺寸预留空间；占位框在控件下层，不遮挡交互。
  function prepareSlot(widget) {
    widget.compact = widget.host.clientWidth < 300;
    var slot = document.createElement("div");
    slot.id = "hs-turnstile-slot";
    slot.style.cssText = "position:relative;margin:0 auto;" +
      (widget.compact ? "width:150px;height:140px" : "width:100%;height:65px");
    var placeholder = document.createElement("div");
    placeholder.setAttribute("role", "status");
    placeholder.textContent = "正在加载人机验证";
    placeholder.style.cssText = "position:absolute;top:0;left:0;width:100%;height:100%;" +
      "display:flex;align-items:center;justify-content:center;background:#e5e5e5;color:#525252;pointer-events:none";
    var target = document.createElement("div");
    target.style.position = "relative";
    slot.appendChild(placeholder);
    slot.appendChild(target);
    widget.host.appendChild(slot);
    widget.placeholder = placeholder;
    widget.slot = slot;
    return target;
  }

  // 保持同一个 iframe，不移动 DOM 节点，避免 Turnstile 被重新加载。
  function fitSecurityWidget(widget) {
    if (widget.host.id !== "security-captcha" || !document.body.classList.contains("security-pending")) return;
    var width = widget.slot.offsetWidth;
    if (!width) return;
    var scale = Math.min(1.3, (window.innerWidth - 16) / width);
    widget.host.style.setProperty("--captcha-scale", String(Math.max(1, scale)));
  }

  function revealSecurity(widget) {
    if (!widget || !widget.token || widget.host.id !== "security-captcha") return;
    var body = document.body;
    if (!body.classList.contains("security-pending")) return;
    // 自动验证可能早于开屏/切页遮罩结束，等用户能看到页面时再播放。
    if (document.querySelector("#hs-splash, #hs-page-transition.is-active")) return;
    var host = widget.host;
    var start = host.getBoundingClientRect();
    body.classList.remove("security-pending");
    var end = host.getBoundingClientRect();
    host.style.setProperty("--captcha-offset", (start.top + start.height / 2 - end.top - end.height / 2) + "px");
    body.classList.add("security-revealed");

    // 账号栏始终在原位，验证框完全盖住它时一次性显示，随后由验证框自然移开。
    var account = host.parentNode.querySelector("#status");
    if (!account) return;
    account.style.visibility = "hidden";
    function showWhenCovered() {
      if (!account.isConnected) return;
      var frame = widget.slot.getBoundingClientRect();
      var box = account.getBoundingClientRect();
      var covered = frame.top <= box.top && frame.bottom >= box.bottom &&
        frame.left <= box.left && frame.right >= box.right;
      // 紧凑模式、长邮箱换行或跳帧时可能无法完全覆盖，最迟在中心交错时显示。
      if (covered || frame.top + frame.bottom <= box.top + box.bottom) {
        account.style.removeProperty("visibility");
      } else {
        requestAnimationFrame(showWhenCovered);
      }
    }
    showWhenCovered();
  }

  // 每页只保留当前表单的实例。令牌只存在闭包内，不写入表单、URL 或存储。
  window.hsTurnstile = function () {
    var scope = window.hsBoot && window.hsBoot.page;
    var current;

    function setToken(widget, token) {
      widget.token = token;
      widget.buttons.forEach(function (button) {
        if (token) button.removeAttribute("disabled");
        else button.setAttribute("disabled", "");
      });
    }

    function destroy() {
      var widget = current;
      if (!widget) return;
      current = null;
      setToken(widget, "");
      if (widget.id != null) window.turnstile.remove(widget.id);
      widget.host.textContent = "";
    }

    function failed(widget) {
      if (current !== widget || widget.failed || widget.busy) return;
      widget.failed = true;
      setToken(widget, "");
      widget.placeholder.textContent = "人机验证失败";
      widget.placeholder.hidden = false;
      if (!widget.retry) {
        var row = document.createElement("div");
        row.className = "captcha-retry-row";
        var retry = widget.retry = document.createElement("button");
        retry.type = "button";
        retry.className = "captcha-retry";
        retry.textContent = "重试";
        retry.onclick = function () {
          if (current !== widget || !widget.failed) return;
          retry.disabled = true;
          row.classList.remove("is-open");
          widget.failed = false;
          reset(widget);
        };
        row.appendChild(retry);
        widget.host.appendChild(row);
        void row.offsetHeight;
      }
      widget.retry.disabled = false;
      widget.retry.parentNode.classList.add("is-open");
    }

    function reset(widget) {
      if (current !== widget || widget.busy || widget.failed) return;
      setToken(widget, "");
      widget.placeholder.textContent = "正在加载人机验证";
      widget.placeholder.hidden = false;
      if (widget.id == null) {
        render(widget);
        return;
      }
      try {
        window.turnstile.reset(widget.id);
      } catch (error) {
        window.turnstile.remove(widget.id);
        widget.id = null;
        failed(widget);
      }
    }

    function mount(host, buttons) {
      destroy();
      if (scope && !scope.active) return;
      var widget = current = { host: host, buttons: buttons, id: null, busy: false };
      setToken(widget, "");
      widget.target = prepareSlot(widget);
      fitSecurityWidget(widget);
      render(widget);
    }

    function render(widget) {
      if (widget.loading) return;
      widget.loading = true;
      loadApi().then(function (api) {
        if (current !== widget) return;
        widget.loading = false;
        widget.id = api.render(widget.target, {
          sitekey: window.HOMEWORK_SHOWER_CONFIG.turnstileSiteKey,
          size: widget.compact ? "compact" : "flexible",
          theme: "auto",
          "response-field": false,
          retry: "never",
          "refresh-expired": "never",
          "refresh-timeout": "never",
          callback: function (token) {
            if (current !== widget || widget.busy || widget.failed || !token) return;
            widget.placeholder.hidden = true;
            setToken(widget, token);
            revealSecurity(widget);
          },
          "before-interactive-callback": function () {
            if (current !== widget || widget.failed) return;
            widget.placeholder.hidden = true;
            setToken(widget, "");
          },
          "expired-callback": function () { reset(widget); },
          "timeout-callback": function () { failed(widget); },
          "unsupported-callback": function () { failed(widget); },
          "error-callback": function () {
            failed(widget);
            return true;
          }
        });
      }).catch(function () {
        widget.loading = false;
        failed(widget);
      });
    }

    // 在任何异步操作前取走一次性令牌，阻止连点和回车重复提交。
    function run(action, onError) {
      var widget = current;
      if (!widget || !widget.token || widget.busy) return;
      var token = widget.token;
      widget.busy = true;
      setToken(widget, "");
      // SDK 的认证错误由提交函数返回，简版的 REST 请求则会抛出错误。
      function done(error) {
        widget.busy = false;
        if (error && (error.code === "captcha_failed" || /captcha/i.test(error.message || ""))) failed(widget);
        else reset(widget);
      }
      return Promise.resolve().then(function () { return action(token); }).then(done, function (error) {
        done(error);
        if (current === widget) onError(error);
      });
    }

    if (scope) {
      scope.add(destroy);
      scope.on(document, "hs-page-shown", function () { revealSecurity(current); });
      scope.on(window, "pageshow", function (event) {
        if (event.persisted && current) reset(current);
      });
      scope.on(window, "resize", function () {
        if (!current || current.busy) return;
        var width = current.host.clientWidth;
        if (width && (width < 300) !== current.compact) mount(current.host, current.buttons);
        else fitSecurityWidget(current);
      });
    }
    return { mount: mount, run: run };
  };
})();
