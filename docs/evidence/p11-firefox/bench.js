// Selenium passes the mode, duration and completion callback as arguments.
const [mode, duration, done] = arguments,
  q = (s) => document.querySelector(s),
  c = q(".canvas canvas"),
  r = c.getBoundingClientRect(),
  gl = c.getContext("webgl2");
const x = r.x + r.width / 2,
  y = r.y + r.height / 2,
  clear = gl.clear,
  bind = gl.bindFramebuffer;
let frames = [],
  raf = 0,
  offscreen = false,
  last = -1;
// Ignore shadow-map clears. Count at most one default-framebuffer clear per tick.
gl.bindFramebuffer = function (t, buf) {
  if (t !== gl.READ_FRAMEBUFFER) offscreen = !!buf;
  return bind.call(this, t, buf);
};
gl.clear = function (mask) {
  if (!offscreen && last !== raf) {
    last = raf;
    frames.push(performance.now());
  }
  return clear.call(this, mask);
};
function pointer(type, dx = 0, dy = 0) {
  c.dispatchEvent(
    new PointerEvent("pointer" + type, {
      pointerType: "mouse",
      pointerId: 17,
      button: 0,
      buttons: type === "up" ? 0 : 1,
      clientX: x + dx,
      clientY: y + dy,
      bubbles: true,
    }),
  );
}
if (mode === "orbit") {
  // A synthetic pointer has no native pointer ID that the browser can capture.
  c.setPointerCapture = c.releasePointerCapture = () => {};
  pointer("down");
}
const start = performance.now();
function step() {
  const dt = performance.now() - start;
  if (dt < duration) {
    raf++;
    if (mode === "orbit")
      pointer("move", 100 * Math.sin((dt / duration) * 2 * Math.PI));
    if (mode === "zoom")
      c.dispatchEvent(
        new WheelEvent("wheel", {
          clientX: x,
          clientY: y,
          deltaY: (dt < duration / 2 ? -1 : 1) * 5,
          bubbles: true,
          cancelable: true,
        }),
      );
    requestAnimationFrame(step);
  } else {
    if (mode === "orbit") {
      pointer("up");
      delete c.setPointerCapture;
      delete c.releasePointerCapture;
    }
    gl.clear = clear;
    gl.bindFramebuffer = bind;
    const intervals = frames
      .slice(1)
      .map((t, i) => +(t - frames[i]).toFixed(2));
    done({
      mode,
      ms: dt,
      intervals,
      frames: frames.length,
      fps: +((frames.length * 1000) / dt).toFixed(2),
      rafHz: +((raf * 1000) / dt).toFixed(2),
      diagnostics: Object.fromEntries(
        [...document.querySelectorAll("kw-render-diagnostics dl>div")].map(
          (el) => [
            el.firstElementChild.textContent,
            el.lastElementChild.textContent,
          ],
        ),
      ),
      meters: Object.fromEntries(
        [
          "plant-power",
          "city-demand",
          "city-supply",
          "city-shortfall",
          "reserve-power",
          "plant-energy",
        ].map((id) => [id, q("[data-testid=" + id + "]")?.textContent.trim()]),
      ),
    });
  }
}
step();
