# ADR 0003 · Keep the rendering engine independent of Angular

Proposed in P11-F02.

Angular owns navigation and page state. The rendering engine owns Three.js
objects, frame updates and GPU resources. Page changes should leave these
responsibilities clear, including when a facility is prepared before navigation.

- The application shell composes features, core services and shared components.
  Shared code can use core. Core cannot depend on shared components or pages.
- A feature can use core, shared code and rendering. The plants feature may
  import the explorer's `prepare-facility` module to warm a view. Feature pages
  and their internals otherwise stay within their feature.
- Only rendering can import Three.js. Rendering uses no Angular code. Its
  only local dependencies outside rendering are API contracts and the
  `toError` utility. Those modules may use each other, and stay independent
  of Angular, Three.js and the rest of the application.

Run `node --test architecture.test.mjs` in `frontend/` after `npm ci`. The
test uses the TypeScript compiler and the application's configuration to check
production imports, including type references, re-exports and lazy imports.
Use literal module names so the compiler can resolve each dependency. Review
changes to these rules alongside changes to this decision.
