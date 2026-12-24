(() => {
  const root = document.documentElement;
  const themeLabel = document.querySelector("#theme-label");
  const toggle = document.querySelector("#theme-toggle");
  function showTheme() {
    themeLabel.textContent = root.dataset.theme === "dark" ? "NIGHT" : "DAY";
  }
  showTheme();
  window.addEventListener("pageshow", event => {
    if (!event.persisted) return;
    try { root.dataset.theme = localStorage.getItem("caesar_theme") || root.dataset.theme; } catch {}
    showTheme();
  });
  toggle.addEventListener("click", () => {
    root.dataset.theme = root.dataset.theme === "dark" ? "light" : "dark";
    try { localStorage.setItem("caesar_theme", root.dataset.theme); } catch {}
    showTheme();
  });

  window.addEventListener("keydown", event => {
    if (
      !document.querySelector("dialog[open]") &&
      !event.target?.closest?.("input, textarea, select, [contenteditable]") &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey &&
      event.key.toLowerCase() === "t"
    ) {
      toggle.click();
    }
  });
})();
