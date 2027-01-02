/*
 * 简版（低版本浏览器）的页面入口。
 *
 *   - 不依赖任何库：ES5 + fetch，兼容 iOS 12 / 老 Chrome；
 *   - 与完整版共用同一份登录态（同一 localStorage 键，格式与 supabase-js 一致）；
 *   - 图标全部自绘内联 SVG，不用 emoji、不引图标字体；
 *   - 由 bootstrap 按需加载原生控件样式和各页脚本。
 *
 * 页面名：index / timemachine / login / publish / auth / security / holidays
 */
(function () {
  var config = window.HOMEWORK_SHOWER_CONFIG || {};
  var STORAGE_KEY = config.authStorageKey || "homeworkshower.auth.v1";
  /** 站点状态页（与完整版顶栏「网站状态」按钮指向同一地址），新标签页打开 */
  var STATUS_PAGE_URL = "https://statuspage.flashcat.cloud/homeworkshower";

  function $(id) { return document.getElementById(id); }

  function closest(node, selector, root) {
    while (node && node !== root) {
      if (node.matches && node.matches(selector)) return node;
      node = node.parentNode;
    }
    return null;
  }

  function escapeHtml(text) {
    return String(text === null || text === undefined ? "" : text).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function todayString() {
    var now = new Date();
    var pad = function (n) { return (n < 10 ? "0" : "") + n; };
    return now.getFullYear() + "-" + pad(now.getMonth() + 1) + "-" + pad(now.getDate());
  }

  function formatDate(value) {
    var parts = String(value).split("-");
    return parts[0] + " 年 " + Number(parts[1]) + " 月 " + Number(parts[2]) + " 日";
  }

  function isExpired(due) { return due ? String(due) < todayString() : false; }
  // 一整行是否过期 = 发布者显式作废 或 期限已过（与后端 RLS can_edit_homework 一致）
  function isRowExpired(row) { return !row ? false : (!!row.expired || isExpired(row.due_date)); }

  /* ---------------------------------------------------------- 自绘图标 */

  var ICONS = {
    pencil: "M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z",
    upload: "M12 2 8 6h3v8h2V6h3l-4-4zM5 12H3v8a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1v-8h-2v7H5v-7z",
    export: "M12 2 8 6h3v8h2V6h3l-4-4zM5 12H3v8a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1v-8h-2v7H5v-7z",
    download: "M11 3h2v9l3-3 1.4 1.4-5.4 5.4-5.4-5.4L8 9l3 3zM4 17h2v3h12v-3h2v5H4z",
    add: "M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6z",
    clock: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm1 11H7v-2h4V6h2v7z",
    account: "M12 12a5 5 0 1 0 0-10 5 5 0 0 0 0 10zm0 2c-4 0-8 2-8 4v2h16v-2c0-2-4-4-8-4z",
    calendar: "M7 2v2H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-2V2h-2v2H9V2H7zm12 8v9H5v-9h14z",
    edit: "M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25z",
    trash: "M6 19a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z",
    warn: "M12 3 L2 20 L22 20 Z M11 9 L13 9 L13 14 L11 14 Z M11 16 L13 16 L13 18 L11 18 Z",
    block: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zM5.7 7.1l11.2 11.2A8 8 0 0 1 5.7 7.1zm1.4-1.4a8 8 0 0 1 11.2 11.2L7.1 5.7z",
    back: "M20 11H7.8l5.6-5.6L12 4l-8 8 8 8 1.4-1.4L7.8 13H20v-2z",
    // 网站状态：圆形勾（与完整版顶栏按钮图标一致）
    status: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm-1.2 14.2-3.6-3.6 1.4-1.4 2.2 2.2 5-5 1.4 1.4-6.4 6.4Z",
    // 公告：剪贴板（完整版用 M3E 的 assignment，简版自带一份等价图形）
    note: "M19 3h-4.18C14.4 1.84 13.3 1 12 1s-2.4.84-2.82 2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2zm-7 0a1 1 0 1 1 0 2 1 1 0 0 1 0-2zm7 16H5V5h2v3h10V5h2v14z"
  };

  function icon(name, size) {
    var path = ICONS[name];
    if (!path) return "";
    var edge = size || 20;
    return '<svg class="ic" viewBox="0 0 24 24" width="' + edge + '" height="' + edge +
      '" aria-hidden="true" focusable="false"><path fill="currentColor" d="' + path + '"/></svg>';
  }

  /**
   * 页面地址：一律省略 .html。
   * 网页端与 App 端都支持无后缀（App 侧是 LocalSiteHandler 做的回落）。
   */
  function pageUrl(path) {
    var parts = String(path).split("?");
    var name = parts[0];
    var query = parts[1] || "";
    // 首页收敛成 "./"，地址栏不该出现 index.html
    if (name === "index" || name === "index.html") return query ? "./?" + query : "./";
    var clean = name.replace(/\.html$/, "");
    return query ? clean + "?" + query : clean;
  }

  function redirectPage(url) {
    if (window.hsBoot) window.hsBoot.navigate(url, { replace: true });
    else location.replace(url);
  }

  /* ---------------------------------------------------------- 登录态 */

  var profile = null;
  var refreshing = null;

  function session() {
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      parsed = parsed.currentSession || parsed;
      var token = parsed.access_token;
      var user = parsed.user;
      if (!token || !user) return null;
      return {
        accessToken: token,
        refreshToken: parsed.refresh_token,
        expiresAt: Number(parsed.expires_at),
        userId: user.id,
        email: user.email,
        role: profile && profile.id === user.id ? profile.role : "user",
        banned: !!(profile && profile.id === user.id && profile.banned)
      };
    } catch (error) {
      return null;
    }
  }

  function saveSession(data) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({
        access_token: data.access_token,
        refresh_token: data.refresh_token,
        token_type: data.token_type || "bearer",
        expires_in: data.expires_in,
        expires_at: data.expires_at || Math.floor(Date.now() / 1000) + (data.expires_in || 3600),
        user: data.user
      }));
    } catch (error) {}
  }

  function refreshProfile() {
    return accessSession().then(function (current) {
      if (!current) { profile = null; return null; }
      return api("profiles?select=id,role,banned,deletion_requested_at,deleted_at&id=eq." +
        encodeURIComponent(current.userId), { token: current.accessToken }).then(function (rows) {
          if (!rows || !session() || session().userId !== current.userId) return profile;
          profile = rows[0] || { id: current.userId, role: "user", banned: false, deletion_requested_at: null, deleted_at: null };
          return profile;
        });
    }).catch(function () { return profile; });
  }

  function isPublisher() { return !!(profile && profile.role === "publisher" && !profile.banned); }
  function canEdit() { return !!(profile && (profile.role === "publisher" || profile.role === "admin") && !profile.banned); }
  function roleLabel(role) { return { publisher: "发布者", admin: "管理员", user: "用户" }[role] || "用户"; }

  /* ---------------------------------------------------------- 数据访问 */

  function readError(text, status) {
    try {
      var parsed = JSON.parse(text);
      return parsed.message || parsed.msg || parsed.error_description || parsed.error || "HTTP " + status;
    } catch (error) {
      return text || "HTTP " + status;
    }
  }

  function api(path, options) {
    options = options || {};
    var ready = options.token ? Promise.resolve(null) : accessSession();
    return ready.then(function (current) {
      var token = options.token || (current && current.accessToken) || config.supabaseKey;
      var headers = { apikey: config.supabaseKey, "Content-Type": "application/json" };
      if (current || options.token || !/^sb_publishable_/.test(token)) headers.Authorization = "Bearer " + token;
      if (options.prefer) headers.Prefer = options.prefer;
      return fetch(config.supabaseUrl + "/rest/v1/" + path, {
        method: options.method || "GET",
        headers: headers,
        body: options.body ? JSON.stringify(options.body) : undefined
      }).then(parseResponse);
    });
  }

  var contents = window.hsSimpleContent && window.hsSimpleContent({
    api: api, accessSession: accessSession, icon: icon, closest: closest, today: todayString, escape: escapeHtml, readError: readError
  });

  function parseResponse(response) {
    return response.text().then(function (text) {
      if (!response.ok) {
        var error = new Error(readError(text, response.status));
        error.status = response.status;
        try {
          var details = JSON.parse(text);
          error.code = details.error_code || details.code;
        } catch (ignored) {}
        throw error;
      }
      return text ? JSON.parse(text) : null;
    });
  }

  function authRequest(path, method, body, token, redirect) {
    var headers = { apikey: config.supabaseKey, "Content-Type": "application/json" };
    if (token) headers.Authorization = "Bearer " + token;
    if (redirect) path += (path.indexOf("?") >= 0 ? "&" : "?") + "redirect_to=" + encodeURIComponent(redirect);
    return fetch(config.supabaseUrl + "/auth/v1/" + path, {
      method: method,
      headers: headers,
      body: body ? JSON.stringify(body) : undefined
    }).then(parseResponse);
  }

  function forgetSession() {
    profile = null;
    try { window.localStorage.removeItem(STORAGE_KEY); } catch (error) {}
  }

  function accessSession() {
    var current = session();
    if (!current || !current.refreshToken || !current.expiresAt || current.expiresAt > Date.now() / 1000 + 30) {
      return Promise.resolve(current);
    }
    if (refreshing) return refreshing;
    refreshing = authRequest("token?grant_type=refresh_token", "POST", { refresh_token: current.refreshToken })
      .then(function (data) {
        var live = session();
        if (live && live.refreshToken === current.refreshToken) saveSession(data);
      }).catch(function (error) {
        var live = session();
        if ((error.status === 400 || error.status === 401) && live && live.refreshToken === current.refreshToken) forgetSession();
      }).then(function () {
        refreshing = null;
        return session();
      });
    return refreshing;
  }

  // 与完整版 Supabase SDK 的 options.captchaToken 使用相同的请求字段。
  function verifiedAuth(path, body, captchaToken, redirect) {
    body.gotrue_meta_security = { captcha_token: captchaToken };
    return authRequest(path, "POST", body, null, redirect);
  }

  function login(email, password, captchaToken) {
    return verifiedAuth("token?grant_type=password", { email: email, password: password }, captchaToken).then(function (data) {
      saveSession(data);
      return refreshProfile();
    });
  }

  function emailLink(name) {
    return new URL(name, location.href).href;
  }

  function resendSignup(email, captchaToken) {
    return verifiedAuth("resend", { type: "signup", email: email }, captchaToken, emailLink("auth.html"));
  }

  function acceptEmailSession() {
    var params = new URLSearchParams(location.hash.slice(1));
    var access = params.get("access_token");
    var refresh = params.get("refresh_token");
    if (!access || !refresh) return Promise.resolve(false);
    var expires = Number(params.get("expires_at"));
    return authRequest("user", "GET", null, access).then(function (user) {
      if (!user || !user.id) return false;
      saveSession({ access_token: access, refresh_token: refresh, expires_at: expires, user: user });
      history.replaceState(null, "", location.pathname + location.search);
      return params.get("type") || true;
    }).catch(function () { return false; });
  }

  /** 记住当前视图（简版/完整版），方便用户从另一种视图调回来 */
  function rememberView() {
    try {
      document.cookie = "hs_view=simple; path=/; max-age=31536000";
    } catch (error) {}
  }

  function setupLicenseFooter() {
    var frame = document.createElement("div");
    frame.id = "simple-frame";
    var body = document.body;
    Array.prototype.slice.call(body.children).forEach(function (node) {
      if (!node.matches("script,style,.fab,.fabmenu,.backdrop,.holiday-atmosphere,#hs-splash,.publish-drop-overlay,.hs-cursor-dot,.hs-cursor-corner")) frame.appendChild(node);
    });
    body.insertBefore(frame, body.firstChild);
    body.classList.add("simple-footer-drawer");
    var toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "pill text simple-footer-toggle";
    toggle.textContent = "开源许可证";
    toggle.setAttribute("aria-controls", "license-footer");
    toggle.setAttribute("aria-expanded", "false");
    frame.appendChild(toggle);

    var footer = document.createElement("footer");
    footer.id = "license-footer";
    footer.className = "simple-license";
    footer.hidden = true;
    var license = ' href="https://www.gnu.org/licenses/agpl-3.0.html" target="_blank" rel="noopener noreferrer"';
    footer.innerHTML = "<a" + license + '><img src="../assets/agplv3.svg" width="155" height="51" alt="GNU AGPL v3.0"></a>' +
      "<p>采用 <a" + license + '>GNU AGPL v3.0</a> 协议开源 · ' +
      '<a href="https://github.com/DogOfFurina114514/HomeworkShower" target="_blank" rel="noopener noreferrer">源代码</a></p>' +
      '<p>by DogOfFurina114514</p><p class="simple-license__links">' + [
        ["GitHub", "github", "https://github.com/DogOfFurina114514"],
        ["哔哩哔哩", "bilibili", "https://space.bilibili.com/1275382346"],
        ["QQ", "qq", "https://qm.qq.com/q/pD0PC6tQju"],
        ["Telegram", "telegram", "https://t.me/DogOfFurina"]
      ].map(function (link) {
        return '<a href="' + link[2] + '" target="_blank" rel="noopener noreferrer" title="' + link[0] +
          '"><img src="../assets/' + link[1] + '.svg" alt="' + link[0] + '"></a>';
      }).join("") + "</p>";
    body.appendChild(footer);

    var open = false;
    var touchStart = 0;
    var touchConsumed = false;
    var transitionTimer = 0;

    function syncShift() {
      var shift = open ? footer.offsetHeight : 0;
      frame.style.top = -shift + "px";
      document.documentElement.style.setProperty("--simple-footer-shift", shift + "px");
      updateThumb();
    }
    function setOpen(value, moveFocus) {
      if (value === open) return;
      open = value;
      window.clearTimeout(transitionTimer);
      toggle.setAttribute("aria-expanded", String(open));
      if (open) footer.hidden = false;
      else if (!moveFocus) footer.setAttribute("aria-hidden", "true");
      syncShift();
      if (open) footer.removeAttribute("aria-hidden");
      else {
        footer.setAttribute("aria-hidden", "true");
        transitionTimer = window.setTimeout(function () {
          if (!open) {
            footer.hidden = true;
            updateThumb();
          }
        }, 220);
      }
      if (moveFocus) (open ? footer.querySelector("a") : toggle).focus();
    }
    function scrollGesture(delta, target) {
      if (!delta || body.classList.contains("security-pending") || document.documentElement.classList.contains("simple-modal-open")) return false;
      if (open) {
        if (target === footer && footer.scrollHeight > footer.clientHeight + 1) {
          if (delta > 0) return footer.scrollTop + footer.clientHeight >= footer.scrollHeight - 1;
          if (footer.scrollTop > 0) return false;
        }
        if (delta < 0) setOpen(false, footer.contains(document.activeElement));
        return true;
      }
      if (delta > 0 && frame.scrollTop + frame.clientHeight >= frame.scrollHeight - 1) {
        setOpen(true, false);
        return true;
      }
      return false;
    }
    var updateThumb = window.hsContentScrollbar(frame, {
      isPinned: function () { return !footer.hidden; },
      onWheel: function (delta) { return scrollGesture(delta, frame); }
    });
    [frame, footer].forEach(function (el) {
      el.addEventListener("wheel", function (event) {
        if (Math.abs(event.deltaY) > Math.abs(event.deltaX) && scrollGesture(event.deltaY, el)) event.preventDefault();
      }, { passive: false });
      el.addEventListener("touchstart", function (event) {
        touchStart = event.touches[0].clientY;
        touchConsumed = false;
      }, { passive: true });
      el.addEventListener("touchmove", function (event) {
        if (event.touches.length !== 1) return;
        var delta = touchStart - event.touches[0].clientY;
        if (touchConsumed || (Math.abs(delta) > 7 && scrollGesture(delta, el))) {
          touchConsumed = true;
          if (event.cancelable) event.preventDefault();
        }
      }, { passive: false });
    });
    toggle.onclick = function () { setOpen(!open, true); };
    footer.onkeydown = function (event) { if (event.key === "Escape") setOpen(false, true); };
    window.addEventListener("resize", syncShift);
    if (window.ResizeObserver) {
      var observer = new ResizeObserver(updateThumb);
      observer.observe(frame);
      Array.prototype.forEach.call(frame.children, function (child) { observer.observe(child); });
    }
    updateThumb();
  }

  /* ---------------------------------------------------------- 通用组件 */

  var editionControls = '<span class="edition-controls"><span class="edition-badge">简版</span>' +
    '<button type="button" class="pill text outlined" id="retry-full">重试完整版</button></span>';

  function retryFull() {
    // 点击时读取地址，保留时光机刚选择的日期等查询参数。
    var href = location.pathname.replace(/simple\/([^/]*)$/, "$1").replace(/index(\.html)?$/, "");
    location.assign(href + location.search);
  }

  function topbar(options) {
    options = options || {};
    var current = session();
    var html = '<header class="topbar' + (options.hideStatus ? '' : ' status-topbar') +
      (options.datePicker ? ' topbar--history' : '') + '"><div class="topbar__title edition-title"><h1>' +
      escapeHtml(options.title || config.siteName || "作业") + '</h1>' + editionControls + '</div>';
    // 与完整版一样，仅首页显示网站状态。
    if (!options.hideStatus) {
      html += '<a class="pill" data-status-control href="' + STATUS_PAGE_URL + '" target="_blank" rel="noopener">' +
        icon("status", 18) + '<span data-status-badge>网站状态</span></a>';
    }
    if (options.datePicker) {
      html += '<div class="topbar-date"><label class="datewrap">' + icon("calendar", 18) + "<span>发布日期</span>" +
        '<input type="date" id="date-picker" /></label></div>';
    }
    html += '<div class="controls" data-status-actions>';
    if (options.back) {
      html += '<a class="pill text" href="' + options.back + '">' + icon("back", 18) + "回到今天</a>";
    }
    // 通用返回入口（登录页等）：文案可自定义，默认回主页
    if (options.backLink) {
      html += '<a class="pill text" href="' + options.backLink + '">' + icon("back", 18) +
        escapeHtml(options.backLabel || "返回") + "</a>";
    }
    if (options.showTimemachine) {
      html += '<a class="pill" href="' + pageUrl(current ? "timemachine" : "login?next=timemachine") + '">' + icon("clock", 18) + "时光机</a>";
    }
    if (!options.hideAccount) {
      html += '<button type="button" class="pill" id="account-button" aria-haspopup="dialog" aria-expanded="false">' +
        icon("account", 18) + '个人中心</button>';
    }
    html += "</div></header>";
    var host = $("topbar-host");
    if (host) host.innerHTML = html;
    else document.body.insertAdjacentHTML("afterbegin", html);
    return current;
  }

  function fab() {
    if ($("fab")) $("fab").remove();
    if ($("fab-menu")) $("fab-menu").remove();
    if (!canEdit()) {
      document.body.insertAdjacentHTML("beforeend", '<button class="fab" id="fab" aria-label="申请修改权限">' + icon("pencil", 26) + '</button>');
      $("fab").onclick = requestPermission;
      return;
    }
    var html = '<div class="fabmenu" id="fab-menu">' +
      '<button type="button" id="menu-create">' + icon("add", 18) + "新建作业</button>" +
      '<button type="button" id="menu-announcement">' + icon("note", 18) + "新建公告</button>" +
      (isPublisher() ? '<button type="button" id="menu-publish">' + icon("upload", 18) + "发布作业</button>" : "") +
      '<button type="button" id="menu-export">' + icon("export", 18) + "导出作业</button></div>" +
      '<button class="fab" id="fab" aria-label="编辑" aria-controls="fab-menu" aria-expanded="false">' + icon("pencil", 26) + "</button>";
    document.body.insertAdjacentHTML("beforeend", html);
    function toggleMenu(open) {
      $("fab-menu").className = "fabmenu" + (open ? " open" : "");
      $("fab").setAttribute("aria-expanded", String(open));
    }
    $("fab").onclick = function () { toggleMenu(this.getAttribute("aria-expanded") !== "true"); };
    $("fab-menu").addEventListener("click", function () { toggleMenu(false); });
    $("menu-create").onclick = function () { editItem(); };
    $("menu-announcement").onclick = function () { openAnnouncementDialog(); };
    if ($("menu-publish")) $("menu-publish").onclick = function () { location.href = pageUrl("publish"); };
    $("menu-export").onclick = exportJson;
  }

  function dialog(options) {
    var backdrop = document.createElement("div");
    var previousFocus = document.activeElement;
    backdrop.className = "backdrop open" + (options.account ? " account-drop" : "") +
      (options.wide ? " simple-wide-backdrop" : "") + (options.lightbox ? " lightbox" : "");
    var buttons = (options.actions || []).map(function (action, index) {
      return '<button type="button" class="pill ' + (action.primary ? "primary" : "text") + '" data-i="' + index + '">' +
        escapeHtml(action.label) + "</button>";
    }).join("");
    backdrop.innerHTML = '<div class="dialog' + (options.wide ? " simple-dialog-wide" : "") +
      '" role="dialog" aria-modal="true" aria-label="' + escapeHtml(options.title) + '" tabindex="-1"><h3>' + escapeHtml(options.title) + "</h3>" +
      (options.body || "") + '<div class="dialogactions">' + buttons + "</div>" + (options.footer || "") + "</div>";
    var content = backdrop.firstElementChild;
    var accountBar = options.account && document.querySelector(".topbar");
    var accountObserver;
    function positionAccount() {
      backdrop.style.top = Math.max(0, accountBar.getBoundingClientRect().bottom) + "px";
    }
    if (accountBar) {
      positionAccount();
      if (window.ResizeObserver) {
        accountObserver = new ResizeObserver(positionAccount);
        accountObserver.observe(accountBar);
      } else window.addEventListener("resize", positionAccount);
    }
    backdrop.closeDialog = close;
    document.body.appendChild(backdrop);
    document.documentElement.classList.add("simple-modal-open");
    document.addEventListener("keydown", onKeys);
    content.focus();

    function remove() {
      if (accountObserver) accountObserver.disconnect();
      if (accountBar) window.removeEventListener("resize", positionAccount);
      if (backdrop.parentNode) document.body.removeChild(backdrop);
      document.removeEventListener("keydown", onKeys);
      if (!document.querySelector(".backdrop.open")) {
        document.documentElement.classList.remove("simple-modal-open");
        if (previousFocus && document.body.contains(previousFocus)) previousFocus.focus();
      }
      if (options.onClose) options.onClose();
    }
    var closing = false;
    function close() {
      if (closing || (options.canClose && !options.canClose())) return;
      closing = true;
      if (!options.account || (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches)) {
        remove();
        return;
      }
      backdrop.classList.add("is-closing");
      if (content.contains(document.activeElement)) document.activeElement.blur();
      backdrop.setAttribute("aria-hidden", "true");
      backdrop.setAttribute("inert", "");
      if (!("inert" in backdrop)) {
        Array.prototype.forEach.call(content.querySelectorAll("[data-i]"), function (button) {
          button.tabIndex = -1;
        });
      }
      var timeout = window.setTimeout(finish, 230);
      content.addEventListener("animationend", finish);
      function finish(event) {
        if (event && (event.target !== content || event.animationName !== "hs-account-retract")) return;
        window.clearTimeout(timeout);
        content.removeEventListener("animationend", finish);
        remove();
      }
    }
    function onKeys(event) {
      var open = document.querySelectorAll(".backdrop.open:not(.is-closing)");
      if (open[open.length - 1] !== backdrop || event.defaultPrevented) return;
      if (event.key === "Escape" || event.key === "Esc") {
        event.preventDefault();
        close();
      } else if (event.key === "Tab") {
        var controls = Array.prototype.filter.call(content.querySelectorAll("button,a[href],input,select,textarea,[contenteditable=true]"),
          function (el) { return !el.disabled && el.getClientRects().length > 0; });
        if (!controls.length || (event.shiftKey && document.activeElement === controls[0]) ||
            (!event.shiftKey && document.activeElement === controls[controls.length - 1]) ||
            controls.indexOf(document.activeElement) === -1) {
          event.preventDefault();
          (controls[event.shiftKey ? controls.length - 1 : 0] || content).focus();
        }
      }
    }
    Array.prototype.forEach.call(backdrop.querySelectorAll("[data-i]"), function (node) {
      node.onclick = function () {
        var action = options.actions[Number(node.getAttribute("data-i"))];
        if (action && action.onClick) action.onClick(close, node, content);
        else close();
      };
    });
    // 点背景不关闭：编辑时选中文本、鼠标划出边框松手会落在 backdrop 上，
    // 原来那样会把刚编辑的内容连弹窗一起丢掉。关闭请用取消/确定按钮或 Esc。
    backdrop.onclick = function (event) {
      if (event.target !== backdrop) return;
      event.stopPropagation();
      if (options.account || options.lightbox) close();
    };
    return close;
  }

  /**
   * 显示状态消息。
   * 当且仅当是「数据访问失败」类错误时，在右侧挂一个「前往状态页」按钮。
   * 前端校验类错误（密码 / 邮箱 / 输入格式 / JSON 解析等）不挂。
   */
  /**
   * 唤起邮件应用，并把"到底有没有走成"告诉用户。
   *
   * 原来两处都是直接 location.href = mailto:...，失败时完全静默：
   * 收件人地址没配、格式不对、或设备上根本没有能处理 mailto 的应用时，
   * 点了「打开电子邮件」什么都不会发生，用户只会以为按钮坏了。
   *
   * 检测办法：成功唤起邮件应用时页面会切到后台（visibilitychange → hidden）；
   * 若一段时间内还在前台，就认为没打开。不用 iframe 探针 —— 那样可能唤起两次。
   * 简版不加载 client.js，所以这里自带一份（与 hs.openMailto 同逻辑）。
   */
  function openMailto(to, subject, body) {
    var address = String(to || "").trim();
    if (!address) {
      message("还没有配置收件人邮箱，请联系站点管理员", true);
      return false;
    }
    // 明显不是邮箱地址（缺 @、缺域名点号）直接说清楚，
    // 免得用户以为"邮件发出去了"而其实根本没打开编辑器。
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(address)) {
      message("收件人邮箱地址无效（" + address + "），可能是邮箱不存在或地址拼写有误", true);
      return false;
    }
    var url = "mailto:" + address +
      "?subject=" + encodeURIComponent(subject || "") +
      "&body=" + encodeURIComponent(body || "");

    var left = false;
    var onHide = function () {
      if (document.visibilityState === "hidden") { left = true; cleanup(); }
    };
    var cleanup = function () {
      document.removeEventListener("visibilitychange", onHide);
      window.clearTimeout(timer);
    };
    document.addEventListener("visibilitychange", onHide);
    var timer = window.setTimeout(function () {
      cleanup();
      if (!left) message("没能打开邮件应用：设备上可能没有安装邮件客户端", true);
    }, 2000);

    location.href = url;
    return true;
  }

  function message(text, isError, kind) {
    var el = $("status");
    if (!el) return;
    var t = String(text === null || text === undefined ? "" : text);
    el.hidden = !t;
    var looksLikeBackendFailure =
      /(失败|加载|读取|发布|保存|删除|发送|提交|登录|注册)/.test(t) &&
      !/(密码|邮箱格式|请填写|请选择|原样输入|不一致|JSON\s*解析)/.test(t);
    var wantLink = !!isError && looksLikeBackendFailure;

    if (wantLink) {
      el.innerHTML =
        '<span class="status__text">' + escapeHtml(text) + "</span>" +
        '<a class="status__link" href="' + STATUS_PAGE_URL + '" target="_blank" rel="noopener">' +
        "前往状态页</a>";
      el.className = "status error status--with-link";
    } else {
      el.innerHTML = escapeHtml(text);
      el.className = isError ? "status error" : kind === "summary" ? "status status--board-summary" : "status";
    }
  }

  function notice(el, text, isError) {
    el.className = "status simple-notice" + (isError ? " error" : "");
    el.textContent = text;
    el.hidden = !text;
  }

  // 图片错误不冒泡。在捕获阶段处理展示区，避免改写富文本编辑器内的内容。
  function bindImageFallbacks() {
    var delays = [500, 1000, 2000, 4000];
    document.addEventListener("error", function (event) {
      var image = event.target;
      if (!image.matches || !image.matches(".item .simple-rich img,.anntext img,.simple-image-view img")) return;
      var source = image.src;
      var match = source.match(/\/(\d{4}-\d{2}-\d{2})\//);
      var expired = match && Math.round((Date.parse(todayString()) - Date.parse(match[1])) / 86400000) > 60;
      var attempt = Number(image.getAttribute("data-attempt")) || 0;
      function retry(value) {
        var url = new URL(source);
        url.searchParams.set("hs-retry", value);
        image.src = url.href;
      }
      if (!expired && /^https?:/.test(source) && attempt < delays.length) {
        image.setAttribute("data-attempt", attempt + 1);
        window.setTimeout(function () { if (document.body.contains(image)) retry(attempt + 1); }, delays[attempt]);
        return;
      }
      var box = document.createElement(expired ? "span" : "button");
      box.className = "image-fallback";
      box.textContent = expired ? "图片已过期（旧图片会按容量自动清理）" : "图片加载失败，点这里重试";
      if (!expired) {
        box.type = "button";
        box.onclick = function (event) {
          event.preventDefault();
          event.stopPropagation();
          image.removeAttribute("data-attempt");
          box.parentNode.replaceChild(image, box);
          if (/^https?:/.test(source)) retry(Date.now());
          else image.src = source;
        };
      }
      if (image.parentNode) image.parentNode.replaceChild(box, image);
    }, true);
  }

  function viewImage(image) {
    var source = image.currentSrc || image.src;
    var src = escapeHtml(source);
    var name = image.alt || "图片";
    var bucket = config.supabaseUrl + "/storage/v1/object/public/homework-images/";
    var download = source.indexOf(bucket) === 0 ?
      source.split("#")[0] + (source.indexOf("?") >= 0 ? "&" : "?") + "download=" + encodeURIComponent(name) : source;
    dialog({
      title: "查看图片",
      lightbox: true,
      body: '<div class="simple-image-view"><img src="' + src + '" alt="' + escapeHtml(image.alt) + '">' +
        '<a href="' + escapeHtml(download) + '" class="pill text" download="' + escapeHtml(name) + '">' +
        icon("download", 18) + "下载图片</a></div>",
      actions: [{ label: "关闭", primary: true }]
    });
  }

  function renderBoard(rows, options) {
    options = options || {};
    var board = $("board");
    if (!board) return;
    if (!rows.length) {
      board.innerHTML = '<div class="empty">' + icon("note", 44) + '<h2>' + escapeHtml(options.emptyText || "没有作业") + '</h2>' +
        (!boardHistory && options.canManage ? '<button type="button" class="pill primary" id="empty-create-button">新建作业</button>' : '') + '</div>';
      if ($("empty-create-button")) $("empty-create-button").onclick = function () { editItem(); };
      return;
    }
    var groups = [];
    var index = Object.create(null);
    rows.forEach(function (row) {
      var subject = String(row.subject || "其它").replace(/^\s+|\s+$/g, "") || "其它";
      if (!index[subject]) {
        index[subject] = { subject: subject, items: [] };
        groups.push(index[subject]);
      }
      index[subject].items.push(row);
    });

    board.innerHTML = '<div class="cols">' + groups.map(function (group, position) {
      return '<section class="group" data-order="' + position + '"><h2>' + escapeHtml(group.subject) + "</h2>" +
        group.items.map(function (item) {
          var expired = isRowExpired(item);
          var editable = !!options.canManage && !expired;
          var selected = options.selectedId && String(options.selectedId) === String(item.id);
          var content = contents.richHtml(item);
          var due = item.due_date && item.due_date !== todayString() ?
            '<span class="homework-due">截止 ' + escapeHtml(formatDate(item.due_date)) + '</span>' : "";
          var id = escapeHtml(item.id);
          var tags = (item.tags || []).length ? '<span class="tags">' + item.tags.map(function (tag) {
            return '<span class="tag">' + escapeHtml(tag) + "</span>";
          }).join("") + "</span>" : "";
          var actions = editable ? '<span class="actions">' +
            '<button type="button" class="pill text" data-edit="' + id + '">' + icon("edit", 18) + "修改</button>" +
            '<button type="button" class="pill text" data-delete="' + id + '">' + icon("trash", 18) + "删除</button></span>" : "";
          return '<div class="item' + (expired ? " expired" : "") + (selected ? " selected" : "") +
            (editable ? " clickable" : "") + '" data-id="' + id + '"' + (editable ? ' tabindex="0"' : "") +
            '><div class="simple-rich">' + content + "</div>" + due + tags +
            '<div class="simple-attachments">' + contents.renderAttachments(attachmentGroups[String(item.id)]) +
            "</div>" + actions + "</div>";
        }).join("") + "</section>";
    }).join("") + "</div>";
    layoutColumns();
  }

  // 先用实际列宽测量科目，再把下一组放入最短的一列。只在列数变化时移动节点。
  function layoutColumns() {
    var container = $("board").querySelector(".cols");
    if (!container) return;
    var groups = Array.prototype.slice.call(container.querySelectorAll(".group"));
    var count = Math.max(1, Math.min(groups.length, Math.floor((container.clientWidth - 8) / 358)));
    if (container.querySelectorAll(".col").length === count) return;
    groups.sort(function (a, b) { return a.getAttribute("data-order") - b.getAttribute("data-order"); });
    container.textContent = "";
    var columns = [], heights = [];
    for (var i = 0; i < count; i++) {
      var col = document.createElement("div");
      col.className = "col";
      container.appendChild(col);
      columns.push(col);
      heights.push(0);
    }
    groups.forEach(function (group) { columns[0].appendChild(group); });
    var sizes = groups.map(function (group) { return group.offsetHeight; });
    groups.forEach(function (group, index) {
      var shortest = heights.indexOf(Math.min.apply(null, heights));
      if (shortest) columns[shortest].appendChild(group);
      heights[shortest] += sizes[index] + 36;
    });
  }

  /** 个人中心：发布者额外有管理入口 */
  function bindAccount() {
    var button = $("account-button");
    if (!button) return;
    var closeAccount = null;
    button.onclick = function (event) {
      event.preventDefault();
      if (closeAccount) {
        closeAccount();
        return;
      }
      var current = session();
      var next = boardHistory ? "?next=timemachine" : "";
      var info = current ? '<div class="account-meta"><span>当前账号</span><strong>' + escapeHtml(current.email) +
        '</strong><span class="tag">' + roleLabel(current.role) + '</span></div>' :
        '<div class="guest-actions"><a class="pill primary" href="login' + next + '">登录</a>' +
        '<a class="pill text outlined" href="login' + (next ? next + '&amp;' : '?') + 'mode=register">注册</a></div>';
      var actions = [];
      if (window.hsHolidays) {
        actions.push({
          label: "主题设置",
          onClick: function (close) {
            close();
            dialog({
              title: "主题设置",
              body: '<div class="holiday-settings"><label for="simple-theme-select"><span>节日主题</span>' +
                '<select id="simple-theme-select" data-holiday-preference></select></label>' +
                '<span data-holiday-forced hidden>当前为考试主题</span></div>',
              actions: [{ label: "关闭", primary: true }]
            });
            window.hsHolidays.bindPreference($("simple-theme-select"));
          }
        });
      }
      if (current) actions.push({
        label: "安全中心",
        onClick: function (close) {
          close();
          location.href = pageUrl("security");
        }
      });
      if (isPublisher()) {
        actions.push({
          label: "管理用户",
          onClick: function (close) {
            close();
            manageUsers();
          }
        });
        actions.push({
          label: "节日管理",
          onClick: function (close) {
            close();
            location.href = pageUrl("holidays");
          }
        });
      }
      if (current) actions.push({
        label: "退出登录",
        onClick: function (close) {
          close();
          var current = session();
          forgetSession();
          if (current) authRequest("logout?scope=local", "POST", null, current.accessToken).catch(function () {});
          location.replace(pageUrl("login"));
        }
      });
      button.setAttribute("aria-expanded", "true");
      closeAccount = dialog({
        title: "个人中心", account: true, body: info, actions: actions,
        footer: canEdit() ? '<div id="account-visits"><div>今日访问人数<strong id="account-unique-visitors">—</strong></div>' +
          '<div>今日访问量<strong id="account-total-visits">—</strong></div></div>' : "",
        onClose: function () { closeAccount = null; button.setAttribute("aria-expanded", "false"); }
      });
      paintVisits();
    };
  }

  var visitStats;
  function paintVisits() {
    if (!$("account-visits") || !visitStats || !canEdit()) return;
    $("account-unique-visitors").textContent = visitStats.unique == null ? "—" : visitStats.unique;
    $("account-total-visits").textContent = visitStats.total == null ? "—" : visitStats.total;
  }

  function visits(record) {
    if (!record && (!canEdit() || document.hidden)) return;
    var body = {};
    if (record) {
      var current = session();
      var device = null;
      try {
        var key = "homeworkshower.deviceId.v1";
        device = localStorage.getItem(key);
        if (!device) {
          device = window.crypto && crypto.randomUUID ? crypto.randomUUID() :
            "dev-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 12);
          localStorage.setItem(key, device);
        }
      } catch (error) { /* 存储不可用时仍可按账号统计 */ }
      if (!current && !device) return;
      body = { p_type: current ? "account" : "device", p_key: current ? current.userId : device, p_device: device };
    }
    api(record ? "rpc/record_visit" : "rpc/today_visit_stats", { method: "POST", body: body }).then(function (data) {
      if (!canEdit() || data == null) return;
      visitStats = typeof data === "object" ? data : { unique: data };
      paintVisits();
    }).catch(function () {});
  }

  /** 管理用户（仅发布者）：设/撤管理员、封禁/解封 */
  function manageUsers() {
    dialog({
      title: "管理用户",
      body: '<p class="status" id="users-status" role="status">正在加载…</p><div id="users"></div>',
      actions: [{ label: "关闭", primary: true }]
    });
    var box = $("users");
    var status = $("users-status");

    function paint() {
      return api("rpc/admin_list_users", { method: "POST", body: {} })
        .then(function (users) {
          notice(status, "", false);
          box.innerHTML = (users || []).map(function (user) {
            var locked = user.role === "publisher";
            return '<div class="userrow"><div class="who"><strong>' + escapeHtml(user.email || "（无邮箱）") +
              '</strong><span class="chip">' + roleLabel(user.role) + (user.banned ? " · 已封禁" : "") + "</span></div>" +
              (locked ? "<span>不可修改</span>" : '<div class="dialogactions">' +
                '<button type="button" class="pill text" data-role="' + escapeHtml(user.id) + '" data-next="' + (user.role === "admin" ? "user" : "admin") + '">' +
                (user.role === "admin" ? "移除管理员" : "设为管理员") + "</button>" +
                '<button type="button" class="pill text" data-ban="' + escapeHtml(user.id) + '" data-next="' + (user.banned ? "false" : "true") + '">' +
                (user.banned ? "解封" : "封禁") + "</button></div>") + "</div>";
          }).join("") || "<p>还没有其他用户。</p>";
        }).catch(function (error) { notice(status, "读取用户失败：" + error.message, true); });
    }
    box.onclick = function (event) {
      var button = closest(event.target, "[data-role],[data-ban]", box);
      if (!button || button.disabled) return;
      var asRole = button.getAttribute("data-role");
      var next = button.getAttribute("data-next");
      button.disabled = true;
      var request = asRole
        ? api("rpc/admin_set_role", { method: "POST", body: { p_user_id: asRole, p_role: next } })
        : api("rpc/admin_set_banned", { method: "POST", body: { p_user_id: button.getAttribute("data-ban"), p_banned: next === "true" } });
      request.then(paint).catch(function (error) {
        notice(status, "操作失败：" + error.message, true);
      }).then(function () { button.disabled = false; });
    };
    paint();
  }
  /* ---------------------------------------------------------- 页面：看板 */


  /* ------------------------------------------------------------------
   *  看板共享状态与动作
   *
   *  提到模块作用域的原因：主界面（pageIndex）和时光机（pageTimemachine）现在
   *  共用同一套「点击卡片 → 选中/修改/删除」，时光机也能改未过期的作业。
   *  这几个函数只依赖模块级的 api/renderBoard/message/dialog/config，搬出来是安全的。
   * ------------------------------------------------------------------ */
    var rows = [];
    var selectedId = null;
    var currentDate = "";
    var manage = false;
    var boardHistory = false;
    var loadTicket = 0;
    var attachmentGroups = Object.create(null);

    function exportJson() {
      var subjects = [];
      var index = Object.create(null);
      rows.forEach(function (row) {
        var subject = row.subject || "其它";
        if (!index[subject]) {
          index[subject] = { subject: subject, homeworks: [] };
          subjects.push(index[subject]);
        }
        index[subject].homeworks.push({
          content: row.content,
          contentHtml: contents.sanitizeHtml(row.content_html) || null,
          tags: row.tags || [],
          dueDate: row.due_date,
          expired: isRowExpired(row)
        });
      });
      var blob = new Blob([JSON.stringify({ format: "stickyhomeworks2.homeworks", publishedOn: currentDate, subjects: subjects }, null, 2)], { type: "application/json" });
      var link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = "作业-" + (currentDate || "latest") + ".json";
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.setTimeout(function () { URL.revokeObjectURL(link.href); }, 1000);
    }

    var loaded = false;
    var loading = false;
    var paintedOn = "";

    function paintBoard() {
      if (!loaded) return;
      var editable = rows.filter(function (row) { return !isRowExpired(row); }).length;
      var detail = !manage || !rows.length ? "" : !boardHistory ? " · 点击作业可修改或删除" :
        editable ? " · " + editable + " 条未过期可修改" : " · 这一天的作业都已过期";
      var summary = boardHistory ? formatDate(currentDate) + " · 共 " + rows.length + " 条作业" :
        "共 " + rows.length + " 条待完成作业";
      message(summary + detail, false, "summary");
      renderBoard(rows, { canManage: manage, selectedId: selectedId,
        emptyText: boardHistory ? "这一天没有作业" : "今天没有需要做的作业" });
    }

    // 首页跨发布批次；时光机按发布日读取，即使过期也保留只读卡片。
    function loadBoard(silent) {
      if (boardHistory && (!currentDate || !session())) return Promise.resolve();
      if (silent && (loading || document.hidden || document.querySelector(".backdrop.open"))) return Promise.resolve();
      var today = todayString();
      if (!boardHistory) currentDate = today;
      var ticket = ++loadTicket;
      loading = true;
      if (!silent) message("正在加载…");
      var query = boardHistory ? "&published_on=eq." + encodeURIComponent(currentDate) + "&order=subject.asc,sort_order.asc" :
        ",published_on&expired=eq.false&or=(due_date.is.null,due_date.gte." + today + ")&order=due_date.asc.nullslast,subject.asc,sort_order.asc";
      var request = api("homeworks?select=id,subject,content,content_html,tags,due_date,expired,sort_order" + query);
      return window.hsBoot.limit(request, 15000).then(function (data) {
        if (ticket !== loadTicket) return;
        var next = (data || []).filter(function (row) { return boardHistory || !isRowExpired(row); });
        if (silent && loaded && paintedOn === today && JSON.stringify(next) === JSON.stringify(rows)) return;
        var files = contents.readAttachments(next.map(function (row) { return Number(row.id); }));
        return window.hsBoot.limit(files, 15000).catch(function () { return Object.create(null); }).then(function (groups) {
          if (ticket !== loadTicket || (silent && document.querySelector(".backdrop.open"))) return;
          rows = next;
          attachmentGroups = groups;
          if (!silent || !findRow(selectedId) || isRowExpired(findRow(selectedId))) selectedId = null;
          paintedOn = today;
          loaded = true;
          paintBoard();
        });
      }).catch(function (error) {
        if (ticket !== loadTicket || silent) return;
        message("加载失败：" + error.message, true);
        $("board").innerHTML = '<div class="empty"><button class="pill primary" id="board-retry">重试</button></div>';
        loaded = false;
        $("board-retry").onclick = function () { loadBoard(); };
      }).then(function () { if (ticket === loadTicket) loading = false; });
    }

    function findRow(id) {
      for (var i = 0; i < rows.length; i += 1) if (String(rows[i].id) === String(id)) return rows[i];
      return null;
    }

    function editItem(id) {
      if (!canEdit()) return void message("你的修改权限已被撤销", true);
      var creating = !id;
      var row = creating ? {} : findRow(id);
      if (!row || isRowExpired(row)) return;
      var savedId = id || null;
      var refreshOnClose = false;
      var saving = false;
      var insertingImage = false;
      var rich;
      var attachments;
      dialog({
        title: creating ? "新建作业" : "修改作业",
        wide: true,
        canClose: function () { return !saving && !insertingImage; },
        onClose: function () {
          if (refreshOnClose) loadBoard();
        },
        body: '<label class="field"><span>科目</span><input id="edit-subject" autocomplete="off" value="' + escapeHtml(row.subject || "") + '" /></label>' +
          '<label class="field"><span>期限</span><input type="date" id="edit-due" value="' + escapeHtml(creating ? todayString() : (row.due_date || "")) + '" /></label>' +
          '<label class="field"><span>标签（逗号分隔）</span><input id="edit-tags" autocomplete="off" value="' + escapeHtml((row.tags || []).join(", ")) + '" /></label>' +
          contents.editorMarkup("edit-content") +
          '<fieldset class="simple-attachment-field"><legend>附件（最多 2 个，每个 50 MB）</legend>' +
          '<ul class="simple-attachment-draft"></ul><button type="button" class="pill simple-attachment-add">' +
          icon("add", 18) + '添加附件</button><input type="file" class="simple-attachment-input" hidden>' +
          '<small class="simple-attachment-status" aria-live="polite"></small></fieldset>' +
          '<p id="edit-message" class="status simple-notice" role="status" hidden></p>',
        actions: [
          { label: "取消" },
          {
            label: "保存",
            primary: true,
            onClick: function (close, button) {
              if (saving || insertingImage) return;
              if (!canEdit()) return report("你的修改权限已被撤销。", true);
              var body = rich.read();
              if (!body) return report("内容不能为空。", true);
              var due = $("edit-due").value;
              if (due && !/^\d{4}-\d{2}-\d{2}$/.test(due)) return report("请输入正确的期限日期。", true);
              var subject = $("edit-subject").value.trim() || "其它";
              var tags = $("edit-tags").value.split(/[,，]/).map(function (tag) { return tag.trim(); }).filter(Boolean);
              saving = true;
              button.disabled = true;
              attachments.setLocked(true);
              report("正在保存…", false);
              var written = false;
              var request = savedId ? api("homeworks?id=eq." + savedId, { method: "PATCH", prefer: "return=representation", body: {
                subject: subject, content: body.text, content_html: body.html, tags: tags,
                due_date: due || null, due_time: due ? due + "T00:00:00" : null
              } }) : api("rpc/create_homework", { method: "POST", body: {
                p_subject: subject, p_content: body.text, p_content_html: body.html, p_tags: tags, p_due_date: due || null
              } });
              request.then(function (data) {
                if (savedId && (!data || !data.length)) throw new Error("作业未更新，可能已过期或不再可编辑。");
                if (!savedId) {
                  savedId = Number(data && data.id);
                  if (!savedId) throw new Error("没有收到新作业编号，请关闭后刷新核对。");
                }
                written = true;
                refreshOnClose = true;
                report("作业已保存，正在同步附件…", false);
                return attachments.save(savedId);
              }).then(function () {
                saving = false;
                close();
              }).catch(function (error) {
                saving = false;
                button.disabled = false;
                attachments.setLocked(false);
                report((written ? "作业内容已保存，附件同步失败，可重试：" : "保存失败：") + error.message, true);
              });
            }
          }
        ]
      });
      var root = closest($("edit-content"), ".dialog");
      var saveButton = root.querySelector(".dialogactions .primary");
      var report = function (text, error) { notice(root.querySelector("#edit-message"), text, error); };
      rich = contents.bindEditor(root, row, report, function (value) {
        insertingImage = value;
        saveButton.disabled = value || saving;
      });
      attachments = contents.bindAttachments(root, id);
    }

    function deleteItem(id) {
      if (!canEdit()) return void message("你的修改权限已被撤销", true);
      var row = findRow(id);
      if (!row || isRowExpired(row)) return;
      var deleting = false;
      dialog({
        title: "删除这条作业？",
        body: '<p>删除后无法恢复。只有未过期的作业可以修改或删除。</p><p class="status" role="status" hidden></p>',
        canClose: function () { return !deleting; },
        actions: [
          { label: "取消" },
          {
            label: "删除",
            primary: true,
            onClick: function (close, button, root) {
              if (deleting || !canEdit()) return;
              deleting = button.disabled = true;
              api("homeworks?id=eq." + id, { method: "DELETE", prefer: "return=representation" })
                .then(function (data) {
                  if (!data || !data.length) throw new Error("作业未删除，可能已过期或不再可编辑。");
                  deleting = false;
                  selectedId = null;
                  close();
                  loadBoard();
                }).catch(function (error) {
                  deleting = button.disabled = false;
                  notice(root.querySelector("[role=status]"), "删除失败：" + error.message, true);
                });
            }
          }
        ]
      });
    }

    function requestPermission() {
      dialog({
        title: "仅管理员可修改作业",
        body: "<p>当前身份是「" + (profile ? roleLabel(profile.role) : "未登录") + "」。只有发布者与管理员可以修改作业，而且只能修改未过期的作业。</p>",
        actions: [
          { label: "我知道了" },
          {
            label: "申请管理员",
            primary: true,
            onClick: function (close) {
              close();
              dialog({
                title: "申请作业管理员",
                body: "<p>管理员邮箱：<b>" + escapeHtml(config.adminEmail || "") + "</b></p>" +
                  "<p>点下面的按钮会打开邮件应用，收件人与主题（申请作业管理员）已经填好。</p>",
                actions: [
                  { label: "关闭" },
                  {
                    label: "打开「电子邮件」",
                    primary: true,
                    onClick: function (next) {
                      next();
                      openMailto(
                        config.adminEmail,
                        "申请作业管理员",
                        "你好，我想申请成为作业管理员（可以发布与修改作业）。\n\n" +
                          "我的账号邮箱：" + (((session() || {}).email) || "（未填写）") + "\n\n申请理由："
                      );
                    }
                  }
                ]
              });
            }
          }
        ]
      });
    }

    /** 作业卡片的点击/选中/编辑入口。主界面和时光机共用同一套（时光机现在也能改未过期的作业）。 */
    function bindBoard() {
      var board = $("board");
      board.onclick = function (event) {
        if (closest(event.target, ".simple-attachments", board)) return;
        var image = closest(event.target, ".simple-rich img", board);
        if (image) { event.preventDefault(); return void viewImage(image); }
        if (closest(event.target, "a[href]", board)) return;
        var action = closest(event.target, "[data-edit],[data-delete]", board);
        if (action) return action.hasAttribute("data-edit") ?
          void editItem(action.getAttribute("data-edit")) : void deleteItem(action.getAttribute("data-delete"));
        var node = closest(event.target, ".item[data-id]", board);
        if (!node) return;
        // 已过期的行没有 clickable，点了也不该弹「申请管理员」——先说过期
        if (node.className && node.className.indexOf("expired") >= 0) return void message("已过期的作业不能修改", true);
        if (!manage) return requestPermission();
        var last = board.querySelector(".item.selected");
        if (last && last !== node) last.classList.remove("selected");
        selectedId = selectedId === node.getAttribute("data-id") ? null : node.getAttribute("data-id");
        node.classList.toggle("selected", !!selectedId);
      };
      board.onkeydown = function (event) {
        if (event.target.classList.contains("item") && (event.key === "Enter" || event.key === " ")) {
          event.preventDefault();
          event.target.click();
        }
      };
    }


  /* ---------------------------------------------------------------- 公告栏 */
  //
  // 与完整版共用同一张表与同一套 RPC（list/create/update/delete_announcement），
  // 所以排序（置顶 > 等级 > 最近更新）、过期过滤、内部公告可见性都由后端保证，
  // 这里只负责画出来和提交表单。
  //
  // 控件用原生的：简版的定位就是"老浏览器也能用"，
  // 原生 select / checkbox / date 在这些环境里比任何组件库都可靠。

  var IMPORTANCE_LABELS = { LOW: "低", NORMAL: "普通", MODERATE: "中等", IMPORTANT: "重要" };
  var announcements = [];
  var announcementTicket = 0;

  /** 公告栏容器：插在状态条之前；没有公告就整块 hidden */
  function ensureAnnouncementBar() {
    var existing = document.getElementById("announcement-bar");
    if (existing) return existing;
    var bar = document.createElement("section");
    bar.id = "announcement-bar";
    bar.className = "annbar announcement-bar";
    bar.hidden = true;
    bar.innerHTML = '<h3>' + icon("note", 20) + ' 公告</h3><div id="announcement-list"></div>';
    var status = document.getElementById("status");
    if (status && status.parentNode) status.parentNode.insertBefore(bar, status);
    else document.body.insertBefore(bar, document.body.firstChild);
    return bar;
  }

  function loadAnnouncements() {
    var bar = ensureAnnouncementBar();
    var ticket = ++announcementTicket;
    var request = api("rpc/list_announcements", { method: "POST", body: {} });
    if (window.hsBoot && window.hsBoot.active) request = window.hsBoot.limit(request, 15000);
    return request
      .then(function (rows) {
        if (ticket !== announcementTicket) return;
        announcements = rows || [];
        renderAnnouncements(bar);
        return announcements;
      })
      .catch(function (error) {
        if (ticket !== announcementTicket) return;
        // 公告读失败不该挡住作业
        if (window.console) console.warn("[简版] 读取公告失败：", error.message);
        announcements = [];
        renderAnnouncements(bar);
        return [];
      });
  }

  function renderAnnouncements(bar) {
    var list = document.getElementById("announcement-list");
    if (!list) return;
    if (!announcements.length) {
      bar.hidden = true;
      list.innerHTML = "";
      return;
    }
    bar.hidden = false;
    list.innerHTML = announcements.map(function (item) {
      var content = contents.richHtml(item);
      var level = Object.prototype.hasOwnProperty.call(IMPORTANCE_LABELS, item.importance) ? item.importance : "NORMAL";
      var tags = [];
      if (item.pinned) tags.push('<span class="anntag pin">置顶</span>');
      tags.push('<span class="anntag lv-' + level + '">' + IMPORTANCE_LABELS[level] + "</span>");
      if (item.internal) tags.push('<span class="anntag internal">内部</span>');
      if (!item.admin_only_edit) tags.push('<span class="anntag">仅发布者可改</span>');
      var expiry = item.never_expires ? "长期有效"
        : item.expires_on ? "截止 " + String(item.expires_on).replace(/-/g, "/") : "";
      var author = item.author_role ? roleLabel(item.author_role) + "发布" : "";
      return '<div class="annitem lv-' + level + (item.pinned ? " pinned" : "") +
        (item.can_edit ? " clickable" : "") + '" data-ann-id="' + escapeHtml(item.id) + '" tabindex="0">' +
        '<div class="anntext simple-rich">' + content + "</div>" +
        '<div class="annmeta">' + tags.join("") +
        (expiry ? "<span>" + escapeHtml(expiry) + "</span>" : "") +
        (author ? "<span>· " + escapeHtml(author) + "</span>" : "") +
        "</div></div>";
    }).join("");
  }

  function isStrictPublisher() {
    return !!(profile && profile.role === "publisher");
  }

  /** 公告编辑框：新建与修改共用，字段按角色增减 */
  function openAnnouncementDialog(id) {
    if (!canEdit()) return void message("只有发布者和管理员可以发布公告", true);
    var editing = null;
    if (id) {
      for (var i = 0; i < announcements.length; i += 1) {
        if (String(announcements[i].id) === String(id)) { editing = announcements[i]; break; }
      }
      if (!editing) return;
      if (!editing.can_edit) return void message("这条公告只有发布者可改", true);
    }

    var allowCritical = isStrictPublisher() || (editing && editing.importance === "IMPORTANT");
    var levels = ["LOW", "NORMAL", "MODERATE", "IMPORTANT"].map(function (value) {
      var disabled = value === "IMPORTANT" && !allowCritical ? " disabled" : "";
      var 选中 = editing && editing.importance === value ? " selected" : (!editing && value === "NORMAL" ? " selected" : "");
      return '<option value="' + value + '"' + disabled + 选中 + ">" + IMPORTANCE_LABELS[value] + "</option>";
    }).join("");

    var body = '<div class="anndlg">' +
      '<label class="field"><span>重要等级</span><select id="ann-importance">' + levels + "</select></label>" +
      (allowCritical ? "" : '<p class="status" style="margin:0 0 10px">只有发布者可以把公告设为「重要」。</p>') +
      '<div class="annswitches">' +
      '<label class="switchitem"><input type="checkbox" class="sw" id="ann-pinned"' + (editing && editing.pinned ? " checked" : "") + ' /><span>置顶</span></label>' +
      (isStrictPublisher()
        ? '<label class="switchitem"><input type="checkbox" class="sw" id="ann-admin-edit"' + (!editing || editing.admin_only_edit ? " checked" : "") + ' /><span>管理员可修改</span></label>'
        : "") +
      '<label class="switchitem"><input type="checkbox" class="sw" id="ann-internal"' + (editing && editing.internal ? " checked" : "") + ' /><span>内部（仅管理员与发布者可见）</span></label>' +
      '<label class="switchitem"><input type="checkbox" class="sw" id="ann-never"' + (editing && editing.never_expires ? " checked" : "") + ' /><span>永不过期</span></label>' +
      "</div>" +
      '<div class="anndateslot" id="ann-dateslot"><label class="field"><span>截止日期</span><input type="date" id="ann-expiry" value="' +
      (editing && editing.expires_on ? escapeHtml(String(editing.expires_on).slice(0, 10)) : "") + '" /></label></div>' +
      contents.editorMarkup("ann-content") + '</div><p id="ann-message" class="status simple-notice" role="status" hidden></p>';

    var saving = false;
    var insertingImage = false;
    var rich;
    var actions = [{ label: "取消" }];
    if (editing) {
      actions.push({
        label: "删除",
        onClick: function (close) {
          if (saving || insertingImage) return;
          close();
          dialog({
            title: "删除这条公告？",
            body: "<p>删除后不再显示，且无法恢复。</p>",
            actions: [
              { label: "取消" },
              {
                label: "删除",
                primary: true,
                onClick: function (close2) {
                  if (!canEdit()) return;
                  close2();
                  api("rpc/delete_announcement", { method: "POST", body: { p_id: Number(editing.id) } })
                    .then(function () { message("公告已删除", false); loadAnnouncements(); })
                    .catch(function (error) { message("删除失败：" + error.message, true); });
                }
              }
            ]
          });
        }
      });
    }
    actions.push({
      label: "保存",
      primary: true,
      onClick: function (close, button) {
        if (saving || insertingImage) return;
        if (!canEdit()) return report("你的修改权限已被撤销。", true);
        var value = rich.read();
        if (!value) return report("公告内容不能为空。", true);

        var never = document.getElementById("ann-never").checked;
        var expiry = document.getElementById("ann-expiry").value;
        if (!never && !/^\d{4}-\d{2}-\d{2}$/.test(expiry)) return report("请填写截止日期，或勾选「永不过期」。", true);

        var adminFlag = document.getElementById("ann-admin-edit");
        var payload = {
          p_content: value.text,
          p_content_html: value.html,
          p_importance: document.getElementById("ann-importance").value,
          p_pinned: document.getElementById("ann-pinned").checked,
          p_admin_only_edit: adminFlag ? adminFlag.checked : !editing || editing.admin_only_edit,
          p_internal: document.getElementById("ann-internal").checked,
          p_never_expires: never,
          p_expires_on: never ? null : expiry
        };
        var rpc = editing ? "rpc/update_announcement" : "rpc/create_announcement";
        if (editing) payload.p_id = Number(editing.id);

        saving = button.disabled = true;
        report("正在保存…", false);
        api(rpc, { method: "POST", body: payload })
          .then(function () {
            saving = false;
            close();
            message(editing ? "公告已更新" : "公告已发布", false);
            loadAnnouncements();
          })
          .catch(function (error) {
            saving = button.disabled = false;
            report("保存失败：" + error.message, true);
          });
      }
    });

    dialog({ title: editing ? "修改公告" : "新建公告", wide: true, body: body, actions: actions,
      canClose: function () { return !saving && !insertingImage; } });
    var root = closest($("ann-content"), ".dialog");
    var saveButton = root.querySelector(".dialogactions .primary");
    function report(text, error) { notice(root.querySelector("#ann-message"), text, error); }
    rich = contents.bindEditor(root, editing, report, function (value) {
      insertingImage = value;
      saveButton.disabled = value || saving;
    });
    // 勾了「永不过期」就把截止日期平滑收起（不是简单地 disabled/隐藏）
    var neverBox = document.getElementById("ann-never");
    var dateSlot = document.getElementById("ann-dateslot");
    if (neverBox && dateSlot) {
      // 首次按当前状态直接定位，别让人看到"先展开再收起"
      dateSlot.className = "anndateslot noanim" + (neverBox.checked ? " collapsed" : "");
      void dateSlot.offsetHeight;
      dateSlot.className = "anndateslot" + (neverBox.checked ? " collapsed" : "");
      neverBox.onchange = function () {
        if (neverBox.checked) dateSlot.className = "anndateslot collapsed";
        else dateSlot.className = "anndateslot";
      };
    }
  }

  /** 公告点击/新建入口的绑定，主界面与时光机共用 */
  /**
   * 只读查看公告（简版）。
   * 公告是公开内容，未登录也该能看 —— 原来这里会弹"登录后可以查看公告"，
   * 而内容其实就显示在页面上，那句提示自相矛盾。
   * 注意「仅发布者可改」只限制编辑，不影响可见性。
   */
  function viewAnnouncement(item) {
    var content = contents.richHtml(item);
    var tags = [];
    if (item.pinned) tags.push("置顶");
    tags.push(IMPORTANCE_LABELS[item.importance] || item.importance);
    if (item.internal) tags.push("内部");
    if (!item.admin_only_edit) tags.push("仅发布者可改");
    if (item.never_expires) tags.push("长期有效");
    else if (item.expires_on) tags.push("截止 " + String(item.expires_on).replace(/-/g, "/"));
    if (item.author_role) tags.push(roleLabel(item.author_role) + "发布");

    dialog({
      title: "公告",
      body: '<div class="anntext simple-rich" id="ann-view-content">' + content + "</div>" +
        '<p class="annmeta" style="margin-top:10px">' + escapeHtml(tags.join(" · ")) + "</p>",
      actions: [{ label: "关闭", primary: true }]
    });
    $("ann-view-content").onclick = function (event) {
      var image = closest(event.target, "img", this);
      if (image) { event.preventDefault(); viewImage(image); }
    };
  }

  function bindAnnouncementBar() {
    var bar = ensureAnnouncementBar();
    bar.onclick = function (event) {
      var image = closest(event.target, ".anntext img", bar);
      if (image) { event.preventDefault(); return void viewImage(image); }
      if (closest(event.target, "a[href]", bar)) return;
      var row = closest(event.target, "[data-ann-id]", bar);
      if (!row) return;
      var id = row.getAttribute("data-ann-id");
      var item = null;
      for (var i = 0; i < announcements.length; i += 1) {
        if (String(announcements[i].id) === String(id)) { item = announcements[i]; break; }
      }
      if (!item) return;
      // 有编辑权限才进编辑框，否则进只读详情（未登录也能看）
      if (item.can_edit && canEdit()) openAnnouncementDialog(item.id);
      else viewAnnouncement(item);
    };
    bar.onkeydown = function (event) {
      if (event.target.hasAttribute("data-ann-id") && (event.key === "Enter" || event.key === " ")) {
        event.preventDefault();
        event.target.click();
      }
    };
  }

  function watchBoard() {
    var userId = (session() || {}).userId;
    var role = profile && profile.role;
    var checkedAt = Date.now();
    var checking = false;
    function syncPermissions() {
      if (checking || document.hidden) return;
      checkedAt = Date.now();
      checking = true;
      refreshProfile().then(function () {
        checking = false;
        if ((session() || {}).userId !== userId) return redirectPage(location.href);
        if (profile && profile.banned) return redirectPage("../ban");
        if (profile && profile.deleted_at) return redirectPage("../deleted");
        if (role === (profile && profile.role)) return;
        role = profile && profile.role;
        manage = canEdit();
        selectedId = null;
        visitStats = null;
        // 降权时立即撤下旧菜单和内部公告，不等下一次请求完成。
        Array.prototype.forEach.call(document.querySelectorAll(".backdrop.open"), function (node) { node.closeDialog(); });
        announcements = [];
        renderAnnouncements(ensureAnnouncementBar());
        loadAnnouncements();
        if (!boardHistory) fab();
        paintBoard();
        visits(false);
      });
    }
    function checkOnInteraction() {
      if (Date.now() - checkedAt > 10000) syncPermissions();
    }
    document.addEventListener("pointerdown", checkOnInteraction);
    document.addEventListener("keydown", checkOnInteraction);
    document.addEventListener("visibilitychange", syncPermissions);
    window.addEventListener("focus", syncPermissions);
    window.addEventListener("pageshow", function (event) { if (event.persisted) syncPermissions(); });
    window.addEventListener("storage", function (event) { if (event.key === STORAGE_KEY || !event.key) syncPermissions(); });
    window.setInterval(syncPermissions, 30000);
    window.setInterval(function () { loadBoard(true); }, 12000);
    window.setInterval(function () { visits(false); }, 10000);
    visits(!window.hsBoot.internalNavigation);
    if (window.ResizeObserver) new ResizeObserver(layoutColumns).observe($("board"));
    else window.addEventListener("resize", layoutColumns);
    function dismissMenu(event) {
      if (!$("fab-menu") || closest(event.target, ".fab,.fabmenu")) return;
      $("fab-menu").classList.remove("open");
      $("fab").setAttribute("aria-expanded", "false");
    }
    document.addEventListener("click", dismissMenu);
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && $("fab-menu") && $("fab-menu").classList.contains("open")) {
        $("fab").click();
        $("fab").focus();
      }
    });
  }

  function pageBoard(historyMode) {
    boardHistory = historyMode;
    manage = canEdit();
    var title = config.siteName || "作业";
    topbar(historyMode ? { title: title + " · 时光机", datePicker: true, back: "./", hideStatus: true } :
      { title: title, showTimemachine: true });
    bindAccount();
    var current = session();
    if (!current && !historyMode) {
      var banner = document.createElement("div");
      banner.className = "banner";
      banner.id = "login-banner";
      banner.innerHTML = "<span>还没有登录：登录后可以用时光机查看以前的作业，也才能发布或修改（仅限未过期的作业）。</span>" +
        '<a class="pill primary" href="login">登录 / 注册</a>';
      $("status").parentNode.insertBefore(banner, $("status"));
    }
    bindImageFallbacks();
    bindAnnouncementBar();
    var announcementsReady = loadAnnouncements();
    if (current && !profile) {
      message("读取账号身份失败，请重试。", true);
      $("board").innerHTML = '<div class="empty"><button class="pill primary" id="retry-profile">重试</button></div>';
      $("retry-profile").onclick = function () { location.reload(); };
      return announcementsReady;
    }
    if (historyMode && !current) {
      $("date-picker").disabled = true;
      message("");
      $("board").innerHTML = '<div class="empty">' + icon("block", 44) + '<h2>时光机需要登录后使用</h2>' +
        '<a class="pill primary" href="login?next=timemachine">去登录</a></div>';
      return announcementsReady;
    }
    watchBoard();
    bindBoard();
    if (!historyMode) {
      fab();
      return Promise.all([announcementsReady, loadBoard()]);
    }

    var picker = $("date-picker");
    picker.parentNode.onclick = function (event) {
      if (event.target === picker) return;
      try {
        if (typeof picker.showPicker === "function") picker.showPicker();
        else picker.focus();
      } catch (error) { picker.focus(); }
    };
    function chooseDate() {
      var date = picker.value;
      if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) return message("请选择有效日期。", true);
      history.replaceState(history.state, "", location.pathname + (date ? "?date=" + date : ""));
      if (window.hsHolidays) window.hsHolidays.setBoardDate(date);
      currentDate = date;
      loadTicket++;
      selectedId = null;
      loaded = loading = false;
      rows = [];
      $("board").textContent = "";
      if (date) return loadBoard();
      message("");
      $("board").innerHTML = '<div class="empty">' + icon("calendar", 44) + '<h2>请选择一个日期</h2></div>';
    }
    picker.onchange = chooseDate;
    picker.value = new URLSearchParams(location.search).get("date") || "";
    return Promise.all([announcementsReady, chooseDate()]);
  }

  /* -------------------------------------------------- 页面：登录注册 */

  function authCard() {
    var main = document.createElement("main");
    main.className = "auth";
    var card = document.createElement("section");
    card.className = "card";
    main.appendChild(card);
    document.body.appendChild(main);
    return card;
  }

  function pageLogin() {
    var params = new URLSearchParams(location.search);
    var next = params.get("next") || "";
    var destination = /^(timemachine|publish|security|holidays)(\?[^#]*)?$/.test(next) ? next : "./";
    if (session()) return redirectPage(destination);
    window.addEventListener("storage", function (event) {
      if (event.key === STORAGE_KEY && session()) redirectPage(destination);
    });
    var mode;
    var card = authCard();
    card.innerHTML = '<div class="auth-back"><a class="pill text" href="./">' + icon("back", 18) + '返回</a></div>' +
      '<div class="edition-title"><h1>作业</h1>' + editionControls + '</div><p class="hint">登录后即可查看每天的作业。账号使用邮箱注册，注册后需要点开验证邮件完成验证。</p>' +
      '<div class="tabs" role="tablist" aria-label="登录或注册"><button role="tab" id="tab-login">登录</button>' +
      '<button role="tab" id="tab-register">注册</button></div>' +
      '<p class="status" id="status" role="status" hidden></p><form id="login-form" novalidate>' +
      '<label class="field"><span>邮箱</span><input id="email" type="email" autocomplete="email" required /></label>' +
      '<label class="field"><span>密码</span><input id="password" type="password" autocomplete="current-password" required /></label>' +
      '<label class="field" id="confirm-row" hidden><span>确认密码</span><input id="confirm" type="password" autocomplete="new-password" /></label>' +
      '<div class="auth-captcha" id="login-captcha"></div>' +
      '<div class="actions-block"><button type="submit" class="pill primary" id="submit" disabled>登录</button></div></form>' +
      '<button type="button" class="pill text" id="resend-signup" hidden>重发验证邮件</button>';
    if (document.referrer.indexOf(location.origin + "/") === 0 && history.length > 1 && !next) {
      card.querySelector(".auth-back a").onclick = function (event) { event.preventDefault(); history.back(); };
    }

    var captcha = window.hsTurnstile();
    var validate = window.hsAuthFields($("email"), $("password"), $("confirm"));
    captcha.mount($("login-captcha"), [$("submit"), $("resend-signup")]);
    function setMode(next) {
      if (mode === next) return;
      mode = next;
      var registering = next === "register";
      $("confirm-row").hidden = !registering;
      validate(false);
      $("password").setAttribute("autocomplete", registering ? "new-password" : "current-password");
      $("submit").textContent = registering ? "注册并发送验证邮件" : "登录";
      $("tab-login").className = "pill" + (registering ? "" : " primary");
      $("tab-register").className = "pill" + (registering ? " primary" : "");
      [$("tab-login"), $("tab-register")].forEach(function (tab) {
        var active = tab.id === "tab-" + mode;
        tab.setAttribute("aria-selected", String(active));
        tab.tabIndex = active ? 0 : -1;
      });
      message("");
    }
    $("tab-login").onclick = function () { setMode("login"); };
    $("tab-register").onclick = function () { setMode("register"); };
    card.querySelector(".tabs").onkeydown = function (event) {
      if (!/^(ArrowLeft|ArrowRight|Home|End)$/.test(event.key)) return;
      event.preventDefault();
      setMode(event.key === "Home" || event.key === "ArrowLeft" ? "login" : "register");
      $("tab-" + mode).focus();
    };
    setMode(params.get("mode") === "register" ? "register" : "login");

    function verifyDialog(email) {
      var close = dialog({
        title: "请先验证邮箱",
        body: '<p>请打开 ' + escapeHtml(email) + ' 收到的验证链接，再回来登录。</p>' +
          '<p class="status" id="verify-message" hidden role="status"></p><div class="auth-captcha" id="verify-captcha"></div>' +
          '<button class="pill primary" id="verify-resend" disabled>重发验证邮件</button>',
        actions: [{ label: "关闭" }],
        onClose: function () { captcha.mount($("login-captcha"), [$("submit"), $("resend-signup")]); }
      });
      var resend = $("verify-resend");
      captcha.mount($("verify-captcha"), [resend]);
      resend.onclick = function () {
        captcha.run(function (token) {
          return resendSignup(email, token).then(function () { close(); message("验证邮件已重发，请查收。"); });
        }, function (error) { notice($("verify-message"), "发送失败：" + error.message, true); });
      };
    }
    $("login-form").onsubmit = function (event) {
      event.preventDefault();
      if ($("submit").disabled || !validate(true)) return;
      var email = $("email").value.trim();
      var password = $("password").value;
      var registering = mode === "register";
      message(registering ? "正在提交…" : "正在登录…");
      $("status").hidden = false;
      captcha.run(function (captchaToken) {
        if (registering) return verifiedAuth("signup", { email: email, password: password }, captchaToken, emailLink("auth.html"))
          .then(function (data) {
            if (data && data.access_token) {
              saveSession(data);
              location.replace(destination);
            } else {
              message("验证邮件已发送，请打开邮箱里的链接。");
              $("resend-signup").hidden = false;
            }
          });
        return login(email, password, captchaToken).then(function () {
          location.replace(profile && profile.banned ? "../ban" : destination);
        });
      }, function (error) {
        if (!registering && (error.code === "email_not_confirmed" || /not confirmed/i.test(error.message))) {
          message("");
          return verifyDialog(email);
        }
        if (registering && /already registered/i.test(error.message)) {
          $("resend-signup").hidden = false;
          return message("这个邮箱已经注册过了，直接登录即可；没收到验证邮件可以重发。", true);
        }
        message(/invalid login credentials/i.test(error.message) ? "邮箱或密码不正确；如果刚注册，请先完成邮箱验证。" :
          (registering ? "注册" : "登录") + "失败：" + error.message, true);
      });
    };
    $("resend-signup").onclick = function () {
      if (!validate.email(true)) return $("email").focus();
      captcha.run(function (captchaToken) {
        return resendSignup($("email").value.trim(), captchaToken).then(function () { message("验证邮件已重发，请查收。"); });
      }, function (error) { message("发送失败：" + error.message, true); });
    };
  }

  /* ---------------------------------------------------- 页面：发布作业 */

  function pagePublish() {
    topbar({ title: "发布作业", hideAccount: true, hideStatus: true, backLink: "./", backLabel: "返回看板" });
    var card = document.createElement("div");
    card.className = "card publish";
    card.innerHTML = '<p class="status" id="status" role="status">正在检查权限…</p><form id="form" hidden>' +
      '<label class="field"><span>归属日期（只能是今天）</span><input id="date" readonly /></label>' +
      '<label class="field"><span>粘贴 JSON</span><textarea id="json" required></textarea></label>' +
      '<div class="file-picker"><button class="pill" type="button" id="pick-file">' + icon("upload", 18) + '选择 JSON 文件</button>' +
      '<span class="hint" id="file-name">也可将文件拖到页面中</span><input id="file" type="file" accept="application/json,.json" hidden></div>' +
      '<p class="status" id="publish-preview" role="status" hidden></p>' +
      '<div class="dialogactions"><button type="submit" class="pill primary" id="submit">发布到这一天</button></div></form>';
    document.body.appendChild(card);
    $("date").value = todayString();

    if (!session()) return redirectPage(pageUrl("login?next=publish"));
    if (!profile) {
      message("暂时无法确认你的身份，请刷新重试。", true);
      return;
    }
    if (!isPublisher()) return redirectPage("../404");
    message("同一天重复发布会覆盖当天记录。");
    $("form").hidden = false;

    function parse() {
      var payload = JSON.parse($("json").value);
      if (!payload || !Array.isArray(payload.subjects) || payload.subjects.some(function (group) {
        return !group || !Array.isArray(group.homeworks) || group.homeworks.some(function (row) { return !row || typeof row !== "object"; });
      })) throw new Error("JSON 必须包含科目及对应的作业数组。");
      return payload;
    }

    function preview() {
      var output = $("publish-preview");
      if (!$("json").value.trim()) return notice(output, "", false);
      try {
        var total = 0;
        var lines = parse().subjects.map(function (group) {
          total += group.homeworks.length;
          return (group.subject || "其它") + "：" + group.homeworks.length + " 条";
        });
        notice(output, "共 " + total + " 条作业 / " + lines.length + " 个科目" +
          (lines.length ? "：" + lines.join("、") : ""), false);
      } catch (error) { notice(output, "JSON 无法导入：" + error.message, true); }
    }

    var fileGeneration = 0;
    function loadJsonFile(file) {
      if (!file || publishing) return;
      var generation = ++fileGeneration;
      var reader = new FileReader();
      $("file-name").textContent = "正在读取文件…";
      $("submit").disabled = true;
      reader.onloadend = function () {
        if (generation !== fileGeneration) return;
        $("submit").disabled = false;
        if (reader.error) {
          $("file-name").textContent = "读取失败，请重新选择";
          return;
        }
        $("file-name").textContent = file.name;
        $("json").value = String(reader.result || "");
        preview();
      };
      reader.readAsText(file, "utf-8");
    }
    $("pick-file").onclick = function () { $("file").click(); };
    $("file").onchange = function () {
      loadJsonFile(this.files && this.files[0]);
      this.value = "";
    };

    var overlay = document.createElement("div");
    overlay.className = "publish-drop-overlay";
    overlay.id = "simple-publish-drop-overlay";
    overlay.hidden = true;
    overlay.setAttribute("aria-hidden", "true");
    overlay.innerHTML = '<div class="publish-drop-overlay__card">' +
      '<svg class="publish-drop-overlay__icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
        '<path fill="currentColor" d="M9 16h6v-6h4l-7-7-7 7h4Zm-4 2h14v2H5Z" />' +
      '</svg>' +
      '<strong class="publish-drop-overlay__title">松开以添加</strong>' +
      '<span class="publish-drop-overlay__hint">JSON 文件</span>' +
    '</div>';
    document.body.appendChild(overlay);

    var dragDepth = 0;
    function hasFiles(event) {
      var transfer = event.dataTransfer;
      if (!transfer) return false;
      if (transfer.files && transfer.files.length) return true;
      var items = transfer.items;
      if (items) {
        for (var index = 0; index < items.length; index += 1) {
          if (items[index].kind === "file") return true;
        }
      }
      var types = transfer.types;
      if (types) {
        for (var typeIndex = 0; typeIndex < types.length; typeIndex += 1) {
          if (String(types[typeIndex]).toLowerCase() === "files") return true;
        }
      }
      return false;
    }
    function setDropOverlayVisible(visible) {
      overlay.hidden = !visible;
      overlay.setAttribute("aria-hidden", String(!visible));
    }
    function clearDragState() {
      dragDepth = 0;
      setDropOverlayVisible(false);
    }
    document.addEventListener("dragenter", function (event) {
      if (!hasFiles(event)) return;
      event.preventDefault();
      dragDepth += 1;
      setDropOverlayVisible(true);
    });
    document.addEventListener("dragover", function (event) {
      if (!hasFiles(event)) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
      if (overlay.hidden) {
        dragDepth = Math.max(dragDepth, 1);
        setDropOverlayVisible(true);
      }
    });
    document.addEventListener("dragleave", function (event) {
      if (overlay.hidden) return;
      if (!event.relatedTarget) return void clearDragState();
      dragDepth = Math.max(0, dragDepth - 1);
      if (!dragDepth) setDropOverlayVisible(false);
    });
    document.addEventListener("drop", function (event) {
      if (!hasFiles(event)) return;
      event.preventDefault();
      clearDragState();
      loadJsonFile(event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0]);
    });

    var publishing = false;
    $("json").oninput = function () {
      fileGeneration++;
      $("file-name").textContent = "也可将文件拖到页面中";
      $("submit").disabled = publishing;
      preview();
    };
    $("form").onsubmit = function (event) {
      event.preventDefault();
      var submit = $("submit");
      if (submit.disabled || !isPublisher()) return;
      var payload;
      try {
        payload = parse();
        payload.subjects.forEach(function (group) {
          group.homeworks.forEach(function (row) {
            if (row.contentHtml) row.contentHtml = contents.sanitizeHtml(row.contentHtml) || null;
          });
        });
      } catch (error) {
        return void message("JSON 解析失败：" + error.message, true);
      }
      var date = $("date").value;
      publishing = submit.disabled = true;
      message("正在发布…");
      api("rpc/publish_homeworks", { method: "POST", body: { p_payload: payload, p_published_on: date } })
        .then(function (data) {
          var pruned = data.pruned || {};
          return contents.purgeImages((data.imagePurgeDates || []).concat(pruned.removedDates || [])).then(function (cleaned) {
            message("发布成功：" + date + " 共 " + (data.homeworkCount || 0) + " 条作业 / " +
              (data.subjectCount || 0) + " 个科目（批号 " + data.batchId + "）。" +
              (pruned.removedDays ? " 已删除最旧的 " + pruned.removedDays + " 天记录。" : "") +
              (cleaned ? " 同时清理了 " + cleaned + " 张过期图片。" : "") +
              (data.imageUsage ? " 图片占用 " + Math.round((data.imageUsage.totalBytes || 0) / 1048576) + " MB / 900 MB。" : ""));
          });
        })
        .catch(function (error) { message("发布失败：" + error.message, true); }).then(function () { publishing = submit.disabled = false; });
    };
  }

  /* ---------------------------------------------------- 页面：安全中心 */

  function pageSecurity(verified) {
    topbar({ title: "安全中心", hideStatus: true, hideAccount: true, backLink: "./", backLabel: "返回看板" });
    var current = session();
    if (!current) return redirectPage(pageUrl("login?next=security"));

    var main = document.createElement("main");
    main.className = "security";
    document.body.appendChild(main);
    var verification = document.createElement("div");
    verification.id = "security-captcha";
    verification.className = "auth-captcha";
    main.appendChild(verification);
    main.insertAdjacentHTML("beforeend", '<p class="status" id="status">当前账号：<strong id="account-email">' +
      escapeHtml(current.email) + '</strong></p>');
    var cards = document.createElement("div");
    cards.className = "security-cards";
    main.appendChild(cards);

    var emailCard = document.createElement("div");
    emailCard.className = "card";
    emailCard.innerHTML = "<h2>更改邮箱</h2>" +
      '<p class="hint">先验证当前邮箱，再向新邮箱发送确认邮件。点击邮件中的链接后更改才会生效，在此之前当前邮箱仍然可用。</p>' +
      '<p class="status" id="email-status" role="status" hidden></p>' +
      '<label class="field"><span>当前邮箱</span><input readonly value="' + escapeHtml(current.email) + '" /></label>' +
      '<div class="dialogactions"><button class="pill primary" id="verify-old-email">向当前邮箱发送验证邮件</button></div>' +
      '<div id="email-new" hidden><label class="field"><span>新邮箱</span><input id="new-email" type="email" autocomplete="off" required /></label>' +
      '<div class="dialogactions"><button class="pill primary" id="do-email">发送验证邮件到新邮箱</button>' +
      '<button class="pill text" id="resend-email" hidden>重发验证邮件</button></div></div>' +
      '<div class="dialogactions"><button class="pill text" id="appeal">旧邮箱不可用，去申诉</button></div>';
    cards.appendChild(emailCard);

    var passwordCard = document.createElement("div");
    passwordCard.className = "card";
    passwordCard.innerHTML = "<h2>更改密码</h2>" +
      '<p class="hint">提交后会向当前邮箱发送数字验证码。输入验证码即可设置新密码。</p>' +
      '<p class="status" id="password-status" role="status" hidden></p>' +
      '<label class="field"><span>新密码（至少 8 位）</span><input id="new-password" type="password" autocomplete="new-password" /></label>' +
      '<label class="field"><span>确认新密码</span><input id="confirm-password" type="password" autocomplete="new-password" /></label>' +
      '<div class="dialogactions"><button class="pill primary" id="do-password">向当前邮箱发送验证码</button></div>' +
      codeStep("password", "验证并设置新密码");
    cards.appendChild(passwordCard);

    var PHRASE = "我确认注销账号，并允许服务器将我的账号数据继续存放60天";
    var block = document.createElement("div");
    block.className = "card";
    block.innerHTML = "<h2>注销账号</h2>" +
      '<p class="hint">注销需要先完成邮箱验证，再手动输入确认短语。提交后你会从所有设备退出登录，账号将在 3 天后进入已注销状态。</p>' +
      '<p class="status" id="deletion-status" role="status" hidden></p>' +
      '<div class="dialogactions"><button class="pill primary" id="ask-deletion">申请注销，先验证邮箱</button></div>' +
      codeStep("deletion", "验证并继续") +
      '<div id="deletion-confirm" hidden><p>邮箱已验证。请把下面这句话原样输入：</p>' +
      '<p class="status" id="deletion-phrase">' + PHRASE + "</p>" +
      '<label class="field"><span>在此输入上面那句话</span><input id="deletion-input" /></label>' +
      '<div class="dialogactions"><button class="pill text" id="undo-deletion">取消</button>' +
      '<button class="pill primary" id="do-deletion">确认注销</button></div></div>';
    cards.appendChild(block);

    var captcha = window.hsTurnstile();
    captcha.mount(verification, ["verify-old-email", "do-email", "resend-email",
      "do-password", "password-code-submit", "ask-deletion", "deletion-code-submit", "do-deletion"].map($));

    function codeStep(id, label) {
      return '<div id="' + id + '-code-box" hidden><label class="field"><span>邮箱验证码</span><input id="' + id +
        '-code" inputmode="numeric" autocomplete="one-time-code" /></label><div class="dialogactions"><button class="pill primary" id="' +
        id + '-code-submit">' + label + "</button></div></div>";
    }
    function show(step, text, isError) {
      notice($(step + "-status"), text, isError);
    }
    function sendCode(step) {
      show(step, "正在发送验证码…");
      return captcha.run(function (captchaToken) {
        var target = step === "deletion" ? "security.html?deletion=confirm" : "security.html";
        return verifiedAuth("recover", { email: current.email }, captchaToken, emailLink(target)).then(function () {
          $(step + "-code-box").hidden = false;
          $(step + "-code").value = "";
          $(step + "-code").focus();
          show(step, "验证码已发送到 " + current.email + "。");
        });
      }, function (error) { show(step, "发送失败：" + error.message, true); });
    }
    function verifyCode(step, then) {
      var token = $(step + "-code").value.trim();
      if (!/^\d{6,8}$/.test(token)) return show(step, "请输入邮件里的数字验证码。", true);
      show(step, "正在验证…");
      return captcha.run(function (captchaToken) {
        return verifiedAuth("verify", { type: "recovery", email: current.email, token: token }, captchaToken).then(function (data) {
          if (!data || !data.access_token || !data.user || data.user.id !== current.userId) {
            throw new Error("验证码未返回当前账号的有效会话。");
          }
          saveSession(data);
          $(step + "-code-box").hidden = true;
          $(step + "-code").value = "";
          return then(data.access_token);
        });
      }, function (error) { show(step, "操作失败：" + error.message, true); });
    }

    var params = new URLSearchParams(location.search);
    // 只有在邮件回调刚刚取得有效会话时才进入下一步，不以查询参数作为验证凭据。
    var verifiedEmail = verified === "magiclink" && params.get("emailchange") === "old";
    var pendingEmail = "";
    $("verify-old-email").onclick = function () {
      show("email", "正在发送验证邮件…");
      captcha.run(function (captchaToken) {
        return verifiedAuth("otp", { email: current.email, create_user: false }, captchaToken,
          emailLink("security.html?emailchange=old")).then(function () {
          show("email", "验证邮件已发送到 " + current.email + "，请点开邮件里的链接。");
        });
      }, function (error) { show("email", "发送失败：" + error.message, true); });
    };
    if (verifiedEmail) {
      $("verify-old-email").hidden = true;
      $("email-new").hidden = false;
      show("email", "当前邮箱已验证，请填写新邮箱。");
      history.replaceState(null, "", location.pathname);
    }
    function changeEmail(address) {
      if (!verifiedEmail || !address) return;
      if (address.toLowerCase() === current.email.toLowerCase()) return show("email", "新邮箱和当前邮箱相同。", true);
      show("email", "正在发送验证邮件…");
      captcha.run(function () {
        return accessSession().then(function (active) {
          if (!active || active.userId !== current.userId) throw new Error("请重新登录。");
          return authRequest("user", "PUT", { email: address }, active.accessToken, emailLink("auth.html"));
        }).then(function () {
          pendingEmail = address;
          $("resend-email").hidden = false;
          show("email", "确认邮件已发送到 " + address + "。请按邮件提示完成验证。");
        });
      }, function (error) { show("email", "发送失败：" + error.message, true); });
    }
    $("do-email").onclick = function () {
      if (!$("new-email").checkValidity()) return show("email", "请输入有效的新邮箱地址。", true);
      changeEmail($("new-email").value.trim());
    };
    $("resend-email").onclick = function () { changeEmail(pendingEmail); };
    $("appeal").onclick = appealDialog;

    var pendingPassword = "";
    $("do-password").onclick = function () {
      var next = $("new-password").value;
      if (next.length < 8) return show("password", "密码至少 8 位。", true);
      if (next !== $("confirm-password").value) return show("password", "两次输入的密码不一致。", true);
      pendingPassword = next;
      sendCode("password");
    };
    $("password-code-submit").onclick = function () {
      var password = pendingPassword;
      if (!password) return show("password", "请先填写新密码并发送验证码。", true);
      verifyCode("password", function (access) {
        pendingPassword = "";
        return authRequest("user", "PUT", { password: password }, access).then(function () {
          $("new-password").value = "";
          $("confirm-password").value = "";
          show("password", "密码已更新，下次请用新密码登录。");
        });
      });
    };

    var verifiedDeletion = false;
    function confirmDeletion() {
      verifiedDeletion = true;
      $("ask-deletion").hidden = true;
      $("deletion-confirm").hidden = false;
      show("deletion", "邮箱已验证，请输入确认短语。");
    }
    if (verified === "recovery" && params.get("deletion") === "confirm") {
      confirmDeletion();
      history.replaceState(null, "", location.pathname);
    }
    $("ask-deletion").onclick = function () { sendCode("deletion"); };
    $("deletion-code-submit").onclick = function () { verifyCode("deletion", confirmDeletion); };
    $("undo-deletion").onclick = function () {
      verifiedDeletion = false;
      $("deletion-confirm").hidden = true;
      $("ask-deletion").hidden = false;
      $("deletion-input").value = "";
      show("deletion", "已取消，账号未改动。");
    };
    $("do-deletion").onclick = function () {
      if (!verifiedDeletion) return;
      if ($("deletion-input").value.trim() !== PHRASE) return show("deletion", "确认短语不一致，请原样输入。", true);
      show("deletion", "正在提交注销申请…");
      var notified = false;
      var reason = "";
      captcha.run(function (captchaToken) {
        return api("rpc/request_account_deletion", { method: "POST", body: {} }).then(function () {
          return verifiedAuth("otp", { email: current.email, create_user: false }, captchaToken,
            emailLink("security.html?deletion=cancelled")).then(function () { notified = true; }).catch(function (error) {
            reason = "&reason=" + encodeURIComponent(error.message.slice(0, 120));
          });
        }).then(function () {
          return accessSession().then(function (active) {
            if (active) return authRequest("logout?scope=global", "POST", null, active.accessToken);
          }).catch(function () {});
        }).then(function () {
          forgetSession();
          location.replace("../deleted?state=requested&notified=" + (notified ? "1" : "0") + reason);
        });
      }, function (error) { show("deletion", "提交失败：" + error.message, true); });
    };
  }

  /** 旧邮箱不可用申诉：与「申请管理员」同一套界面 */
  function appealDialog() {
    var oldEmail = (session() || {}).email || "";
    dialog({
      title: "旧邮箱不可用申诉",
      body: '<label class="field"><span>管理员邮箱</span><input readonly value="' + escapeHtml(config.adminEmail || "") + '" /></label>' +
        "<p>如果旧邮箱已经无法登录、收不到验证邮件，可以给管理员发一封申诉邮件，说明情况并附上可用的新邮箱。</p>",
      actions: [
        { label: "关闭" },
        {
          label: "打开「电子邮件」",
          primary: true,
          onClick: function (close) {
            close();
            openMailto(
              config.adminEmail,
              "邮箱不可用申诉",
              "我的账号旧邮箱已经无法使用，申请协助。\n\n账号（旧邮箱）：" + oldEmail + "\n\n可用的新邮箱："
            );
          }
        }
      ]
    });
  }
  /* ---------------------------------------------------- 页面：验证结果 */

  function pageAuth(verified) {
    var params = new URLSearchParams(location.hash.slice(1));
    var card = authCard();
    card.innerHTML = '<div class="edition-title"><h2 id="title">邮箱验证</h2>' + editionControls + '</div><p class="status" id="status">正在读取验证结果…</p>' +
      '<div id="resend-auth-box" hidden><label class="field"><span>注册邮箱</span><input id="resend-auth-email" type="email" required /></label>' +
      '<div class="auth-captcha" id="auth-captcha"></div>' +
      '<button type="button" class="pill text" id="resend-auth-button" disabled>重发验证邮件</button></div>' +
      '<div class="dialogactions"><a class="pill primary" id="auth-continue" href="login">返回登录</a></div>';

    var captcha = window.hsTurnstile();
    if (verified) {
      $("title").textContent = "验证成功";
      $("auth-continue").textContent = "进入作业看板";
      $("auth-continue").href = "./";
      message("邮箱已验证，现在可以查看作业了。");
    } else if (params.has("error") || params.has("error_code") || params.has("access_token")) {
      $("title").textContent = "验证失败";
      $("resend-auth-box").hidden = false;
      captcha.mount($("auth-captcha"), [$("resend-auth-button")]);
      message(params.get("error_code") === "otp_expired" ? "验证链接已经过期，请重新发送验证邮件。" :
        "无法确认邮箱验证结果，请重试或返回登录。", true);
    } else {
      message("如果你刚注册，请点开邮箱里的验证链接；已经验证过就直接登录。");
    }
    $("resend-auth-button").onclick = function () {
      if (!$("resend-auth-email").checkValidity()) return message("请输入注册时使用的邮箱。", true);
      captcha.run(function (captchaToken) {
        return resendSignup($("resend-auth-email").value.trim(), captchaToken).then(function () { message("验证邮件已重发，请查收。"); });
      }, function (error) { message("发送失败：" + error.message, true); });
    };
  }

  /* ---------------------------------------------------------------- 启动 */

  function pageHolidays() {
    topbar({ title: "节日管理", hideStatus: true, hideAccount: true, backLink: "./", backLabel: "返回看板" });
    var management = window.hsHolidayManagement;
    if (!session()) return redirectPage(pageUrl("login?next=holidays"));
    if (!profile) return management.status("暂时无法确认你的身份。", true, function () { location.reload(); });
    if (!isPublisher()) return management.status("只有发布者可以管理节日。", true);
    return management.mount(function () {
      var current = session();
      return current && current.accessToken;
    });
  }

  function render(page) {
    rememberView();
    if (window.hsHolidays) window.hsHolidays.mount();
    var pages = {
      index: function () { return pageBoard(false); },
      timemachine: function () { return pageBoard(true); },
      login: pageLogin,
      publish: pagePublish,
      holidays: pageHolidays,
      security: pageSecurity,
      auth: pageAuth
    };
    var redirect = page === "auth" || page === "security" ? acceptEmailSession() : Promise.resolve(false);
    return redirect.then(function (verified) {
      return refreshProfile().then(function () {
        if (!profile && session()) return refreshProfile();
      }).then(function () { return verified; });
    }).then(function (verified) {
      if (profile && profile.banned && page !== "auth") {
        redirectPage("../ban");
        return;
      }
      if (profile && profile.deleted_at && page !== "auth") {
        redirectPage("../deleted");
        return;
      }
      if (profile && profile.deletion_requested_at && page !== "auth") {
        // 3 天内登录 = 取消注销
        api("rpc/cancel_account_deletion", { method: "POST", body: {} })
          .then(function () {
            if (page === "security") {
              notice($("deletion-status"), "已取消注销，欢迎回来。", false);
              if (new URLSearchParams(location.search).get("deletion") === "cancelled") history.replaceState(null, "", location.pathname);
              return;
            }
            dialog({
              title: "欢迎回来",
              body: "<p>检测到你在这段时间内登录了，注销申请已经自动取消，账号与作业都保持原样。</p>",
              actions: [{ label: "知道了", primary: true }]
            });
          })
          .catch(function () {});
      }
      var ready = (pages[page] || pages.index)(verified);
      if ($("retry-full")) $("retry-full").onclick = retryFull;
      setupLicenseFooter();
      return ready;
    });
  }

  window.hsSimple = {
    icon: icon,
    api: api,
    session: session,
    refreshProfile: refreshProfile,
    roleLabel: roleLabel,
    render: render,
    dialog: dialog,
    message: message
  };

})();
