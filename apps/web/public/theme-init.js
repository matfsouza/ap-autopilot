// Applies the saved display preferences before the first paint.
// Mirrors apply() in src/lib/preferences.ts.
(function () {
  var root = document.documentElement;
  var prefs = {};
  try {
    prefs = JSON.parse(localStorage.getItem("ap-prefs") || "{}") || {};
    if (!prefs.theme) prefs.theme = localStorage.getItem("ap-theme") || "system";
  } catch (e) {
    prefs = {};
  }
  var dark =
    prefs.theme === "dark" ||
    (prefs.theme !== "light" && matchMedia("(prefers-color-scheme: dark)").matches);
  root.dataset.theme = dark ? "dark" : "light";
  if (prefs.textSize === "large" || prefs.textSize === "larger") {
    root.setAttribute("data-text", prefs.textSize);
  }
  if (prefs.reduceMotion === true) root.setAttribute("data-motion", "reduce");
  if (prefs.moreContrast === true) root.setAttribute("data-contrast", "more");
  if (prefs.underlineLinks === true) root.setAttribute("data-underline", "true");
})();
