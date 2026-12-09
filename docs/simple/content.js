/* Native rich text and attachments for the ES5 pages. */
(function () {
  var config = window.HOMEWORK_SHOWER_CONFIG;
  var IMAGE_BUCKET = "homework-images";
  var ATTACHMENT_BUCKET = "homework-attachments";
  var MAX_ATTACHMENTS = 2;
  var MAX_BYTES = 50 * 1024 * 1024;
  var HTML_NAMESPACE = "http://www.w3.org/1999/xhtml";
  var ALLOWED = /^(P|BR|STRONG|B|EM|I|U|S|STRIKE|DEL|SPAN|DIV|UL|OL|LI|BLOCKQUOTE|PRE|CODE|H[1-6]|IMG|A)$/;
  var DISCARD = /^(SCRIPT|STYLE|TEMPLATE|IFRAME|OBJECT|EMBED|NOSCRIPT)$/;

  function publicBase(bucket) {
    return config.supabaseUrl + "/storage/v1/object/public/" + bucket + "/";
  }

  function encodePath(path) {
    var parts = String(path || "").split("/");
    if (parts.some(function (part) { return !part || part === "." || part === ".." || /\\/.test(part); })) return "";
    return parts.map(encodeURIComponent).join("/");
  }

  function safeLink(value) {
    var href = String(value || "").trim();
    return /^(https?:\/\/|mailto:)[^\s]+$/i.test(href) ? href : "";
  }

  function sanitizeHtml(html) {
    if (!html) return "";
    var template = document.createElement("template");
    template.innerHTML = html;
    var source = template.content || new DOMParser().parseFromString(html, "text/html").body;
    var output = document.createElement("div");
    function copyChildren(from, to) {
      for (var node = from.firstChild; node; node = node.nextSibling) {
        if (node.nodeType === 3) {
          to.appendChild(document.createTextNode(node.nodeValue));
          continue;
        }
        if (node.nodeType !== 1 || node.namespaceURI !== HTML_NAMESPACE || DISCARD.test(node.tagName)) continue;
        if (!ALLOWED.test(node.tagName)) {
          copyChildren(node, to);
          continue;
        }
        var clean = document.createElement(node.tagName === "STRIKE" ? "s" : node.tagName);
        if (node.tagName === "IMG") {
          var src = node.getAttribute("src") || "";
          if (src.indexOf(publicBase(IMAGE_BUCKET)) !== 0 &&
              !/^data:image\/(png|jpeg|gif|webp);base64,[a-z0-9+/=\s]+$/i.test(src)) continue;
          clean.setAttribute("src", src);
          clean.setAttribute("alt", node.getAttribute("alt") || "");
        } else if (node.tagName === "A") {
          var href = safeLink(node.getAttribute("href"));
          if (href) {
            clean.setAttribute("href", href);
            clean.setAttribute("target", "_blank");
            clean.setAttribute("rel", "noopener noreferrer");
          }
          if (node.hasAttribute("title")) clean.setAttribute("title", node.getAttribute("title"));
        }
        copyChildren(node, clean);
        to.appendChild(clean);
      }
    }
    copyChildren(source, output);
    return output.innerHTML;
  }

  function randomName() {
    var bytes = new Uint8Array(16);
    (window.crypto || window.msCrypto).getRandomValues(bytes);
    return Array.prototype.map.call(bytes, function (value) {
      return ("0" + value.toString(16)).slice(-2);
    }).join("");
  }

  function compressImage(file) {
    return new Promise(function (resolve, reject) {
      if (file.size > 12 * 1024 * 1024) return reject(new Error("图片不能超过 12 MB。"));
      var reader = new FileReader();
      reader.onerror = function () { reject(new Error("读取图片失败。")); };
      reader.onload = function () {
        var image = new Image();
        image.onerror = function () { reject(new Error("浏览器无法读取这个图片格式。")); };
        image.onload = function () {
          try {
            var scale = Math.min(1, 1280 / Math.max(image.width, image.height));
            var canvas = document.createElement("canvas");
            canvas.width = Math.max(1, Math.round(image.width * scale));
            canvas.height = Math.max(1, Math.round(image.height * scale));
            canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
            var png = file.type === "image/png";
            canvas.toBlob(function (blob) {
              if (!blob || blob.size > 5 * 1024 * 1024) return reject(new Error("图片处理失败或压缩后超过 5 MB。"));
              resolve({ blob: blob, ext: png ? "png" : "jpg" });
            }, png ? "image/png" : "image/jpeg", 0.8);
          } catch (error) { reject(error); }
        };
        image.src = String(reader.result || "");
      };
      reader.readAsDataURL(file);
    });
  }

  var TOOLS = [
    ["bold", "加粗", "M6 4h7a4 4 0 0 1 2.6 7A4.5 4.5 0 0 1 13.5 20H6zm3 3v3h4a1.5 1.5 0 0 0 0-3zm0 6v4h4.5a2 2 0 0 0 0-4z"],
    ["italic", "斜体", "M10 4h9v2h-3.2l-5.6 12H13v2H4v-2h3.2l5.6-12H10z"],
    ["underline", "下划线", "M6 3h2v8a4 4 0 0 0 8 0V3h2v8a6 6 0 0 1-12 0zm-1 17h14v2H5z"],
    ["insertUnorderedList", "无序列表", "M4 5a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3zm0 6a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3zm0 6a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3zM8 6h13v2H8zm0 6h13v2H8zm0 6h13v2H8z"],
    ["insertOrderedList", "有序列表", "M3 3h3v5H5V4H3zm0 7h3v3H4v1h2v1H3v-3h2v-1H3zm0 7h3v5H3v-1h2v-1H4v-1h1v-1H3zM9 5h12v2H9zm0 7h12v2H9zm0 7h12v2H9z"],
    ["createLink", "插入链接", "M7 7h4v2H7a3 3 0 0 0 0 6h4v2H7A5 5 0 1 1 7 7zm6 0h4a5 5 0 1 1 0 10h-4v-2h4a3 3 0 0 0 0-6h-4zm-5 4h8v2H8z"],
    ["insertImage", "插入图片", "M3 4h18v16H3zm2 2v12h14V6zm2 10 3-4 2.5 3 2-2.5L18 16zm1-8a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3z"],
    ["removeFormat", "清除格式", "m3 4 17 17 1.4-1.4L4.4 2.6zM9 4h11v2h-4l-1.7 4.1-1.5-1.5L14 6H11zm2 10.6L8.7 20H6.5l3-7z"]
  ];

  window.hsSimpleContent = function (options) {
    var escape = options.escape;
    var api = options.api;

    function storageRequest(path, method, body, type) {
      return options.accessSession().then(function (current) {
        if (!current) throw new Error("请重新登录。");
        return fetch(config.supabaseUrl + "/storage/v1/object/" + path, {
          method: method,
          headers: {
            apikey: config.supabaseKey,
            Authorization: "Bearer " + current.accessToken,
            "Content-Type": type || "application/json"
          },
          body: body
        }).then(function (response) {
          return response.text().then(function (text) {
            if (!response.ok) throw new Error(options.readError(text, response.status));
            return text ? JSON.parse(text) : null;
          });
        });
      });
    }

    function upload(bucket, path, blob) {
      return storageRequest(bucket + "/" + encodePath(path), "POST", blob, blob.type || "application/octet-stream");
    }

    function richHtml(row) {
      return sanitizeHtml(row && row.content_html) ||
        escape(row && row.content).replace(/\r?\n/g, "<br>");
    }

    function editorMarkup(id) {
      return '<div class="simple-editor"><span id="' + id + '-label">内容</span>' +
        '<div class="simple-toolbar" role="group" aria-label="文字格式">' +
        TOOLS.map(function (tool) {
          return '<button type="button" data-command="' + tool[0] + '" aria-label="' + tool[1] + '" title="' + tool[1] +
            '"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path fill="currentColor" d="' +
            tool[2] + '"/></svg></button>';
        }).join("") + '</div><div class="simple-edit-area simple-rich" id="' + id +
        '" contenteditable="true" role="textbox" aria-multiline="true" aria-labelledby="' + id + '-label"></div>' +
        '<input type="file" class="simple-image-input" accept="image/*" hidden></div>';
    }

    function bindEditor(root, row, report, onBusy) {
      var editor = root.querySelector(".simple-edit-area");
      var toolbar = root.querySelector(".simple-toolbar");
      var fileInput = root.querySelector(".simple-image-input");
      var selection = null;
      var pending = false;
      editor.innerHTML = richHtml(row);

      function rememberSelection() {
        var current = window.getSelection();
        if (current.rangeCount && editor.contains(current.getRangeAt(0).commonAncestorContainer)) {
          selection = current.getRangeAt(0).cloneRange();
        }
      }
      function restoreSelection(range) {
        editor.focus();
        if (!range || !editor.contains(range.commonAncestorContainer)) {
          range = document.createRange();
          range.selectNodeContents(editor);
          range.collapse(false);
        }
        var current = window.getSelection();
        current.removeAllRanges();
        current.addRange(range);
      }
      ["blur", "mouseup", "touchend", "keyup", "input"].forEach(function (event) {
        editor.addEventListener(event, rememberSelection);
      });
      toolbar.onmousedown = function (event) { if (event.button === 0) event.preventDefault(); };
      toolbar.onclick = function (event) {
        var button = options.closest(event.target, "[data-command]", toolbar);
        if (!button || !document.execCommand) return;
        rememberSelection();
        var command = button.getAttribute("data-command");
        if (command === "insertImage") {
          if (pending) return;
          fileInput.value = "";
          fileInput.click();
          return;
        }
        var value = null;
        if (command === "createLink") {
          var typed = window.prompt("输入链接地址", "https://");
          if (!typed) return;
          value = safeLink(typed);
          if (!value) return report("请输入有效的 HTTP、HTTPS 或邮件链接。", true);
        }
        restoreSelection(selection);
        document.execCommand("styleWithCSS", false, false);
        if (command === "createLink" && window.getSelection().isCollapsed) {
          document.execCommand("insertHTML", false, sanitizeHtml('<a href="' + escape(value) + '">' + escape(value) + "</a>"));
        } else document.execCommand(command, false, value);
        rememberSelection();
      };

      function insertImage(file) {
        if (!file || pending) return;
        var range = selection;
        pending = true;
        onBusy(true);
        report("正在处理图片…", false);
        Promise.resolve().then(function () { return compressImage(file); }).then(function (image) {
          var path = options.today() + "/" + randomName() + "." + image.ext;
          return upload(IMAGE_BUCKET, path, image.blob).then(function () {
            restoreSelection(range);
            document.execCommand("insertHTML", false, '<img src="' + escape(publicBase(IMAGE_BUCKET) + path) +
              '" alt="' + escape(file.name || "图片") + '">');
            rememberSelection();
            report("已插入图片。", false);
          });
        }).catch(function (error) { report("插入图片失败：" + error.message, true); }).then(function () {
          pending = false;
          onBusy(false);
        });
      }
      fileInput.onchange = function () { insertImage(this.files && this.files[0]); };
      editor.onpaste = function (event) {
        event.preventDefault();
        if (!event.clipboardData || !document.execCommand) return;
        var html = sanitizeHtml(event.clipboardData.getData("text/html"));
        var text = event.clipboardData.getData("text/plain");
        if (html || text) document.execCommand("insertHTML", false, html || escape(text).replace(/\r?\n/g, "<br>"));
        else {
          var file = event.clipboardData.files && event.clipboardData.files[0];
          rememberSelection();
          if (file && /^image\//i.test(file.type)) insertImage(file);
        }
      };
      editor.ondrop = function (event) { event.preventDefault(); };
      return {
        read: function () {
          var html = sanitizeHtml(editor.innerHTML);
          var text = (editor.innerText || editor.textContent || "").replace(/\u00a0/g, " ").trim();
          return text || /<img\b/.test(html) ? { text: text, html: html } : null;
        }
      };
    }

    function formatBytes(size) {
      if (size < 1024) return size + " B";
      if (size < 1048576) return (size / 1024).toFixed(1) + " KB";
      return (size / 1048576).toFixed(1) + " MB";
    }

    function readAttachments(ids) {
      if (!ids.length) return Promise.resolve(Object.create(null));
      return api("rpc/list_attachments", { method: "POST", body: { p_ids: ids } }).then(function (data) {
        var groups = Object.create(null);
        (data || []).forEach(function (item) {
          var key = String(item.homework_id);
          if (!groups[key]) groups[key] = [];
          groups[key].push(item);
        });
        return groups;
      });
    }

    function renderAttachments(list) {
      return (list || []).map(function (item) {
        var path = encodePath(item.storage_path);
        if (!path) return "";
        var url = publicBase(ATTACHMENT_BUCKET) + path;
        var name = item.file_name || "附件";
        return '<div class="simple-attachment">' +
          '<a href="' + escape(url + "?download=" + encodeURIComponent(name)) +
          '" download="' + escape(name) + '">' +
          options.icon("download", 18) + '<span>' + escape(name) + "</span>" +
          (item.byte_size ? '<small>' + formatBytes(item.byte_size) + "</small>" : "") + "</a>" +
          (/^audio\//i.test(item.mime_type) ? '<audio controls preload="none" src="' + escape(url) +
            '" aria-label="' + escape(name) + '"></audio>' : "") + "</div>";
      }).join("");
    }

    function bindAttachments(root, id) {
      var list = root.querySelector(".simple-attachment-draft");
      var add = root.querySelector(".simple-attachment-add");
      var input = root.querySelector(".simple-attachment-input");
      var status = root.querySelector(".simple-attachment-status");
      var loading = !!id;
      var locked = false;
      var unavailable = false;
      var saved = [];
      var draft = [];

      function render() {
        add.disabled = loading || locked || unavailable || draft.length >= MAX_ATTACHMENTS;
        list.innerHTML = draft.map(function (item, index) {
          return '<li><span>' + escape(item.file_name) + '</span><small>' + formatBytes(item.byte_size) +
            '</small><button type="button" data-remove="' + index + '" aria-label="移除 ' + escape(item.file_name) +
            '" title="移除附件"' + (locked ? " disabled" : "") + ">" + options.icon("trash", 18) + "</button></li>";
        }).join("");
      }
      add.onclick = function () { input.value = ""; input.click(); };
      input.onchange = function () {
        var file = this.files && this.files[0];
        if (!file || add.disabled) return;
        if (file.size > MAX_BYTES) {
          status.textContent = "附件不能超过 50 MB（当前 " + formatBytes(file.size) + "）。";
          return;
        }
        draft.push({
          file: file,
          file_name: file.name || "附件",
          mime_type: file.type || "application/octet-stream",
          byte_size: file.size
        });
        status.textContent = "";
        render();
      };
      list.onclick = function (event) {
        var button = options.closest(event.target, "[data-remove]", list);
        if (!button || locked) return;
        draft.splice(Number(button.getAttribute("data-remove")), 1);
        render();
        (add.disabled ? list.querySelector("button") : add).focus();
      };
      if (loading) {
        status.textContent = "正在读取附件…";
        readAttachments([Number(id)]).then(function (groups) {
          saved = groups[String(id)] || [];
          draft = saved.slice();
          status.textContent = "";
        }).catch(function () {
          unavailable = true;
          status.textContent = "无法读取已有附件。内容仍可保存，附件不会改动。";
        }).then(function () { loading = false; render(); });
      }
      render();

      function writeRow(path, method, body) {
        return api(path, { method: method, body: body, prefer: "return=representation" }).then(function (data) {
          if (!data || !data.length) throw new Error("附件记录没有更新，请检查作业编辑权限。");
          return data[0];
        });
      }
      function save(id) {
        if (loading || unavailable) return Promise.resolve();
        var work = Promise.resolve();
        saved.slice().forEach(function (item) {
          if (draft.indexOf(item) !== -1) return;
          work = work.then(function () {
            return writeRow("homework_attachments?id=eq." + item.id, "DELETE").then(function () {
              saved.splice(saved.indexOf(item), 1);
            });
          });
        });
        draft.forEach(function (item, position) {
          work = work.then(function () {
            if (item.id) {
              if (item.slot_index === position) return;
              return writeRow("homework_attachments?id=eq." + item.id, "PATCH", { slot_index: position })
                .then(function () { item.slot_index = position; });
            }
            var ready = Promise.resolve();
            if (!item.storage_path) {
              var match = /\.([a-z0-9]{1,8})$/i.exec(item.file_name);
              var path = "attachments/" + options.today() + "/" + randomName() + (match ? "." + match[1].toLowerCase() : "");
              ready = upload(ATTACHMENT_BUCKET, path, item.file).then(function () { item.storage_path = path; });
            } else {
              // A retry after a lost insert response must not produce a second metadata row.
              ready = readAttachments([Number(id)]).then(function (groups) {
                var existing = (groups[String(id)] || []).filter(function (row) { return row.storage_path === item.storage_path; })[0];
                if (existing) {
                  item.id = existing.id;
                  item.slot_index = existing.slot_index;
                  saved.push(item);
                }
              });
            }
            return ready.then(function () {
              if (item.id) return;
              return writeRow("homework_attachments", "POST", {
                homework_id: Number(id), storage_path: item.storage_path, file_name: item.file_name,
                mime_type: item.mime_type, byte_size: item.byte_size, slot_index: position
              }).then(function (row) { item.id = row.id; item.slot_index = position; saved.push(item); });
            });
          });
        });
        return work;
      }
      return {
        setLocked: function (value) { locked = value; render(); },
        save: save
      };
    }

    function purgeImages(days) {
      var count = 0;
      var chain = Promise.resolve();
      days.filter(function (day, i) { return /^\d{4}-\d{2}-\d{2}$/.test(day) && days.indexOf(day) === i; }).forEach(function (day) {
        chain = chain.then(function () {
          return storageRequest("list/" + IMAGE_BUCKET, "POST", JSON.stringify({ prefix: day, limit: 1000 }))
            .then(function (files) {
              var paths = (files || []).filter(function (file) { return file.id && file.name; })
                .map(function (file) { return day + "/" + file.name; });
              if (!paths.length) return;
              return storageRequest(IMAGE_BUCKET, "DELETE", JSON.stringify({ prefixes: paths }))
                .then(function () { count += paths.length; });
            }).catch(function (error) {
              if (window.console) console.warn("[简版] 清理旧图片失败：", error.message);
            });
        });
      });
      return chain.then(function () { return count; });
    }

    return {
      sanitizeHtml: sanitizeHtml, richHtml: richHtml, editorMarkup: editorMarkup, bindEditor: bindEditor,
      readAttachments: readAttachments, renderAttachments: renderAttachments, bindAttachments: bindAttachments,
      purgeImages: purgeImages
    };
  };
})();
