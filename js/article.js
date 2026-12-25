(() => {
  const root = document.documentElement;
  const progress = document.querySelector("#progress");
  const reading = document.querySelector("#reading");
  const percent = reading.querySelector("b");
  const prose = document.querySelector(".prose");
  const toc = document.querySelector(".toc");
  const sections = Array.from(document.querySelectorAll(".toc a"), link => ({
    link, heading: document.getElementById(link.hash.slice(1))
  }));
  if (toc) {
    const wide = matchMedia("(min-width: 1100px)");
    const setLayout = () => { toc.open = wide.matches; };
    setLayout();
    wide.addEventListener("change", setLayout);
    toc.addEventListener("click", event => {
      if (!wide.matches && event.target.closest("a")) toc.open = false;
    });
  }
  reading.hidden = false;
  let active;
  function updateProgress() {
    // 正文末行进入视口即读完，不计入页尾的文章推荐。
    const total = prose.getBoundingClientRect().bottom + scrollY - root.clientHeight;
    const ratio = total <= 0 ? 1 : Math.min(1, Math.max(0, scrollY / total));
    const current = sections.findLast(item => item.heading.getBoundingClientRect().top <= 112);
    progress.style.transform = "scaleX(" + ratio + ")";
    const label = Math.floor(ratio * 100) + "%";
    if (percent.textContent !== label) percent.textContent = label;
    if (active === current) return;
    active?.link.removeAttribute("aria-current");
    active = current;
    active?.link.setAttribute("aria-current", "location");
  }
  updateProgress();
  window.addEventListener("scroll", updateProgress, { passive: true });
  window.addEventListener("resize", updateProgress);
  new ResizeObserver(updateProgress).observe(document.body);

  // 用正文块及块内比例定位，跨窗口大小恢复时比绝对滚动距离更可靠。
  const key = "caesar_reading:" + location.pathname;
  const resume = document.querySelector(".resume");
  const continueButton = document.querySelector("#continue-reading");
  const blocks = prose.children;
  let saved;
  try { saved = JSON.parse(localStorage.getItem(key)); } catch {}
  function forget() {
    resume.hidden = true;
    try { localStorage.removeItem(key); } catch {}
  }
  if (!location.hash && saved?.percent > 0 && saved.percent < 100 && blocks[saved.index]) {
    continueButton.textContent = `继续上次阅读 · ${saved.percent}% ↓`;
    resume.hidden = false;
    continueButton.addEventListener("click", () => {
      resume.hidden = true;
      const block = blocks[saved.index];
      const rect = block.getBoundingClientRect();
      window.scrollBy(0, rect.top + saved.offset * rect.height - 96);
    });
    document.querySelector("#forget-reading").addEventListener("click", forget);
  }
  let saveTimer;
  function remember() {
    clearTimeout(saveTimer);
    const value = parseInt(percent.textContent, 10);
    if (!resume.hidden || !value) return;
    if (value >= 100) return forget();
    const index = [...blocks].findLastIndex(el => el.getBoundingClientRect().top <= 96);
    if (index < 0) return;
    const rect = blocks[index].getBoundingClientRect();
    const offset = Math.min(1, (96 - rect.top) / Math.max(1, rect.height));
    try { localStorage.setItem(key, JSON.stringify({ index, offset, percent: value })); } catch {}
  }
  window.addEventListener("scroll", () => {
    if (scrollY > 160 || location.hash) resume.hidden = true;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(remember, 300);
  }, { passive: true });
  window.addEventListener("pagehide", remember);

  function copyButton(button, read) {
    if (!button) return;
    const label = button.innerHTML;
    let timer;
    button.hidden = false;
    button.setAttribute("aria-live", "polite");
    button.addEventListener("click", async () => {
      const value = read();
      try {
        await navigator.clipboard.writeText(value);
        button.textContent = "已复制";
        button.classList.add("is-copied");
        clearTimeout(timer);
        timer = setTimeout(() => {
          button.innerHTML = label;
          button.classList.remove("is-copied");
        }, 1600);
      } catch {
        window.prompt("请手动复制", value);
      }
    });
  }
  copyButton(document.querySelector("#share"), () => location.origin + location.pathname);
  document.querySelectorAll(".copy-permalink").forEach(btn => {
    copyButton(btn, () => btn.dataset.copyUrl || location.origin + location.pathname);
  });

  prose.querySelectorAll(":is(h1,h2,h3,h4,h5,h6)[id]").forEach(heading => {
    const button = document.createElement("button");
    button.className = "copy-section";
    button.type = "button";
    button.title = "复制章节链接";
    button.setAttribute("aria-label", button.title + " " + heading.textContent);
    button.innerHTML = '<svg width="17" height="17" viewBox="0 0 24 24" stroke="currentColor" stroke-linecap="round" stroke-width="2" fill="none" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-2 2M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l2-2"/></svg>';
    heading.append(button);
    copyButton(button, () => location.origin + location.pathname + "#" + heading.id);
  });

  // 保留脚注的原生双向链接，预览只提取纯文本。
  const note = document.createElement("div");
  note.id = "note-preview";
  note.setAttribute("role", "tooltip");
  note.hidden = true;
  document.body.append(note);
  let closeTimer;
  function hideNote() { note.hidden = true; }
  function delayHide() { closeTimer = setTimeout(hideNote, 150); }
  note.addEventListener("mouseenter", () => clearTimeout(closeTimer));
  note.addEventListener("mouseleave", hideNote);
  window.addEventListener("keydown", event => { if (event.key === "Escape") hideNote(); });
  window.addEventListener("scroll", hideNote, { passive: true });
  window.addEventListener("resize", hideNote);
  prose.querySelectorAll(".footnote-ref a").forEach(link => {
    const item = document.getElementById(link.hash.slice(1));
    if (!item) return;
    const text = item.cloneNode(true);
    text.querySelectorAll(".footnote-backref, .katex-html").forEach(el => el.remove());
    link.setAttribute("aria-describedby", note.id);
    function show() {
      clearTimeout(closeTimer);
      note.textContent = text.textContent.trim();
      note.hidden = false;
      const box = link.getBoundingClientRect();
      const left = Math.min(innerWidth - note.offsetWidth - 16, Math.max(16, box.left - 24));
      note.style.left = left + "px";
      note.style.top = (box.bottom + note.offsetHeight + 16 <= innerHeight
        ? box.bottom + 8 : Math.max(8, box.top - note.offsetHeight - 8)) + "px";
    }
    link.addEventListener("mouseenter", show);
    link.addEventListener("focus", show);
    link.addEventListener("mouseleave", delayHide);
    link.addEventListener("blur", hideNote);
    link.addEventListener("click", hideNote);
  });

  document.querySelectorAll(".prose pre > code").forEach(code => {
    const pre = code.parentElement;
    const wrapper = document.createElement("div");
    wrapper.className = "code-block";
    const bar = document.createElement("div");
    bar.className = "code-bar";
    bar.textContent = code.className.replace(/^language-/, "") || "text";
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = "复制代码";
    copyButton(button, () => code.textContent);
    bar.append(button);
    pre.before(wrapper);
    wrapper.append(bar, pre);
  });

  const dialog = document.querySelector("#zoom");
  const preview = dialog.querySelector("img");
  dialog.addEventListener("click", () => dialog.close());
  document.querySelectorAll(".prose img, .article-hero").forEach(img => {
    if (img.closest("a")) return;
    img.tabIndex = 0;
    img.setAttribute("role", "button");
    img.setAttribute("aria-label", "放大查看 " + img.alt);
    img.addEventListener("click", () => {
      preview.src = img.src;
      preview.alt = img.alt;
      dialog.showModal();
    });
    img.addEventListener("keydown", event => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        img.click();
      }
    });
  });
})();
