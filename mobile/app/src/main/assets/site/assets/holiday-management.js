/* The same form and CRUD flow are used by both editions. */
(function () {
  var holidays = window.hsHolidays;
  var material = Boolean(window.hs);
  var startTimeDefault = "00:00";
  var endTimeDefault = "23:59";

  function field(id, label, control, alwaysFloat) {
    if (!material) return '<label class="holiday-field"><span>' + label + '</span>' + control + '</label>';
    return '<m3e-form-field variant="outlined" hide-subscript="always"' + (alwaysFloat ? ' float-label="always"' : '') +
      '><label slot="label" for="' + id + '">' + label + '</label>' + control + '</m3e-form-field>';
  }

  function pickerField(id, label, defaultTime) {
    var time = Boolean(defaultTime);
    var tag = time ? 'm3e-timepicker' : 'm3e-datepicker';
    var details = time
      ? ' format="24" dial-label="选择时刻" input-label="输入时刻" hour-label="小时" minute-label="分钟" mode-toggle-label="切换输入方式"'
      : ' label="' + label + '" previous-month-label="上个月" next-month-label="下个月" previous-year-label="上一年" next-year-label="下一年"';
    return field(id, label,
      '<input id="' + id + '" readonly aria-haspopup="dialog" autocomplete="off"' +
      (time ? ' placeholder="' + defaultTime + '"' : ' aria-required="true"') + ' />' +
      '<m3e-icon-button slot="suffix" aria-label="选择' + label + '">' +
      '<m3e-icon variant="outlined" name="' + (time ? 'schedule' : 'calendar_today') + '"></m3e-icon>' +
      '<' + tag + '-toggle for="' + id + '-picker"></' + tag + '-toggle></m3e-icon-button>', true) +
      '<' + tag + ' id="' + id + '-picker" class="exam-picker" variant="modal" confirm-label="确定" dismiss-label="取消"' +
      details + '></' + tag + '>';
  }

  function dateTimeFields(id, label, defaultTime) {
    var dateLabel = label + "日期", timeLabel = label + "时刻";
    var inputs = material
      ? pickerField(id, dateLabel) + pickerField(id + "-time", timeLabel, defaultTime)
      : field(id, dateLabel, '<input id="' + id + '" type="date" required placeholder="YYYY-MM-DD" />') +
        field(id + "-time", timeLabel + "（默认 " + defaultTime + "）",
          '<input id="' + id + '-time" type="time" placeholder="' + defaultTime + '" />');
    return '<div class="holiday-manage__date-time">' + inputs + '</div>';
  }

  function action(id, label, primary, hidden) {
    var attrs = ' id="' + id + '"' + (hidden ? ' hidden' : '');
    if (material) return '<m3e-button variant="' + (primary ? 'filled' : 'text') + '"' + attrs + '>' + label + '</m3e-button>';
    return '<button type="' + (primary ? 'submit' : 'button') + '" class="holiday-button' +
      (primary ? ' holiday-button--primary' : '') + '"' + attrs + '>' + label + '</button>';
  }

  function heading(id, label) {
    return material
      ? '<m3e-heading level="2" variant="title" size="large" id="' + id + '">' + label + '</m3e-heading>'
      : '<h2 id="' + id + '">' + label + '</h2>';
  }

  var markup = [
    '<div class="holiday-manage__layout">',
    '<section aria-labelledby="exam-form-title">',
    heading("exam-form-title", "新增考试节日"),
    '<form id="exam-form" autocomplete="off">',
    '<fieldset id="exam-fields" class="holiday-manage__fields">',
    '<p class="holiday-manage__zone">北京时间（UTC+8）</p>',
    field("exam-name", "考试名称", '<input id="exam-name" required maxlength="60" />'),
    dateTimeFields("exam-start", "开始", startTimeDefault),
    dateTimeFields("exam-end", "结束", endTimeDefault),
    field("exam-message", "祝福语", '<textarea id="exam-message" required maxlength="240" rows="3"></textarea>'),
    '<div class="holiday-actions">',
    action("exam-save", "新增", true, false),
    action("exam-cancel", "取消编辑", false, true),
    material ? '<button type="submit" hidden></button>' : '',
    '</div></fieldset></form></section>',
    '<section aria-labelledby="exam-list-title">',
    heading("exam-list-title", "考试节日"),
    '<p id="exam-empty" class="holiday-manage__empty" hidden>还没有考试节日。</p>',
    '<ul id="exam-records" class="holiday-records"></ul>',
    '</section></div>'
  ].join("");

  function $(id) { return document.getElementById(id); }

  function twoDigits(value) { return (value < 10 ? "0" : "") + value; }

  function periodField(id, defaultTime) {
    var date = $(id), time = $(id + "-time");
    var calendar = material && $(id + "-picker"), clock = material && $(id + "-time-picker");
    function localDate(value) {
      var parts = value.split("-").map(Number);
      return new Date(parts[0], parts[1] - 1, parts[2], 12);
    }
    if (material) {
      window.hs.bindPickerField(date.parentElement);
      window.hs.bindPickerField(time.parentElement);
      calendar.addEventListener("change", function () {
        var picked = calendar.date;
        date.value = picked ? picked.getFullYear() + "-" + twoDigits(picked.getMonth() + 1) + "-" + twoDigits(picked.getDate()) : "";
        date.dispatchEvent(new Event("input", { bubbles: true }));
      });
      clock.addEventListener("change", function () {
        var picked = clock.date;
        time.value = picked ? twoDigits(picked.getHours()) + ":" + twoDigits(picked.getMinutes()) : "";
        time.dispatchEvent(new Event("input", { bubbles: true }));
      });
    }
    return {
      read: function () {
        var day = date.value.trim();
        return day && day + "T" + (time.value.trim() || defaultTime);
      },
      write: function (value) {
        var parts = value.split("T");
        date.value = parts[0];
        time.value = parts[1] || "";
        if (!material) return;
        calendar.startAt = localDate(holidays.today());
        calendar.date = date.value ? localDate(date.value) : null;
        var hours = (time.value || defaultTime).split(":").map(Number);
        clock.date = new Date(2000, 0, 1, hours[0], hours[1]);
      },
      focus: function () { (date.value.trim() ? time : date).focus(); }
    };
  }

  function textElement(tag, text) {
    var element = document.createElement(tag);
    element.textContent = text;
    return element;
  }

  function status(text, isError, retry) {
    var node = $("holiday-status");
    node.firstElementChild.textContent = text;
    node.hidden = !text;
    node.className = isError ? "holiday-status holiday-status--error" : "holiday-status";
    $("holiday-retry").hidden = !retry;
    $("holiday-retry").onclick = retry || null;
  }

  function mount(getToken) {
    var root = $("holiday-manage");
    root.insertAdjacentHTML("beforeend", markup);
    var rows = [], editing = null, busy = false, loaded = false;
    var form = $("exam-form"), fields = $("exam-fields"), name = $("exam-name");
    var start = periodField("exam-start", startTimeDefault);
    var end = periodField("exam-end", endTimeDefault), greeting = $("exam-message");
    var list = $("exam-records");
    var deleteDialog = $("exam-delete-dialog"), pendingDelete = null;

    function updateControls() {
      fields.disabled = busy || !loaded;
      $("exam-save").disabled = busy || !loaded;
      $("exam-cancel").disabled = busy;
      Array.prototype.forEach.call(fields.querySelectorAll("m3e-icon-button"), function (button) {
        button.disabled = busy || !loaded;
      });
      Array.prototype.forEach.call(list.querySelectorAll("m3e-button, button"), function (button) {
        button.disabled = busy;
      });
    }

    function setMode(item) {
      editing = item ? item.id : null;
      form.reset();
      $("exam-form-title").textContent = item ? "编辑考试节日" : "新增考试节日";
      $("exam-save").textContent = item ? "保存修改" : "新增";
      $("exam-cancel").hidden = !item;
      start.write(item ? holidays.localDateTime(Date.parse(item.starts_at)) : "");
      end.write(item ? holidays.localDateTime(Date.parse(item.ends_at)) : "");
      if (item) {
        name.value = item.name;
        greeting.value = item.greeting;
        name.focus();
      }
    }

    function run(query, method, data) {
      busy = true;
      updateControls();
      return Promise.resolve().then(getToken).then(function (token) {
        if (!token) throw new Error("no session");
        return holidays.request(query, method, token, data);
      }).then(function (result) {
        if (method !== "GET" && (!result || !result.length)) throw new Error("no matching record");
        return result;
      }).then(finish, function (error) {
        finish();
        throw error;
      });
    }

    function finish(result) {
      busy = false;
      updateControls();
      return result;
    }

    function addAction(container, label, handler) {
      var button = textElement(material ? "m3e-button" : "button", label);
      if (material) {
        button.variant = "text";
      } else {
        button.type = "button";
        button.className = "holiday-button";
      }
      button.onclick = handler;
      container.appendChild(button);
    }

    function timeElement(date) {
      var time = textElement("time", holidays.localDateTime(Date.parse(date)).replace("T", " "));
      time.dateTime = date;
      return time;
    }

    function renderList() {
      list.textContent = "";
      $("exam-empty").hidden = rows.length > 0;
      rows.sort(function (a, b) { return Date.parse(b.starts_at) - Date.parse(a.starts_at); });
      rows.forEach(function (item) {
        var row = document.createElement("li");
        var range = document.createElement("p");
        var copy = textElement("p", item.greeting);
        var actions = document.createElement("div");
        range.className = "holiday-records__time";
        copy.className = "holiday-records__greeting";
        actions.className = "holiday-actions";
        range.appendChild(timeElement(item.starts_at));
        range.appendChild(document.createTextNode(" 至 "));
        range.appendChild(timeElement(item.ends_at));
        var title = textElement(material ? "m3e-heading" : "h3", item.name);
        if (material) {
          title.setAttribute("level", "3");
          title.setAttribute("variant", "title");
          title.setAttribute("size", "medium");
        }
        row.appendChild(title);
        row.appendChild(range);
        row.appendChild(copy);
        addAction(actions, "编辑", function () { setMode(item); status("", false); });
        addAction(actions, "删除", function () { remove(item); });
        row.appendChild(actions);
        list.appendChild(row);
      });
      updateControls();
    }

    function remove(item) {
      if (busy) return;
      if (deleteDialog) {
        pendingDelete = item;
        $("exam-delete-description").textContent = "删除「" + item.name + "」？";
        deleteDialog.show();
      } else if (window.confirm("删除「" + item.name + "」？")) {
        deleteRecord(item);
      }
    }

    function deleteRecord(item) {
      run("&id=eq." + encodeURIComponent(item.id), "DELETE").then(function () {
        rows = rows.filter(function (record) { return record.id !== item.id; });
        if (editing === item.id) setMode(null);
        renderList();
        status("考试节日已删除。", false);
      }).catch(function () { status("删除失败，请确认权限或稍后重试。", true); });
    }

    if (material) $("exam-save").onclick = function () { form.requestSubmit(); };
    if (deleteDialog) {
      $("exam-delete-cancel").onclick = function () { deleteDialog.hide(); };
      deleteDialog.addEventListener("closed", function () { pendingDelete = null; });
      $("exam-delete-confirm").onclick = function () {
        var item = pendingDelete;
        deleteDialog.hide();
        if (!busy && item) deleteRecord(item);
      };
    }

    form.onsubmit = function (e) {
      e.preventDefault();
      if (busy || !loaded) return;
      var title = name.value.trim(), message = greeting.value.trim();
      if (!title || !message) return status("请输入考试名称和祝福语。", true);
      var startValue = start.read(), endValue = end.read();
      if (!startValue || !endValue) {
        (startValue ? end : start).focus();
        return status("请选择开始和结束日期。", true);
      }
      var startsAt = holidays.parseLocalDateTime(startValue);
      var endsAt = holidays.parseLocalDateTime(endValue);
      if (!startsAt || !endsAt) {
        (startsAt ? end : start).focus();
        return status("请选择有效的开始和结束日期与时刻。", true);
      }
      if (endsAt <= startsAt) {
        end.focus();
        return status("结束时间必须晚于开始时间。", true);
      }
      run(editing ? "&id=eq." + encodeURIComponent(editing) : "", editing ? "PATCH" : "POST", {
        name: title, starts_at: startsAt, ends_at: endsAt, greeting: message
      }).then(function (result) {
        var saved = result[0];
        rows = rows.filter(function (item) { return item.id !== saved.id; });
        rows.push(saved);
        setMode(null);
        renderList();
        status("考试节日已保存。", false);
      }).catch(function () { status("保存失败，请确认权限或稍后重试。", true); });
    };
    $("exam-cancel").onclick = function () { setMode(null); status("", false); };

    function load() {
      status("正在读取考试节日…", false);
      return run("&order=starts_at.desc,id.asc", "GET").then(function (records) {
        rows = records;
        loaded = true;
        renderList();
        status("", false);
      }).catch(function (error) {
        status(error.status === 404 ? "考试节日服务尚未部署。" : "读取考试节日失败。", true, load);
      });
    }
    setMode(null);
    return load();
  }

  window.hsHolidayManagement = { mount: mount, status: status };

  if (!window.hs || !$("holiday-manage")) return;
  var hs = window.hs;
  var ready = hs.requireSession().then(function (session) {
    if (!session) return;
    return hs.getProfile().then(function (profile) {
      if (!profile) throw new Error("unknown role");
      if (!hs.isPublisher(profile) || profile.banned) return status("只有发布者可以管理节日。", true);
      return mount(function () { return hs.getSession().then(function (current) { return current && current.access_token; }); });
    });
  }).catch(function () {
    status("暂时无法确认你的身份。", true, function () { location.reload(); });
  });
  if (window.hsBoot) window.hsBoot.waitFor(ready);
})();
