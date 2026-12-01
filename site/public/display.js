// The site's display options (site/src/display.ts), applied before the page is
// drawn so it never flashes the default colours first. A file, not inline, so
// the Content-Security-Policy can forbid inline scripts. Keep in step with
// fixDisplay() in display.ts.
(function () {
  var r = document.documentElement.dataset, d = null;
  try { d = JSON.parse(localStorage.getItem('doscape.site.display') || 'null'); } catch (e) {}
  if (!d || typeof d !== 'object') return;
  if (d.phosphor === 'amber' || d.phosphor === 'white' || d.phosphor === 'paper') r.phosphor = d.phosphor;
  if (d.contrast === 'high') r.contrast = 'high';
  if (d.size === 'large') r.size = 'large';
  if (d.scanlines === false) r.scanlines = 'off';
  if (d.glow === false) r.glow = 'off';
  if (d.motion === 'off') r.motion = 'off';
})();
