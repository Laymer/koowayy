// Find a resident hit, then repeat the same pointer movement after each leave.
const done = arguments[0],
  c = document.querySelector(".canvas canvas"),
  r = c.getBoundingClientRect(),
  samples = [],
  tip = () => document.querySelector("[role=tooltip]"),
  start = performance.now();
const event = (type, dx = 0, dy = 0) =>
  c.dispatchEvent(
    new PointerEvent("pointer" + type, {
      pointerType: "mouse",
      clientX: r.x + r.width / 2 + dx,
      clientY: r.y + r.height / 2 + dy,
      bubbles: true,
    }),
  );
let i = 0,
  hit = null;
async function probe() {
  const tick = () => new Promise(requestAnimationFrame);
  while (i < 22 && samples.length < 12) {
    event("leave");
    await tick();
    await tick();
    if (tip()) continue;
    const point = hit ||
      [
        [-504, -140],
        [-507, -95],
        [-477, -94],
        [-530, -128],
      ][i] || [((i % 5) - 2) * 85, (Math.floor(i / 5) - 2) * 50];
    i++;
    const t = performance.now();
    event("move", ...point);
    while (!tip() && performance.now() - t < 65) await tick();
    if (tip()) {
      samples.push(+(performance.now() - t).toFixed(2));
      hit = point;
    }
  }
  done({
    samples,
    hit,
    requests: performance
      .getEntriesByType("resource")
      .filter((e) => e.startTime >= start && e.name.includes("/api/")).length,
  });
}
probe();
