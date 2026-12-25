// Top menu: grouped dropdowns. One group open at a time; a click elsewhere or Escape closes it.
(function () {
  var groups = [].slice.call(document.querySelectorAll('.top-links details.mg'));
  if (!groups.length) return;
  function closeAll(except) { groups.forEach(function (g) { if (g !== except) g.open = false; }); }
  groups.forEach(function (g) {
    g.addEventListener('toggle', function () { if (g.open) closeAll(g); });
    g.addEventListener('click', function (e) { if (e.target.closest('.mg-p a')) g.open = false; });
  });
  document.addEventListener('click', function (e) { if (!e.target.closest('.top-links details.mg')) closeAll(); });
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    var open = groups.filter(function (g) { return g.open; })[0];
    if (open) { open.open = false; open.querySelector('summary').focus(); }
  });
})();

// Phone: the whole menu folds behind one "Menu" button (styles in style.css under max-width 700px).
// The button is made here, so a browser without scripts keeps the menu open as before.
(function () {
  var head = document.querySelector('header.top'), nav = head && head.querySelector('.top-links'), brand = head && head.querySelector('.brand');
  if (!nav || !brand) return;
  nav.id = nav.id || 'site-nav';
  var b = document.createElement('button');
  b.type = 'button'; b.className = 'menu-btn'; b.setAttribute('aria-expanded', 'false'); b.setAttribute('aria-controls', nav.id);
  b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg><span>Menu</span>';
  brand.insertAdjacentElement('afterend', b);
  head.classList.add('has-mb');
  function set(open) {
    head.classList.toggle('open', open); b.setAttribute('aria-expanded', open ? 'true' : 'false');
    // open on the group the reader is in; shut every group again when the menu folds
    [].forEach.call(nav.querySelectorAll('details.mg'), function (g) { g.open = open && g.classList.contains('cur'); });
  }
  b.addEventListener('click', function (e) { e.stopPropagation(); set(!head.classList.contains('open')); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && head.classList.contains('open') && !nav.querySelector('details[open]')) { set(false); b.focus(); } });
})();

// Tables wider or taller than their frame scroll inside it. A keyboard user can only scroll a frame that takes focus,
// so every table frame gets a tab stop and a name. Pages draw tables late, so new frames are picked up as they appear.
(function () {
  var used = {}, pres = 0;
  function mark() {
    [].forEach.call(document.querySelectorAll('.table-wrap:not([tabindex])'), function (w) {
      w.tabIndex = 0; w.setAttribute('role', 'region');
      // its name: its caption, else the nearest heading above it, else its column headings. Two frames never share a name.
      var cap = w.querySelector('caption'), h = null, e = w;
      while (e && e !== document.body && !h) { var p = e.previousElementSibling; while (p && !h) { if (/^H[1-4]$/.test(p.tagName)) h = p; p = p.previousElementSibling; } e = e.parentElement; }
      var ths = [].slice.call(w.querySelectorAll('th'), 0, 3).map(function (t) { return t.textContent.trim(); }).filter(Boolean).join(', ');
      var name = (cap && cap.textContent.trim()) || (h && 'Table: ' + h.textContent.trim().slice(0, 80)) || (ths && 'Table: ' + ths) || 'Table';
      var base = name, k = 1;
      while (used[name]) name = base + ' (' + (++k) + ')';
      used[name] = 1; w.setAttribute('aria-label', name);
    });
    // on a narrow screen a column of sentences gets crushed to a word per line; give such a column room and let the frame scroll
    [].forEach.call(document.querySelectorAll('.table-wrap table:not([data-fit])'), function (t) {
      if (!t.rows.length) return;
      t.setAttribute('data-fit', '');
      var len = [], n = Math.min(t.rows.length, 40);
      for (var r = 0; r < n; r++) {
        var cs = t.rows[r].cells, col = 0;
        for (var c = 0; c < cs.length; c++) {
          var sp = cs[c].colSpan || 1;
          if (sp === 1 && cs[c].tagName === 'TD') len[col] = Math.max(len[col] || 0, cs[c].textContent.trim().length);
          col += sp;
        }
      }
      var head = t.rows[0].cells, k = 0;
      for (var i = 0; i < head.length; i++) {
        if ((head[i].colSpan || 1) === 1 && len[k] > 28) head[i].classList.add(len[k] > 90 ? 'col-long' : 'col-mid');
        k += head[i].colSpan || 1;
      }
    });
    // a block of code wider than the page scrolls sideways, so it takes focus too
    [].forEach.call(document.querySelectorAll('.doc pre:not([tabindex])'), function (p) { if (p.scrollWidth > p.clientWidth) { p.tabIndex = 0; p.setAttribute('role', 'region'); p.setAttribute('aria-label', 'Code example ' + (++pres)); } });
  }
  mark();
  if (window.MutationObserver) {
    var t = 0;
    new MutationObserver(function () { clearTimeout(t); t = setTimeout(mark, 200); }).observe(document.body, { childList: true, subtree: true });
  }
})();
