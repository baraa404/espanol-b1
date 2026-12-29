(function () {
  var key = "esb1-appearance";
  var root = document.documentElement;
  var mq = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
  function valid(v) { return v === "light" || v === "dark" || v === "system"; }
  var choice = "system";
  try { var saved = localStorage.getItem(key); if (valid(saved)) choice = saved; } catch (e) {}

  function apply() {
    var dark = choice === "dark" || (choice === "system" && !!mq && mq.matches);
    var scheme = dark ? "dark" : "light";
    root.setAttribute("data-appearance", scheme);
    root.style.colorScheme = scheme;
    document.querySelector('meta[name="color-scheme"]').setAttribute("content", scheme);
    document.querySelector('meta[name="theme-color"]').setAttribute("content", dark ? "#000000" : "#f2f2f7");
    try {
      if (window.EspanolNative && typeof window.EspanolNative.setAppearance === "function") {
        window.EspanolNative.setAppearance(dark);
      }
    } catch (e) {}
    var buttons = document.querySelectorAll("[data-appearance-choice]");
    for (var i = 0; i < buttons.length; i++) {
      buttons[i].setAttribute("aria-pressed", String(buttons[i].getAttribute("data-appearance-choice") === choice));
    }
  }
  apply();

  function onSystemChange() { if (choice === "system") apply(); }
  if (mq) {
    if (mq.addEventListener) mq.addEventListener("change", onSystemChange);
    else if (mq.addListener) mq.addListener(onSystemChange);
  }
  window.addEventListener("storage", function (e) {
    if (e.key === key || e.key === null) {
      choice = valid(e.newValue) ? e.newValue : "system";
      apply();
    }
  });
  document.addEventListener("DOMContentLoaded", function () {
    apply();
    var buttons = document.querySelectorAll("[data-appearance-choice]");
    for (var i = 0; i < buttons.length; i++) {
      buttons[i].addEventListener("click", function () {
        choice = this.getAttribute("data-appearance-choice");
        try { localStorage.setItem(key, choice); } catch (e) {}
        apply();
      });
    }
  });
})();
