/* ES5: shared by the full and Lite pages. */
(function () {
  window.hsContentScrollbar = function (frame, options) {
    options = options || {};
    var bar = document.createElement("div");
    bar.className = "frame-scrollbar";
    var thumb = document.createElement("div");
    thumb.className = "frame-scrollbar__thumb";
    thumb.tabIndex = 0;
    if (!frame.id) frame.id = "hs-content-frame";
    thumb.setAttribute("role", "scrollbar");
    thumb.setAttribute("aria-label", "\u5185\u5bb9\u6eda\u52a8\u6761");
    thumb.setAttribute("aria-controls", frame.id);
    thumb.setAttribute("aria-valuemin", "0");
    thumb.setAttribute("aria-valuemax", "100");
    bar.appendChild(thumb);
    document.body.appendChild(bar);

    var grabOffset = null;
    var pointerId;
    var travel = 0;
    var range = 0;
    var controller = window.AbortController ? new AbortController() : null;
    var listeners = [];

    function listen(target, type, handler, options) {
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
    }

    function clamp(value, min, max) { return Math.max(min, Math.min(max, value)); }
    function isPinned() { return options.isPinned && options.isPinned(); }

    function update() {
      var height = frame.clientHeight;
      var scrollHeight = frame.scrollHeight;
      range = Math.max(0, scrollHeight - height);
      var pinned = isPinned();
      if (pinned && frame.scrollTop !== range) frame.scrollTop = range;
      var track = bar.clientHeight;
      var size = Math.min(track, Math.max(32, track * height / Math.max(1, scrollHeight)));
      travel = track - size;
      var visible = range > 1 && travel > 0;
      bar.classList.toggle("is-visible", visible);
      bar.classList.toggle("is-pinned", !!pinned);
      if (!visible) return;
      var fraction = clamp(frame.scrollTop / range, 0, 1);
      thumb.style.height = size + "px";
      thumb.style.transform = "translateY(" + (fraction * travel) + "px)";
      thumb.setAttribute("aria-valuenow", String(Math.round(fraction * 100)));
    }

    function scrollTo(top) {
      if (!isPinned()) frame.scrollTop = top;
      update();
    }

    function startDrag(y) { grabOffset = y - thumb.getBoundingClientRect().top; }
    function endDrag() { grabOffset = null; }
    function drag(y) {
      if (grabOffset === null || travel <= 0 || isPinned()) return;
      scrollTo(clamp((y - bar.getBoundingClientRect().top - grabOffset) / travel, 0, 1) * range);
    }

    if (window.PointerEvent && thumb.setPointerCapture) {
      listen(thumb, "pointerdown", function (event) {
        if (!event.isPrimary || event.button !== 0 || isPinned()) return;
        pointerId = event.pointerId;
        startDrag(event.clientY);
        thumb.setPointerCapture(pointerId);
        event.preventDefault();
      });
      listen(thumb, "pointermove", function (event) {
        if (event.pointerId === pointerId) drag(event.clientY);
      });
      listen(thumb, "lostpointercapture", endDrag);
    } else {
      listen(thumb, "mousedown", function (event) {
        if (event.button !== 0 || isPinned()) return;
        startDrag(event.clientY);
        event.preventDefault();
      });
      listen(window, "mousemove", function (event) { drag(event.clientY); });
      listen(window, "mouseup", endDrag);
      listen(window, "blur", endDrag);
      listen(thumb, "touchstart", function (event) {
        if (event.touches.length !== 1 || isPinned()) return;
        startDrag(event.touches[0].clientY);
        event.preventDefault();
      }, { passive: false });
      listen(thumb, "touchmove", function (event) {
        if (event.touches.length !== 1 || grabOffset === null) return;
        drag(event.touches[0].clientY);
        event.preventDefault();
      }, { passive: false });
      listen(thumb, "touchend", endDrag);
      listen(thumb, "touchcancel", endDrag);
    }

    listen(thumb, "wheel", function (event) {
      if (event.ctrlKey || !event.deltaY) return;
      event.preventDefault();
      var delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? frame.clientHeight : 1);
      if (!options.onWheel || !options.onWheel(delta)) scrollTo(frame.scrollTop + delta);
    }, { passive: false });

    listen(thumb, "keydown", function (event) {
      var top = frame.scrollTop;
      switch (event.key) {
        case "ArrowUp": top -= 40; break;
        case "ArrowDown": top += 40; break;
        case "PageUp": top -= frame.clientHeight; break;
        case "PageDown": top += frame.clientHeight; break;
        case "Home": top = 0; break;
        case "End": top = range; break;
        default: return;
      }
      event.preventDefault();
      if (isPinned() && top < frame.scrollTop && options.onWheel) options.onWheel(-1);
      else scrollTo(top);
    });

    var scrollTarget =
      frame === (document.scrollingElement || document.documentElement) ? window : frame;
    listen(scrollTarget, "scroll", update, { passive: true });
    listen(window, "resize", update);
    update();
    update.destroy = function () {
      if (controller) controller.abort();
      while (listeners.length) {
        var item = listeners.pop();
        try {
          item[0].removeEventListener(item[1], item[2], item[3]);
        } catch (error) {
          /* 已随节点移除 */
        }
      }
      if (bar.parentNode) bar.parentNode.removeChild(bar);
    };
    return update;
  };
})();
