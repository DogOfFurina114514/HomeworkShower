/* 登录与注册共用。仅提交时显示错误，输入时只清除已修正的提示。 */
(function () {
  if (window.hsAuthFields) return;
  window.hsAuthFields = function (email, password, confirm) {
    var fields = [];
    // 用独立控件保留浏览器的邮箱格式检查，避免 M3E 在失焦时提前标红。
    var emailCheck = document.createElement("input");
    emailCheck.type = "email";
    function add(input, empty, check) {
      if (!input) return;
      var field = input.parentNode;
      var material = field.tagName === "M3E-FORM-FIELD";
      var row = document.createElement("span");
      row.className = "auth-field-error";
      var reason = document.createElement("span");
      reason.id = input.id + "-error";
      reason.setAttribute("aria-live", "polite");
      row.appendChild(reason);
      if (material) field.parentNode.appendChild(row);
      else field.appendChild(row);
      if (input === email) {
        input.type = "text";
        input.setAttribute("inputmode", "email");
        input.setAttribute("autocapitalize", "none");
        input.spellcheck = false;
      }
      input.removeAttribute("minlength");
      input.required = false;
      input.setAttribute("aria-required", "true");
      var shown = "";
      function validate(submitting) {
        if (!submitting && !shown) return true;
        var error = field.hidden ? "" : input.value ? check(input.value) : empty;
        // 改完空值后即使格式仍有误，也要等下一次提交才显示新的原因。
        var text = submitting || error === shown ? error : "";
        shown = text;
        input.setCustomValidity(text);
        if (material) field.notifyControlStateChange(true);
        input.setAttribute("aria-invalid", text ? "true" : "false");
        field.classList.toggle("has-error", !!text);
        if (text) {
          input.setAttribute("aria-describedby", reason.id);
          if (reason.textContent !== text) reason.textContent = text;
        } else input.removeAttribute("aria-describedby");
        row.classList.toggle("is-visible", !!text);
        reason.setAttribute("aria-hidden", text ? "false" : "true");
        return !text;
      }
      input.addEventListener("input", function () { validate(false); });
      input.addEventListener("change", function () { validate(false); });
      fields.push({ input: input, validate: validate });
      return validate;
    }

    var checkEmail = add(email, "请输入邮箱。", function (value) {
      value = value.trim();
      emailCheck.value = value;
      return emailCheck.validity.typeMismatch || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) ? "请输入有效的邮箱地址。" : "";
    });
    add(password, "请输入密码。", function (value) {
      return confirm && !confirm.parentNode.hidden && value.length < 8 ? "密码至少需要 8 位。" : "";
    });
    var checkConfirm = add(confirm, "请再次输入密码。", function (value) {
      return value !== password.value ? "两次输入的密码不一致。" : "";
    });
    if (confirm) {
      function comparePasswords() {
        if (confirm.value) checkConfirm(false);
      }
      password.addEventListener("input", comparePasswords);
      password.addEventListener("change", comparePasswords);
    }

    function validateFields(submitting) {
      var first = null;
      fields.forEach(function (field) {
        if (!field.validate(submitting) && !first) first = field.input;
      });
      if (first && submitting) first.focus();
      return !first;
    }
    validateFields.email = checkEmail;
    return validateFields;
  };
})();
