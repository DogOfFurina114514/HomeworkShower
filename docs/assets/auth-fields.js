/* 登录与注册共用。空值只在提交时提示，输入中的格式问题立即反馈。 */
(function () {
  if (window.hsAuthFields) return;
  window.hsAuthFields = function (email, password, confirm) {
    var fields = [];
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
      // M3E 在 change 时会自动校验 required；改由本表单决定何时检查空值。
      input.required = false;
      input.setAttribute("aria-required", "true");
      function validate(submitting) {
        var text = "";
        if (!field.hidden) {
          if (input.value) text = check(input.value);
          else if (submitting) text = empty;
        }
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
      return email.validity.typeMismatch || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) ? "请输入有效的邮箱地址。" : "";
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
