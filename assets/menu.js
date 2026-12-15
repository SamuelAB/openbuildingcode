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
