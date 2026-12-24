(() => {
  // 日期直接来自发布记录，统一按公历排布，避免受浏览器时区、夏令时影响。
  function calendar(year, entries, area) {
    const days = new Map();
    for (const entry of entries) {
      const date = entry.querySelector("time").dateTime;
      if (!days.has(date)) days.set(date, []);
      days.get(date).push(entry);
    }
    const hint = area.querySelector(".hint");
    const summary = `${days.size} 天有发布`;
    hint.textContent = summary;
    const grid = area.querySelector(".calendar");
    grid.replaceChildren();
    for (const start of [0, 6]) {
      const half = document.createElement("div");
      half.className = "half";
      const first = new Date(Date.UTC(year, start, 1));
      const offset = (first.getUTCDay() + 6) % 7;
      const end = Date.UTC(year, start + 6, 1);
      let i = offset;
      for (const day = first; day.getTime() < end; day.setUTCDate(day.getUTCDate() + 1), i++) {
        const column = Math.floor(i / 7) + 1;
        if (day.getUTCDate() === 1) {
          const label = document.createElement("span");
          label.style.gridArea = `1 / ${column}`;
          label.textContent = day.getUTCMonth() + 1 + "月";
          half.append(label);
        }
        const date = day.toISOString().slice(0, 10);
        const list = days.get(date);
        const cell = document.createElement(list ? "a" : "i");
        cell.style.gridArea = `${i % 7 + 2} / ${column}`;
        cell.title = `${date} · ${list?.length || 0} 篇`;
        if (list) {
          cell.dataset.level = Math.min(list.length, 3);
          cell.href = "#" + encodeURIComponent(list[0].id);
          cell.setAttribute("aria-label", cell.title + "，跳到当天文章");
          for (const event of ["mouseenter", "focus"]) cell.addEventListener(event, () => hint.textContent = cell.title);
          for (const event of ["mouseleave", "blur"]) cell.addEventListener(event, () => hint.textContent = summary);
        }
        half.append(cell);
      }
      grid.append(half);
    }
    area.hidden = false;
  }

  function filter() {
    const tag = new URL(location.href).searchParams.get("tag") || "";
    document.title = (tag ? tag + " · " : "") + "文章归档 · Caesar";
    document.querySelectorAll(".filters a").forEach(link => {
      if (link.dataset.tag === tag) link.setAttribute("aria-current", "true");
      else link.removeAttribute("aria-current");
    });
    let total = 0;
    for (const year of document.querySelectorAll(".year")) {
      const matches = [];
      let units = 0;
      for (const entry of year.querySelectorAll(".entry")) {
        entry.hidden = !!tag && ![...entry.querySelectorAll(".post-tag")].some(link => link.textContent === tag);
        if (!entry.hidden) {
          matches.push(entry);
          units += Number(entry.dataset.units);
        }
      }
      for (const month of year.querySelectorAll(".month")) month.hidden = !month.querySelector(".entry:not([hidden])");
      year.hidden = matches.length === 0;
      total += matches.length;
      if (year.hidden) continue;
      year.querySelector(".totals").textContent = `${matches.length} 篇 · 站内 ${units.toLocaleString("zh-CN")} 字`;
      calendar(Number(year.dataset.year), matches, year.querySelector(".activity"));
    }
    document.querySelector("#empty").hidden = total > 0;
  }

  document.querySelector(".filters").addEventListener("click", event => {
    const link = event.target.closest("a");
    if (!link || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    event.preventDefault();
    history.pushState(null, "", link.href);
    filter();
  });
  window.addEventListener("popstate", filter);
  filter();
})();
