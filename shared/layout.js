/*!
 * 共享顶栏布局
 *
 * 用法：在 <body> 开头放一行脚本即可渲染统一的 .site-topbar：
 *
 *   <script src="/shared/layout.js"
 *           data-title="页面标题"
 *           data-cat="工具 / 游戏 / 教育"
 *           data-variant="on-dark | on-paper"
 *           data-color="#0ea5e9"
 *           data-hint="可选的顶栏提示文字"
 *           data-brand-href="../"
 *           data-home></script>
 *
 * - data-title / data-cat / data-hint / data-variant / data-color 均可省略。
 * - data-color 设置顶栏主题色（logo、品牌名、徽章），不传则按变体取默认色。
 * - data-brand-href 默认 "../"；首页传 "/"。
 * - 子页面点品牌会带分类 hash 返回首页对应分类（工具/游戏/教育）；
 *   首页点品牌回到 "/" 顶部，实现“先回分类、再回首页”的两级返回。
 *   data-cat 不在内置映射里时可用 data-return-hash 指定（tool/game/edu）。
 * - 页面若有需要放进顶栏的自定义控件（撤销按钮、分类 tabs 等），
 *   给控件加 id，并放在脚本之前，再用 data-slot="控件id" 指定，
 *   脚本会在渲染时把该控件移入顶栏（位于分类徽章之前）。
 *
 * 品牌名只在本文件定义一次，改名时无需逐页修改。
 */
(function () {
  'use strict';

  var script = document.currentScript;
  if (!script) return;

  var data = script.dataset;
  var header = document.createElement('header');
  header.className = 'site-topbar' + (data.variant ? ' ' + data.variant : '');
  if (data.color) header.style.setProperty('--nav-accent', data.color);

  // 分类 → 首页 tab 的 hash。子页面点品牌先回首页对应分类，首页点品牌再回顶部。
  var CAT_HASH = { '工具': 'tool', '游戏': 'game', '教育': 'edu', '七年级数学': 'edu' };
  var isHome = script.hasAttribute('data-home');

  var brand = document.createElement('a');
  brand.className = 'brand';
  var brandHref = data.brandHref || (isHome ? '/' : '../');
  // data-brand-href 已显式带 hash（如 ../#edu）时不覆盖；否则按分类补一个。
  if (!isHome && brandHref.indexOf('#') === -1) {
    var hash = data.returnHash || CAT_HASH[data.cat];
    if (hash) brandHref += '#' + hash;
  }
  brand.href = brandHref;
  brand.innerHTML = '<span class="brand-mark" aria-hidden="true">✦</span><span class="brand-name">宝贝实验室</span>';
  header.appendChild(brand);

  if (data.title) {
    var title = document.createElement('h1');
    title.className = 'title';
    title.textContent = data.title;
    header.appendChild(title);
  }

  if (data.hint) {
    var hint = document.createElement('span');
    hint.className = 'topbar-hint';
    hint.textContent = data.hint;
    header.appendChild(hint);
  }

  if (data.slot) {
    var slot = document.getElementById(data.slot);
    if (slot) {
      slot.hidden = false;
      header.appendChild(slot);
    }
  }

  if (data.cat) {
    var cat = document.createElement('span');
    cat.className = 'cat';
    cat.textContent = data.cat;
    header.appendChild(cat);
  }

  script.parentNode.insertBefore(header, script);
  script.parentNode.removeChild(script);
})();
