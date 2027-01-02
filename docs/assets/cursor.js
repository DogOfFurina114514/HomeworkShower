/* Rigid fine-pointer cursor shared by both editions, including hybrid touch devices. */
(function () {
  "use strict";

  var reducedMedia = window.matchMedia("(prefers-reduced-motion: reduce)");
  if (reducedMedia.matches || document.getElementById("dot")) return;

  var INTERACTIVE =
    'a, button, [role="button"], input, textarea, select, [contenteditable=""], [contenteditable="true"], ' +
    "m3e-button, m3e-icon-button, m3e-fab, m3e-fab-menu-item, m3e-list-action, m3e-list-item, " +
    "m3e-option, m3e-select, m3e-datepicker-toggle, m3e-timepicker-toggle, m3e-switch, " +
    "m3e-checkbox, m3e-radio, m3e-chip";
  var PICKER_FIELD_CONTROL =
    "m3e-datepicker-toggle, m3e-timepicker-toggle, m3e-date-input, m3e-timepicker-input, " +
    'input[type="date"], input[type="time"], input[type="datetime-local"], input[type="month"], input[type="week"]';
  var OVERLAY_HOST =
    "m3e-dialog, m3e-bottom-sheet, m3e-menu, m3e-option-panel, m3e-datepicker, " +
    "m3e-timepicker, m3e-fab-menu, .lightbox, dialog, [role='dialog'], [role='menu'], [aria-modal='true']";
  var INACTIVE =
    '[inert], [disabled], [aria-disabled="true"], [aria-busy="true"], .is-loading, ' +
    '.loading, [data-loading="true"], [data-loading=""], m3e-loading-indicator, ' +
    "m3e-circular-progress-indicator, m3e-linear-progress-indicator, [role='progressbar']";
  var R = 22;
  var PAD = 10;
  var TEXT_PAD = 18;
  var P_IDLE_FAST = 0.8;
  var P_SNAP = 0.12;
  var P_DECAY = 0.25;
  var SPIN = 2.5;
  var SPIN_DECAY = 0.15;
  var ROT_SNAP = 0.18;
  var MAX_STEP = 24;
  var RECOVER_TIME = 600;
  var LEAVE_DELAY = 80;
  var TOUCH_MOUSE_GUARD = 700;

  var root = document.documentElement;
  var shadowRoots = [];
  var cursorHost = document.body;
  var shadowCursorStyleCache = "";
  var dot = createCursorElement("div", "dot hs-cursor-dot");
  dot.id = "dot";
  var corners = [];
  var signs = [
    [-1, -1, 0],
    [1, -1, 90],
    [-1, 1, 270],
    [1, 1, 180],
  ];
  for (var i = 0; i < signs.length; i++) {
    var corner = createCursorElement("div", "corner hs-cursor-corner");
    corner.style.setProperty("--corner-rot", signs[i][2] + "deg");
    corners.push(corner);
  }
  document.body.appendChild(dot);
  for (var j = 0; j < corners.length; j++) document.body.appendChild(corners[j]);
  var cursorLayers = [dot].concat(corners);
  openCursorLayers();
  root.classList.add("hs-custom-cursor");
  installShadowCursorStyles(document);
  installShadowCursorHook();

  var mx = window.innerWidth / 2;
  var my = window.innerHeight / 2;
  var hasPointer = false;
  var cursorVisible = false;
  var snapOnPointer = true;
  var touchMode = false;
  var pointerInside = false;
  var lastTouchAt = -Infinity;
  var cx = mx;
  var cy = my;
  var hw = R;
  var hh = R;
  var rot = 0;
  var followP = P_IDLE_FAST;
  var spin = SPIN;
  var recoverT = 1;
  var activeTarget = null;
  var captchaTarget = null;
  var activeOverlay = null;
  var overlayStack = [];
  var snapTargetRot = 0;
  var leaveTimer = 0;
  var promoteFrame = 0;
  var lastT = 0;

  function createCursorElement(tag, className) {
    var node = document.createElement(tag);
    node.className = className;
    node.setAttribute("popover", "manual");
    node.setAttribute("aria-hidden", "true");
    node.setAttribute("role", "presentation");
    return node;
  }

  function openCursorLayers() {
    for (var index = 0; index < cursorLayers.length; index++) {
      var layer = cursorLayers[index];
      if (!layer.showPopover || layer.matches(":popover-open")) continue;
      try {
        layer.showPopover();
      } catch (error) {
        /* Browsers without a usable top layer still keep the high z-index fallback. */
      }
    }
  }

  function promoteCursorLayers() {
    for (var index = 0; index < cursorLayers.length; index++) {
      var layer = cursorLayers[index];
      if (!layer.hidePopover || !layer.showPopover) continue;
      try {
        if (layer.matches(":popover-open")) layer.hidePopover();
        layer.showPopover();
      } catch (error) {
        /* Keep the existing layer if a browser refuses the manual top-layer update. */
      }
    }
  }

  function modalDialogForOverlay(overlay) {
    if (!overlay || !overlay.isConnected) return null;
    if (overlay.tagName === "DIALOG" && overlay.open === true) return overlay;
    if (!overlay.shadowRoot) return null;
    var dialogs = overlay.shadowRoot.querySelectorAll("dialog[open]");
    for (var index = dialogs.length - 1; index >= 0; index--) {
      if (dialogs[index].open === true) return dialogs[index];
    }
    return null;
  }

  function desiredCursorHost() {
    for (var index = overlayStack.length - 1; index >= 0; index--) {
      var overlay = overlayStack[index];
      if (!isOverlayOpen(overlay)) continue;
      var dialog = modalDialogForOverlay(overlay);
      if (dialog) return dialog;
    }
    return document.body;
  }

  function syncCursorHost() {
    var nextHost = desiredCursorHost();
    if (!nextHost || !nextHost.isConnected) nextHost = document.body;
    var move = cursorHost !== nextHost;
    if (!move) {
      for (var checkIndex = 0; checkIndex < cursorLayers.length; checkIndex++) {
        if (cursorLayers[checkIndex].parentNode !== nextHost) {
          move = true;
          break;
        }
      }
    }
    if (!move) return false;
    for (var hideIndex = 0; hideIndex < cursorLayers.length; hideIndex++) {
      var layer = cursorLayers[hideIndex];
      if (!layer.hidePopover || !layer.matches(":popover-open")) continue;
      try {
        layer.hidePopover();
      } catch (error) {
        /* The layer will be re-opened after moving if supported. */
      }
    }
    for (var appendIndex = 0; appendIndex < cursorLayers.length; appendIndex++) {
      nextHost.appendChild(cursorLayers[appendIndex]);
    }
    cursorHost = nextHost;
    return true;
  }

  function schedulePromoteCursorLayers() {
    if (promoteFrame) return;
    promoteFrame = window.requestAnimationFrame(function () {
      promoteFrame = 0;
      promoteCursorLayersNow();
    });
  }

  function promoteCursorLayersNow() {
    syncCursorHost();
    promoteCursorLayers();
  }

  function composedParent(node) {
    if (!node) return null;
    if (node.parentElement) return node.parentElement;
    var rootNode = node.getRootNode && node.getRootNode();
    return rootNode && rootNode.host ? rootNode.host : null;
  }

  function composedClosest(node, selector) {
    for (var current = node; current; current = composedParent(current)) {
      if (current.nodeType === 1 && current.matches(selector)) return current;
    }
    return null;
  }

  function isOverlayCandidate(element) {
    if (
      !!element &&
      element.nodeType === 1 &&
      element.matches(OVERLAY_HOST) &&
      !element.matches(".hs-cursor-dot, .hs-cursor-corner")
    ) {
      if (element.tagName === "DIALOG") {
        var rootNode = element.getRootNode && element.getRootNode();
        if (rootNode && rootNode.host && rootNode.host.matches(OVERLAY_HOST)) {
          return false;
        }
      }
      return true;
    }
    return false;
  }

  function isOverlayOpen(element) {
    if (!isOverlayCandidate(element) || !element.isConnected) return false;
    if (element.showPopover && element.matches(":popover-open")) return true;
    if (element.hasAttribute("open") || element.open === true || element.isOpen === true) return true;
    if (element.classList.contains("lightbox")) return !element.hidden;
    if (element.getClientRects().length === 0) return false;
    var style = getComputedStyle(element);
    if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") {
      return false;
    }
    return element.matches('[aria-modal="true"], m3e-menu, m3e-option-panel');
  }

  function resolveOverlay(node) {
    for (var current = node; current; current = composedParent(current)) {
      if (
        current.nodeType === 1 &&
        current.matches(OVERLAY_HOST) &&
        isOverlayOpen(current)
      ) return current;
    }
    return null;
  }

  function removeOverlay(element) {
    var index = overlayStack.indexOf(element);
    if (index >= 0) overlayStack.splice(index, 1);
    if (activeOverlay === element) {
      activeOverlay = overlayStack.length ? overlayStack[overlayStack.length - 1] : null;
    }
  }

  function rememberOverlay(element) {
    if (!isOverlayCandidate(element)) return;
    removeOverlay(element);
    overlayStack.push(element);
    activeOverlay = element;
  }

  function scanOpenOverlays() {
    var scopes = [document].concat(shadowRoots);
    var found = [];
    for (var scopeIndex = 0; scopeIndex < scopes.length; scopeIndex++) {
      var nodes = scopes[scopeIndex].querySelectorAll(OVERLAY_HOST);
      for (var nodeIndex = 0; nodeIndex < nodes.length; nodeIndex++) {
        if (isOverlayOpen(nodes[nodeIndex])) found.push(nodes[nodeIndex]);
      }
    }
    overlayStack = found;
    activeOverlay = found.length ? found[found.length - 1] : null;
    return activeOverlay;
  }

  function topmostOverlay() {
    for (var index = overlayStack.length - 1; index >= 0; index--) {
      if (!isOverlayOpen(overlayStack[index])) overlayStack.splice(index, 1);
    }
    activeOverlay = overlayStack.length ? overlayStack[overlayStack.length - 1] : null;
    return activeOverlay;
  }

  function semanticTargetFromPath(path) {
    for (var index = 0; index < path.length; index++) {
      var node = path[index];
      if (!node || node.nodeType !== 1) continue;
      var pickerField = pickerFieldFor(node);
      if (pickerField) return pickerField;
      if (node.matches(INTERACTIVE)) return node;
    }
    return null;
  }

  function deepElementAtPoint(x, y) {
    var hit = document.elementFromPoint(x, y);
    for (var depth = 0; hit && hit.shadowRoot && hit.shadowRoot.elementFromPoint && depth < 8; depth++) {
      var inner = hit.shadowRoot.elementFromPoint(x, y);
      if (!inner || inner === hit) break;
      hit = inner;
    }
    return hit;
  }

  function interactiveFromEvent(event) {
    var path = event.composedPath ? event.composedPath() : [event.target];
    var found = semanticTargetFromPath(path);
    if (found) return found;
    if (!Number.isFinite(event.clientX) || !Number.isFinite(event.clientY)) return null;
    var deep = deepElementAtPoint(event.clientX, event.clientY);
    var deepPath = [];
    for (var current = deep; current; current = composedParent(current)) {
      deepPath.push(current);
    }
    return semanticTargetFromPath(deepPath);
  }

  function pickerFieldFor(node) {
    if (!node || node.nodeType !== 1) return null;
    var field = node.matches("m3e-form-field")
      ? node
      : composedClosest(node, "m3e-form-field");
    if (!field || !field.querySelector(PICKER_FIELD_CONTROL)) return null;
    return field;
  }

  function isExcluded(element) {
    if (!element || element.disabled === true || !!composedClosest(element, INACTIVE)) return true;
    if (element.getClientRects().length === 0) return true;
    var elementStyle = getComputedStyle(element);
    if (
      elementStyle.display === "none" ||
      elementStyle.visibility === "hidden" ||
      elementStyle.opacity === "0" ||
      elementStyle.pointerEvents === "none"
    ) return true;
    var overlay = topmostOverlay();
    if (!overlay) return false;
    var targetOverlay = resolveOverlay(element);
    return targetOverlay !== overlay;
  }

  function isTextField(element) {
    if (!element || element.nodeType !== 1) return false;
    if (
      element.disabled === true ||
      element.readOnly === true ||
      element.getAttribute("aria-disabled") === "true" ||
      composedClosest(element, "[inert]")
    ) return false;
    var tag = element.tagName;
    if (tag === "TEXTAREA" || element.isContentEditable) return true;
    if (tag !== "INPUT") return false;
    var type = (element.getAttribute("type") || "text").toLowerCase();
    return [
      "text", "search", "email", "password", "url", "tel", "number",
    ].indexOf(type) >= 0;
  }

  function visualRectForTarget(element) {
    if (element && element.matches && element.matches("m3e-form-field")) {
      var base = element.shadowRoot && element.shadowRoot.querySelector(".base");
      if (base && base.getClientRects().length) return base.getBoundingClientRect();
    }
    return element.getBoundingClientRect();
  }

  function setCursorVisible(visible) {
    visible = !!visible;
    if (cursorVisible === visible) return;
    if (visible) {
      // 重新显示时直接落在当前指针位置，避免四角从上次隐藏前的位置飞过来。
      snapCursorToPointer();
    } else {
      // focus/visibilitychange 可能先用旧坐标恢复显示，下一次真实指针事件仍要就地吸附。
      snapOnPointer = true;
    }
    cursorVisible = visible;
    root.classList.toggle("hs-cursor-visible", visible);
    for (var index = 0; index < cursorLayers.length; index++) {
      cursorLayers[index].classList.toggle("is-visible", visible);
    }
  }

  function nowMs() {
    return window.performance && performance.now ? performance.now() : Date.now();
  }

  function noteTouchTime() {
    lastTouchAt = nowMs();
  }

  function isTouchGeneratedMouse(event) {
    if (event.sourceCapabilities && event.sourceCapabilities.firesTouchEvents) return true;
    return nowMs() - lastTouchAt < TOUCH_MOUSE_GUARD;
  }

  function pointFromEvent(event) {
    if (!Number.isFinite(event.clientX) || !Number.isFinite(event.clientY)) return;
    mx = event.clientX;
    my = event.clientY;
    positionDot(mx, my);
  }

  function snapCursorToPointer() {
    cx = mx;
    cy = my;
    positionDot(mx, my);
    renderCorners();
  }

  function showForPointer(event) {
    touchMode = false;
    pointerInside = true;
    hasPointer = true;
    root.classList.remove("hs-cursor-touching");
    styleShadowRootsInPath(event);
    pointFromEvent(event);
    if (snapOnPointer) {
      snapCursorToPointer();
      snapOnPointer = false;
    }
    setCursorVisible(true);
  }

  function restorePointerVisibility() {
    if (!hasPointer || touchMode || !pointerInside) return;
    root.classList.remove("hs-cursor-touching");
    setCursorVisible(true);
  }

  function disableCustomCursor() {
    clearLeave();
    activeTarget = null;
    setCursorVisible(false);
    root.classList.remove("hs-cursor-touching");
    root.classList.remove("hs-custom-cursor");
    dot.hidden = true;
    for (var index = 0; index < corners.length; index++) corners[index].hidden = true;
    for (var shadowIndex = 0; shadowIndex < shadowRoots.length; shadowIndex++) {
      var style = shadowRoots[shadowIndex].__hsCursorStyleNode;
      if (style) style.disabled = true;
    }
  }

  function hideForTouch() {
    noteTouchTime();
    touchMode = true;
    clearLeave();
    if (activeTarget) leaveSnap();
    root.classList.add("hs-cursor-touching");
    setCursorVisible(false);
  }

  function nearest90(angle) {
    return Math.round(angle / 90) * 90;
  }

  function shortestDelta(from, to) {
    return ((to - from + 540) % 360) - 180;
  }

  function approach(current, target, factor, cap) {
    var delta = target - current;
    var step = delta * factor;
    if (Math.abs(step) > cap) step = delta > 0 ? cap : -cap;
    return current + step;
  }

  function clearLeave() {
    if (leaveTimer) {
      window.clearTimeout(leaveTimer);
      leaveTimer = 0;
    }
  }

  function leaveSnap() {
    leaveTimer = 0;
    if (!activeTarget) return;
    activeTarget = null;
    dot.classList.remove("is-text");
    recoverT = 0;
  }

  function scheduleLeave() {
    if (!activeTarget || leaveTimer) return;
    leaveTimer = window.setTimeout(leaveSnap, LEAVE_DELAY);
  }

  function enterSnap(element) {
    clearLeave();
    var overlay = resolveOverlay(element);
    if (overlay) activeOverlay = overlay;
    if (activeTarget === element) return;
    activeTarget = element;
    snapTargetRot = nearest90(rot);
    recoverT = 0;
    followP += (P_SNAP - followP) * P_DECAY;
    spin += (0 - spin) * SPIN_DECAY;
    dot.classList.toggle("is-text", isTextField(element));
  }

  function positionDot(x, y) {
    dot.style.left = x + "px";
    dot.style.top = y + "px";
  }

  function renderCorners() {
    var rad = (rot * Math.PI) / 180;
    var cos = Math.cos(rad);
    var sin = Math.sin(rad);
    for (var index = 0; index < corners.length; index++) {
      var sign = signs[index];
      var localX = sign[0] * hw;
      var localY = sign[1] * hh;
      var x = cx + localX * cos - localY * sin;
      var y = cy + localX * sin + localY * cos;
      var corner = corners[index];
      corner.style.left = x + "px";
      corner.style.top = y + "px";
      corner.style.setProperty("--corner-rot", sign[2] + rot + "deg");
    }
  }

  // 跨域 iframe 不会冒泡内部指针坐标。保留四角吸附，用原生指针完成框内点击。
  function updateCaptchaTarget() {
    var slot = document.getElementById("hs-turnstile-slot");
    if (slot && hasPointer && !touchMode && !document.hidden && !reducedMedia.matches && slot.matches(":hover")) {
      if (captchaTarget !== slot || activeTarget !== slot) enterSnap(slot);
      captchaTarget = slot;
      dot.style.visibility = "hidden";
      setCursorVisible(true);
    } else if (captchaTarget) {
      if (activeTarget === captchaTarget) leaveSnap();
      captchaTarget = null;
      dot.style.visibility = "";
      if (!pointerInside) setCursorVisible(false);
    }
  }

  function update(dt) {
    updateCaptchaTarget();
    if (activeTarget) {
      if (
        !activeTarget.isConnected ||
        activeTarget.getClientRects().length === 0 ||
        isExcluded(activeTarget)
      ) {
        scheduleLeave();
      }
    }

    var targetCx = mx;
    var targetCy = my;
    var targetHw = R;
    var targetHh = R;

    if (activeTarget) {
      var rect = visualRectForTarget(activeTarget);
      if (rect.width > 0 && rect.height > 0) {
        targetCx = rect.left + rect.width / 2;
        targetCy = rect.top + rect.height / 2;
        var targetPad = isTextField(activeTarget) ? TEXT_PAD : PAD;
        if (Math.abs(snapTargetRot % 180) === 90) {
          targetHw = rect.height / 2 + targetPad;
          targetHh = rect.width / 2 + targetPad;
        } else {
          targetHw = rect.width / 2 + targetPad;
          targetHh = rect.height / 2 + targetPad;
        }
      }
      followP += (P_SNAP - followP) * P_DECAY;
      spin += (0 - spin) * SPIN_DECAY;
      rot += shortestDelta(rot, snapTargetRot) * ROT_SNAP;
    } else {
      recoverT = Math.min(1, recoverT + dt / RECOVER_TIME);
      var ease = recoverT * recoverT * recoverT;
      followP = P_SNAP + (P_IDLE_FAST - P_SNAP) * ease;
      spin = SPIN * ease;
      rot += spin;
    }

    var dx = targetCx - cx;
    var dy = targetCy - cy;
    var distance = Math.hypot(dx, dy);
    if (distance > 0.01) {
      var step = Math.min(distance * followP, MAX_STEP);
      cx += (dx / distance) * step;
      cy += (dy / distance) * step;
    }
    hw = approach(hw, targetHw, Math.max(followP, 0.08), MAX_STEP);
    hh = approach(hh, targetHh, Math.max(followP, 0.08), MAX_STEP);
    rot = ((rot % 360) + 360) % 360;
    renderCorners();
  }

  function frame(now) {
    if (!lastT) lastT = now;
    var dt = Math.min(now - lastT, 50);
    lastT = now;
    update(dt);
    requestAnimationFrame(frame);
  }

  document.addEventListener("pointermove", function (event) {
    if (event.pointerType === "touch") {
      hideForTouch();
      return;
    }
    if (event.pointerType !== "mouse" && event.pointerType !== "pen") return;
    if (event.sourceCapabilities && event.sourceCapabilities.firesTouchEvents) return;
    showForPointer(event);
  }, { passive: true });

  document.addEventListener("pointerdown", function (event) {
    if (event.pointerType === "touch") hideForTouch();
  }, { passive: true });

  document.addEventListener("touchstart", hideForTouch, { passive: true });
  document.addEventListener("touchmove", hideForTouch, { passive: true });
  document.addEventListener("touchend", noteTouchTime, { passive: true });
  document.addEventListener("touchcancel", noteTouchTime, { passive: true });

  document.addEventListener("mousemove", function (event) {
    if (event.pointerType === "touch") return;
    if (isTouchGeneratedMouse(event)) return;
    showForPointer(event);
  }, { passive: true });

  document.documentElement.addEventListener("mouseenter", function (event) {
    if (event.pointerType === "touch" || isTouchGeneratedMouse(event)) return;
    pointerInside = true;
  });
  document.documentElement.addEventListener("mouseleave", function () {
    pointerInside = false;
    setCursorVisible(false);
  });
  window.addEventListener("blur", function () {
    setCursorVisible(false);
  });
  window.addEventListener("focus", restorePointerVisibility);
  document.addEventListener("visibilitychange", function () {
    if (document.hidden) {
      setCursorVisible(false);
    } else restorePointerVisibility();
  });

  document.addEventListener("mouseover", function (event) {
    if (event.pointerType === "touch" || isTouchGeneratedMouse(event)) return;
    if (!cursorVisible || touchMode) return;
    styleShadowRootsInPath(event);
    var element = interactiveFromEvent(event);
    if (!element) return;
    if (isExcluded(element)) {
      scheduleLeave();
      return;
    }
    enterSnap(element);
  });

  document.addEventListener("mouseout", function (event) {
    var element = interactiveFromEvent(event);
    if (!element || element !== activeTarget) return;
    var related = event.relatedTarget;
    if (related && (element === related || element.contains(related))) return;
    scheduleLeave();
  });

  if (reducedMedia.addEventListener) {
    reducedMedia.addEventListener("change", function (event) {
      if (event.matches) disableCustomCursor();
    });
  }

  window.hsCustomCursor = {
    isVisible: function () { return cursorVisible; },
    bringToFront: function () {
      syncCursorHost();
      promoteCursorLayers();
    },
    prepareNavigation: function () {
      clearLeave();
      activeTarget = null;
      dot.classList.remove("is-text");
      overlayStack = [];
      activeOverlay = null;
      syncCursorHost();
      promoteCursorLayers();
    },
    state: function () {
      return {
        cx: cx,
        cy: cy,
        hw: hw,
        hh: hh,
        rot: rot,
        followP: followP,
        spin: spin,
        target: activeTarget,
        text: dot.classList.contains("is-text"),
        visible: cursorVisible,
        touchMode: touchMode,
        hasPointer: hasPointer,
        overlay: activeOverlay,
      };
    },
  };

  requestAnimationFrame(frame);

  function rememberShadowRoot(shadow) {
    if (shadow && shadowRoots.indexOf(shadow) < 0) shadowRoots.push(shadow);
  }

  function shadowCursorStyle() {
    if (shadowCursorStyleCache) return shadowCursorStyleCache;
    var parts = [
      "@media (prefers-reduced-motion:no-preference){*{cursor:none!important}}",
    ];
    var links = document.querySelectorAll('link[href*="assets/cursor.css"]');
    var sheet = links.length ? links[links.length - 1].sheet : null;
    if (sheet) {
      try {
        for (var index = 0; index < sheet.cssRules.length; index++) {
          parts.push(sheet.cssRules[index].cssText);
        }
      } catch (error) {
        /* Keep the cursor:none fallback if a browser restricts cssRules. */
      }
    }
    shadowCursorStyleCache = parts.join("\n");
    return shadowCursorStyleCache;
  }

  function styleShadowRoot(shadow) {
    if (!shadow || composedClosest(shadow.host, "#hs-turnstile-slot")) return;
    rememberShadowRoot(shadow);
    if (shadow.__hsCursorStyled) return;
    var style = document.createElement("style");
    style.textContent = shadowCursorStyle();
    shadow.appendChild(style);
    shadow.__hsCursorStyleNode = style;
    shadow.__hsCursorStyled = true;
    installShadowCursorStyles(shadow);
  }

  function styleShadowRootsInPath(event) {
    if (!event || !event.target || event.target.getRootNode() === document) return;
    var path = event.composedPath ? event.composedPath() : [];
    for (var index = 0; index < path.length; index++) {
      var node = path[index];
      if (!node) continue;
      if (node.nodeType === 11 && node.host) styleShadowRoot(node);
      else if (node.nodeType === 1 && node.shadowRoot) styleShadowRoot(node.shadowRoot);
    }
  }

  function installShadowCursorStyles(scope) {
    var elements = scope.querySelectorAll("*");
    for (var index = 0; index < elements.length; index++) {
      styleShadowRoot(elements[index].shadowRoot);
    }
  }

  function installShadowCursorHook() {
    var proto = window.Element && Element.prototype;
    if (!proto || !proto.attachShadow || proto.attachShadow.__hsCursorHook) return;
    var original = proto.attachShadow;
    function attachShadowWithCursor() {
      var shadow = original.apply(this, arguments);
      try {
        styleShadowRoot(shadow);
      } catch (error) {
        /* Never interfere with a component's own shadow root creation. */
      }
      return shadow;
    }
    attachShadowWithCursor.__hsCursorHook = true;
    try {
      proto.attachShadow = attachShadowWithCursor;
    } catch (error) {
      /* Event-path styling still covers browsers that lock attachShadow. */
    }
  }

  function refreshTrackedOverlay(element) {
    if (!isOverlayCandidate(element)) return false;
    if (isOverlayOpen(element)) rememberOverlay(element);
    else removeOverlay(element);
    return true;
  }

  function trackOverlaysWithin(node) {
    if (!node || node.nodeType !== 1) return false;
    var changed = refreshTrackedOverlay(node);
    var nested = node.querySelectorAll(OVERLAY_HOST);
    for (var index = 0; index < nested.length; index++) {
      if (isOverlayOpen(nested[index])) {
        rememberOverlay(nested[index]);
        changed = true;
      }
    }
    if (changed) schedulePromoteCursorLayers();
    return changed;
  }

  var observer = new MutationObserver(function (records) {
    for (var index = 0; index < records.length; index++) {
      var added = records[index].addedNodes;
      for (var nodeIndex = 0; nodeIndex < added.length; nodeIndex++) {
        var node = added[nodeIndex];
        if (!node || node.nodeType !== 1) continue;
        if (node.shadowRoot) styleShadowRoot(node.shadowRoot);
        installShadowCursorStyles(node);
        trackOverlaysWithin(node);
      }
      var removed = records[index].removedNodes;
      var removedOverlay = false;
      for (var removedIndex = 0; removedIndex < removed.length; removedIndex++) {
        var removedNode = removed[removedIndex];
        if (!removedNode || removedNode.nodeType !== 1) continue;
        if (isOverlayCandidate(removedNode)) {
          removeOverlay(removedNode);
          removedOverlay = true;
        }
        var nestedRemoved = removedNode.querySelectorAll(OVERLAY_HOST);
        for (var nestedIndex = 0; nestedIndex < nestedRemoved.length; nestedIndex++) {
          if (isOverlayCandidate(nestedRemoved[nestedIndex])) {
            removeOverlay(nestedRemoved[nestedIndex]);
            removedOverlay = true;
          }
        }
      }
      if (removedOverlay) schedulePromoteCursorLayers();
    }
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });

  var overlayObserver = new MutationObserver(function (records) {
    var changed = false;
    for (var index = 0; index < records.length; index++) {
      var record = records[index];
      if (record.type !== "attributes") continue;
      if (refreshTrackedOverlay(record.target)) changed = true;
    }
    if (changed) promoteCursorLayersNow();
  });
  overlayObserver.observe(document.documentElement, {
    subtree: true,
    attributes: true,
    attributeFilter: ["open", "hidden", "aria-modal"],
  });

  document.addEventListener(
    "beforetoggle",
    function (event) {
      var target = event.target;
      if (!isOverlayCandidate(target)) return;
      if (event.newState === "open") rememberOverlay(target);
      else if (event.newState === "closed") removeOverlay(target);
      schedulePromoteCursorLayers();
    },
    true
  );
  document.addEventListener(
    "toggle",
    function (event) {
      var target = event.target;
      if (!isOverlayCandidate(target)) return;
      if (event.newState === "closed" || !isOverlayOpen(target)) removeOverlay(target);
      else rememberOverlay(target);
      schedulePromoteCursorLayers();
    },
    true
  );

  if (scanOpenOverlays()) schedulePromoteCursorLayers();
})();
