/**
 * 发布页：把桌面端导出的 JSON 整份发布到某一天（仅发布者）
 *
 * 组件用 M3E，与桌面端同款；按钮是自定义元素，因此提交逻辑挂在 click 上，
 * 同时保留表单的 submit 事件以便在输入框里按回车也能提交。
 */
(function () {
  const { client } = hs;
  const pageScope = window.hsBoot && window.hsBoot.page;

  function pageListen(target, type, handler, options) {
    if (pageScope && pageScope.on) pageScope.on(target, type, handler, options);
    else target.addEventListener(type, handler, options);
  }

  const gateEl = document.getElementById("gate");
  const formEl = document.getElementById("publish-form");
  const dateInput = document.getElementById("publish-date");
  const fileInput = document.getElementById("publish-file");
  const fileButton = document.getElementById("publish-file-button");
  const fileName = document.getElementById("publish-file-name");
  const textarea = document.getElementById("publish-json");
  const submitButton = document.getElementById("publish-submit");
  const messageEl = document.getElementById("message");
  const previewEl = document.getElementById("preview");
  const backButton = document.getElementById("back-button");

  const dropOverlay = document.createElement("div");
  dropOverlay.className = "publish-drop-overlay";
  dropOverlay.id = "publish-drop-overlay";
  dropOverlay.hidden = true;
  dropOverlay.setAttribute("aria-hidden", "true");
  dropOverlay.innerHTML = `
    <div class="publish-drop-overlay__card">
      <svg class="publish-drop-overlay__icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path fill="currentColor" d="M9 16h6v-6h4l-7-7-7 7h4Zm-4 2h14v2H5Z" />
      </svg>
      <strong class="publish-drop-overlay__title">松开以添加</strong>
      <span class="publish-drop-overlay__hint">JSON 文件</span>
    </div>`;
  document.body.appendChild(dropOverlay);
  if (pageScope && pageScope.add) {
    pageScope.add(() => dropOverlay.remove());
  }

  function showMessage(text, isError = true) {
    messageEl.textContent = text;
    messageEl.classList.toggle("status--error", isError);
    messageEl.hidden = !text;
  }

  function summarize(payload) {
    const subjects = Array.isArray(payload?.subjects) ? payload.subjects : null;
    if (!subjects) return null;
    let homeworkCount = 0;
    const lines = subjects.map((subject) => {
      const count = Array.isArray(subject.homeworks) ? subject.homeworks.length : 0;
      homeworkCount += count;
      return `${subject.subject || "其它"}：${count} 条`;
    });
    return { subjectCount: subjects.length, homeworkCount, lines };
  }

  function readFile(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = () => reject(new Error("读取文件失败"));
      reader.readAsText(file, "utf-8");
    });
  }

  let fileReadGeneration = 0;
  async function importFile(file) {
    if (!file) return;
    const generation = ++fileReadGeneration;
    fileButton.setAttribute("disabled", "");
    fileName.textContent = "正在读取文件…";
    fileName.title = "";
    try {
      const text = await readFile(file);
      if (generation !== fileReadGeneration) return;
      textarea.value = text;
      fileName.textContent = file.name || "已添加文件";
      fileName.title = file.name || "";
      updatePreview();
      showMessage("");
    } catch (error) {
      if (generation !== fileReadGeneration) return;
      fileName.textContent = "读取失败，请重新选择";
      showMessage(error.message);
    } finally {
      if (generation === fileReadGeneration) fileButton.removeAttribute("disabled");
    }
  }

  function updatePreview() {
    const text = textarea.value.trim();
    if (!text) {
      previewEl.hidden = true;
      return;
    }
    try {
      const summary = summarize(JSON.parse(text));
      previewEl.textContent = summary
        ? `共 ${summary.homeworkCount} 条作业 / ${summary.subjectCount} 个科目：${summary.lines.join("、")}`
        : "JSON 里没有 subjects 数组，可能不是桌面端导出的作业文件。";
      previewEl.classList.remove("status--error");
      previewEl.hidden = false;
    } catch (error) {
      previewEl.textContent = `JSON 解析失败：${error.message}`;
      previewEl.classList.add("status--error");
      previewEl.hidden = false;
    }
  }

  async function doPublish() {
    const date = dateInput.value;
    if (!date) {
      showMessage("请选择这批作业归属的日期。");
      return;
    }

    let payload;
    try {
      payload = JSON.parse(textarea.value);
    } catch (error) {
      showMessage(`JSON 解析失败：${error.message}`);
      return;
    }

    submitButton.setAttribute("disabled", "");
    showMessage("正在发布…", false);

    const { data, error } = await client.rpc("publish_homeworks", { p_payload: payload, p_published_on: date });

    submitButton.removeAttribute("disabled");
    if (error) {
      showMessage(
        String(error.message || "").includes("只有发布者")
          ? "发布失败：只有发布者可以发布作业。"
          : `发布失败：${error.message}`,
      );
      return;
    }

    const removed = data?.pruned?.removedDays || 0;

    // 数据库那边已经整天删掉了记录，这里把对应那天的图片也从桶里删掉
    const purgeDates = [
      ...new Set([...(data?.imagePurgeDates || []), ...(data?.pruned?.removedDates || [])]),
    ];
    let removedImages = 0;
    for (const day of purgeDates) {
      try {
        const { data: files } = await client.storage.from("homework-images").list(day, { limit: 1000 });
        if (!files || !files.length) continue;
        const paths = files.map((file) => `${day}/${file.name}`);
        const { error: removeError } = await client.storage.from("homework-images").remove(paths);
        if (!removeError) removedImages += paths.length;
      } catch (error) {
        console.warn("清理图片失败", day, error);
      }
    }

    const imageUsage = data?.imageUsage;
    const imageInfo = imageUsage ? ` 图片占用 ${Math.round((imageUsage.totalBytes || 0) / 1048576)} MB / 900 MB。` : "";
    showMessage(
      `发布成功：${date} 共 ${data.homeworkCount} 条作业 / ${data.subjectCount} 个科目（批号 ${data.batchId}）。` +
        (removed ? ` 数据库超限，已删除最旧的 ${removed} 天记录。` : "") +
        (removedImages ? ` 同时清理了 ${removedImages} 张过期图片。` : "") +
        imageInfo,
      false,
    );
    hs.toast("作业已发布");
  }

  fileInput.addEventListener("change", () => {
    const file = fileInput.files && fileInput.files[0];
    if (!file) return;
    void importFile(file);
  });

  fileButton.addEventListener("click", () => {
    // 允许连续选择同一个文件，否则原生 input 不会再触发 change。
    fileInput.value = "";
    fileInput.click();
  });

  let dragDepth = 0;
  function hasDraggedFiles(event) {
    const transfer = event.dataTransfer;
    if (!transfer) return false;
    if (transfer.files && transfer.files.length) return true;
    const items = transfer.items;
    if (items) {
      for (let index = 0; index < items.length; index += 1) {
        if (items[index].kind === "file") return true;
      }
    }
    const types = transfer.types;
    if (types) {
      for (let index = 0; index < types.length; index += 1) {
        if (String(types[index]).toLowerCase() === "files") return true;
      }
    }
    return false;
  }

  function setDropOverlayVisible(visible) {
    dropOverlay.hidden = !visible;
    dropOverlay.setAttribute("aria-hidden", String(!visible));
  }

  function clearDragState() {
    dragDepth = 0;
    setDropOverlayVisible(false);
  }

  pageListen(document, "dragenter", (event) => {
    if (!hasDraggedFiles(event)) return;
    event.preventDefault();
    dragDepth += 1;
    setDropOverlayVisible(true);
  });

  pageListen(document, "dragover", (event) => {
    if (!hasDraggedFiles(event)) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
    if (dropOverlay.hidden) {
      dragDepth = Math.max(dragDepth, 1);
      setDropOverlayVisible(true);
    }
  });

  pageListen(document, "dragleave", (event) => {
    if (dropOverlay.hidden) return;
    if (!event.relatedTarget) {
      clearDragState();
      return;
    }
    dragDepth = Math.max(0, dragDepth - 1);
    if (!dragDepth) setDropOverlayVisible(false);
  });

  pageListen(document, "drop", (event) => {
    if (!hasDraggedFiles(event)) return;
    event.preventDefault();
    clearDragState();
    const file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0];
    if (file) void importFile(file);
  });

  textarea.addEventListener("input", updatePreview);
  submitButton.addEventListener("click", () => void doPublish());
  formEl.addEventListener("submit", (event) => {
    event.preventDefault();
    void doPublish();
  });
  if (backButton) backButton.addEventListener("click", () => hs.navigate("./"));

  const ready = (async () => {
    const session = await hs.requireSession();
    if (!session) return;

    const profile = await hs.getProfile();
    if (!hs.isPublisher(profile)) {
      // 不是发布者：当作页面不存在，直接跳 404
      hs.navigate(hs.pageUrl("404"), { replace: true });
      return;
    }

    gateEl.hidden = true;
    formEl.hidden = false;
    dateInput.value = hs.todayString();
  })();
  window.hsBoot?.waitFor(ready);
})();




