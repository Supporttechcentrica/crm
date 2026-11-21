(function () {
  var key = "finance-crm:theme";
  var choice = "system";
  try {
    var stored = window.localStorage.getItem(key);
    if (stored === "light" || stored === "dark" || stored === "system") {
      choice = stored;
    }
  } catch (_) {}

  var dark = false;
  try {
    dark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  } catch (_) {}
  var resolved = choice === "system" ? (dark ? "dark" : "light") : choice;
  document.documentElement.dataset.theme = resolved;
  document.documentElement.style.colorScheme = resolved;
  var meta = document.querySelector('meta[name="theme-color"]');
  if (meta)
    meta.setAttribute("content", resolved === "dark" ? "#121821" : "#fafbfc");
})();
