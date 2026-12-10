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
      thumb.addEventListener("pointerdown", function (event) {
        if (!event.isPrimary || event.button !== 0 || isPinned()) return;
        pointerId = event.pointerId;
        startDrag(event.clientY);
        thumb.setPointerCapture(pointerId);
        event.preventDefault();
      });
      thumb.addEventListener("pointermove", function (event) {
        if (event.pointerId === pointerId) drag(event.clientY);
      });
      thumb.addEventListener("lostpointercapture", endDrag);
    } else {
      thumb.addEventListener("mousedown", function (event) {
        if (event.button !== 0 || isPinned()) return;
        startDrag(event.clientY);
        event.preventDefault();
      });
      window.addEventListener("mousemove", function (event) { drag(event.clientY); });
      window.addEventListener("mouseup", endDrag);
      window.addEventListener("blur", endDrag);
      thumb.addEventListener("touchstart", function (event) {
        if (event.touches.length !== 1 || isPinned()) return;
        startDrag(event.touches[0].clientY);
        event.preventDefault();
      }, { passive: false });
      thumb.addEventListener("touchmove", function (event) {
        if (event.touches.length !== 1 || grabOffset === null) return;
        drag(event.touches[0].clientY);
        event.preventDefault();
      }, { passive: false });
      thumb.addEventListener("touchend", endDrag);
      thumb.addEventListener("touchcancel", endDrag);
    }

    thumb.addEventListener("wheel", function (event) {
      if (event.ctrlKey || !event.deltaY) return;
      event.preventDefault();
      var delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? frame.clientHeight : 1);
      if (!options.onWheel || !options.onWheel(delta)) scrollTo(frame.scrollTop + delta);
    }, { passive: false });

    thumb.addEventListener("keydown", function (event) {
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

    (frame === (document.scrollingElement || document.documentElement) ? window : frame)
      .addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    update();
    return update;
  };
})();
