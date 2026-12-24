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

// Tables wider or taller than their frame scroll inside it. A keyboard user can only scroll a frame that takes focus,
// so every table frame gets a tab stop and a name. Pages draw tables late, so new frames are picked up as they appear.
(function () {
  function mark() {
    [].forEach.call(document.querySelectorAll('.table-wrap:not([tabindex])'), function (w) {
      w.tabIndex = 0; w.setAttribute('role', 'region');
      var cap = w.querySelector('caption'), h = w.previousElementSibling;
      w.setAttribute('aria-label', (cap && cap.textContent.trim()) || (h && /^H[2-4]$/.test(h.tagName) && h.textContent.trim()) || 'Table');
    });
  }
  mark();
  if (window.MutationObserver) {
    var t = 0;
    new MutationObserver(function () { clearTimeout(t); t = setTimeout(mark, 200); }).observe(document.body, { childList: true, subtree: true });
  }
})();
