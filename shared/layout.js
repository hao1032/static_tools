// Shared desktop shell. Load at the start of body, after any optional toolbar slot.
(() => {
  const script = document.currentScript;
  const { title, cat, slot, home } = script.dataset;
  const sections = { all: '全部', tool: '实用工具', game: '休闲游戏', edu: '学习课堂', saved: '我的收藏', recent: '最近使用' };
  const paths = {
    all: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
    tool: 'M6 7V5q0-2 2-2h8q2 0 2 2v2M4 7h16q2 0 2 2v9q0 2-2 2H4q-2 0-2-2V9q0-2 2-2ZM2 12q10 3 20 0M12 12v4',
    game: 'M8 6h8q4 0 5 5l1 6q0 5-5 1l-2-2H9l-2 2q-5 4-5-1l1-6q1-5 5-5ZM6 11h4M8 9v4m7-1h.3m2-2h.3',
    edu: 'M1 9l11-6 11 6-11 6zM5 11v6q7 6 14 0v-6m3-1v7',
    saved: 'm12 2 3.2 6.5 7 1-5.1 5 1.2 7-6.3-3.4-6.3 3.4 1.2-7-5.1-5 7-1z',
    recent: 'M3 11a9 9 0 1 1 2 7M3 5v6h6m3-4v6l4 2',
    search: 'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0Zm-2 5.5 5 5',
    random: 'M3 6h2q3 0 5 3M3 18h2q3 0 7-6t7-6h2m-4-4 4 4-4 4m-3 5q2 3 5 3h2m-4-4 4 4-4 4',
    list: 'M3 5h3v3H3zM3 16h3v3H3zM10 6.5h11m-11 11h11',
    back: 'M20 12H4m7-7-7 7 7 7', redo: 'm16 3 5 5-5 5m5-5H9a6 6 0 0 0 0 12h6',
    undo: 'M8 3 3 8l5 5M3 8h12a6 6 0 0 1 0 12H9', play: 'M6 3v18l14-9z', pause:'M7 4h2v16H7zM15 4h2v16h-2z',
    sound: 'M3 9h4l5-5v16l-5-5H3zM16 8q4 4 0 8m3-11q7 7 0 14', mute:'M3 9h4l5-5v16l-5-5H3zM16 9l6 6m0-6-6 6',
    download:'M12 3v12m-5-5 5 5 5-5M3 15v5h18v-5', upload:'M12 16V3m-5 5 5-5 5 5M3 15v5h18v-5',
    copy:'M8 8h13v13H8zM4 16H3V3h13v1', reset:'M3 10a9 9 0 1 1 1 7M3 4v6h6',
    help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM9 9a3 3 0 1 1 5 2q-2 1-2 3m0 3h.01',
    type:'M3 7V4h18v3M12 4v16m-4 0h8', photo:'M3 4h18v16H3zM3 17l5-5 4 4 4-6 5 6M10 8a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0Z',
    code:'m7 6-6 6 6 6m10-12 6 6-6 6M14 3l-4 18', cube:'m12 2 9 5v10l-9 5-9-5V7zM3 7l9 5 9-5m-9 5v10',
    route:'M8 6a3 3 0 1 1-6 0 3 3 0 1 1 6 0ZM8 6h10a3 3 0 0 1 0 6H6a3 3 0 0 0 0 6h10m6 0a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z',
    diff:'M12 3v18M2 8h6M5 5v6m11 5h6', calendar:'M3 5h18v16H3ZM7 3v5m10-5v5M3 11h18m-13 4h1m5 0h1',
    file:'M5 2h9l5 5v15H5zM14 2v6h5M9 12h6m-6 5h4', clock:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM12 5v7l5 3',
    ruler:'M2 16 16 2l6 6L8 22zM6 12l3 3m1-7 2 2m2-6 3 3', angle:'M21 19H3L16 3M9 12q5 3 5 7',
    leaf:'M12 21v-6C3 15 3 5 3 5s10 0 9 10c0-11 9-12 9-12s1 11-9 12',
    tower:'M5 21 7 11 4 8V3h3v3h3V3h4v3h3V3h3v5l-3 3 2 10zM7 11h10m-6 10v-5h2v5',
    maze:'M10 3H3v18h7M14 3h7v18h-7V10h-4v6H7V7h9m1 9v-5',
    shield:'M12 2 3 6v5q0 7 9 11 9-4 9-11V6zM8 12l3 3 5-6',
    bolt:'M14 2 3 14h7l-1 8 12-13h-8z', layers:'m12 2 10 5-10 5L2 7zM2 12l10 5 10-5M2 17l10 5 10-5',
    digits:'M8 3 5 21M19 3l-3 18M3 8h19M2 16h19', multiply:'m5 5 14 14M19 5 5 19',
    axis:'M2 12h20m-4-4 4 4-4 4M5 8v8m5-6v4m4-4v4',
    diamond:'M12 2 2 12l10 10 10-10zM12 8l4 4-4 4-4-4z',
  };
  function icon(name) {
    return `<svg class="lab-icon" aria-hidden="true" viewBox="0 0 24 24"><path d="${paths[name]}"/></svg>`;
  }
  const category = { 工具:'tool', 游戏:'game', 教育:'edu', 七年级数学:'edu' }[cat];
  const link = key => `<a href="/#${key}" data-section="${key}">${icon(key)}${sections[key]}</a>`;
  const nav = document.createElement('header');
  nav.className = 'site-topbar';
  nav.innerHTML = `<div class="lab-nav">
    <a class="lab-brand" href="/${category ? '#' + category : ''}"><img width="34" height="34" src="/shared/mark.svg" alt="">宝贝实验室</a>
    <div class="lab-actions">${link('recent')}${link('saved')}</div></div>`;
  const actions = nav.querySelector('.lab-actions');
  if (home === undefined) {
    document.body.dataset.section = category || 'other';
    if (category) actions.before(Object.assign(document.createElement('a'), {
      href: '/#' + category, className: 'lab-back', innerHTML: icon(category) + sections[category]
    }));
    const heading = document.createElement('h1');
    heading.textContent = title || document.title.split(' · ')[0];
    actions.before(heading);
    if (slot) actions.before(document.getElementById(slot));
    try {
      const recent = JSON.parse(localStorage.getItem('lab.recent') || '[]');
      const id = location.pathname.split('/')[1];
      localStorage.setItem('lab.recent', JSON.stringify([id,...recent.filter(i => i !== id)].slice(0, 32)));
    } catch {}
  }
  script.replaceWith(nav);
  window.Lab = {icon, sections};
  const decorateIcons = root => root.querySelectorAll?.('[data-icon]').forEach(el => {
    el.replaceWith(icon(el.dataset.icon || 'help'));
  });
  decorateIcons(document);
  new MutationObserver(records => records.forEach(record => record.addedNodes.forEach(node => {
    if (node.nodeType === 1) decorateIcons(node);
  }))).observe(document.body, { childList: true, subtree: true });
})();
