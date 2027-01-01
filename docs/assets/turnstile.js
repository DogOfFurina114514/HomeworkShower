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
    return target;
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
      if (current !== widget) return;
      destroy();
      // 保留空容器的归属，切换表单时一并移除重试按钮，丢弃旧实例的回调。
      current = { host: widget.host, buttons: widget.buttons };
      var retry = document.createElement("button");
      retry.type = "button";
      retry.textContent = "人机验证加载失败，点击重试";
      retry.onclick = function () { mount(widget.host, widget.buttons); };
      widget.host.appendChild(retry);
    }

    function reset(widget) {
      if (current !== widget || widget.busy) return;
      setToken(widget, "");
      if (widget.id != null) {
        widget.placeholder.hidden = false;
        try { window.turnstile.reset(widget.id); } catch (error) { failed(widget); }
      }
    }

    function mount(host, buttons) {
      destroy();
      if (scope && !scope.active) return;
      var widget = current = { host: host, buttons: buttons, id: null, busy: false };
      setToken(widget, "");
      var target = prepareSlot(widget);
      loadApi().then(function (api) {
        if (current !== widget) return;
        widget.id = api.render(target, {
          sitekey: window.HOMEWORK_SHOWER_CONFIG.turnstileSiteKey,
          size: widget.compact ? "compact" : "flexible",
          theme: "auto",
          "response-field": false,
          retry: "never",
          "refresh-expired": "never",
          "refresh-timeout": "never",
          callback: function (token) {
            if (current !== widget || widget.busy) return;
            widget.placeholder.hidden = true;
            widget.retried = false;
            setToken(widget, token);
          },
          "before-interactive-callback": function () {
            if (current !== widget) return;
            widget.placeholder.hidden = true;
            setToken(widget, "");
          },
          "expired-callback": function () { reset(widget); },
          "timeout-callback": function () { reset(widget); },
          "error-callback": function () {
            if (current !== widget || widget.busy) return true;
            setToken(widget, "");
            // 配置错误时不要无限重试。
            if (widget.retried) failed(widget);
            else {
              widget.retried = true;
              setTimeout(function () { reset(widget); }, 0);
            }
            return true;
          }
        });
      }).catch(function () { failed(widget); });
    }

    // 在任何异步操作前取走一次性令牌，阻止连点和回车重复提交。
    function run(action, onError) {
      var widget = current;
      if (!widget || !widget.token || widget.busy) return;
      var token = widget.token;
      widget.busy = true;
      setToken(widget, "");
      function done() {
        widget.busy = false;
        reset(widget);
      }
      return Promise.resolve().then(function () { return action(token); }).then(done, function (error) {
        done();
        if (current === widget) onError(error);
      });
    }

    if (scope) {
      scope.add(destroy);
      scope.on(window, "pageshow", function (event) {
        if (event.persisted && current) reset(current);
      });
      scope.on(window, "resize", function () {
        if (!current || current.busy || !current.placeholder) return;
        var width = current.host.clientWidth;
        if (width && (width < 300) !== current.compact) mount(current.host, current.buttons);
      });
    }
    return { mount: mount, run: run };
  };
})();
