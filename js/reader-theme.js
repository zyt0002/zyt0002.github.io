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

  const menuToggle = document.querySelector("#menu-toggle");
  const mobileNav = document.querySelector("#mobile-nav");
  function setMobileMenu(open) {
    if (!menuToggle || !mobileNav) return;
    menuToggle.classList.toggle("is-open", open);
    menuToggle.setAttribute("aria-expanded", String(open));
    mobileNav.classList.toggle("hidden", !open);
  }
  menuToggle?.addEventListener("click", event => {
    event.stopPropagation();
    setMobileMenu(mobileNav.classList.contains("hidden"));
  });
  mobileNav?.querySelectorAll("a").forEach(link => {
    link.addEventListener("click", () => setMobileMenu(false));
  });
  document.addEventListener("click", event => {
    if (!mobileNav || mobileNav.classList.contains("hidden")) return;
    if (!mobileNav.contains(event.target) && !menuToggle?.contains(event.target)) {
      setMobileMenu(false);
    }
  });
  window.addEventListener("resize", () => {
    if (window.innerWidth > 820) setMobileMenu(false);
  });

  window.addEventListener("keydown", event => {
    if (event.key === "Escape") {
      setMobileMenu(false);
      return;
    }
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
