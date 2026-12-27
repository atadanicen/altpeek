"use strict";

(() => {
  const parseStack = globalThis.__altPeekParseStack;
  const originalPosition = globalThis.__altPeekOriginalPosition;
  const SERVER_FRAME = /^(about|rsc):\/\/React\//;

  const BROWSER_CHUNK = /^https?:\/\/.+?\/_next\/static\//;

  let sourceByStack = new WeakMap();
  let sourceMapByChunk = new Map();
  const pointer = { x: 0, y: 0 };
  let active = null;
  let box;
  let label;

  function fiberOf(element) {
    for (let node = element; node; node = node.parentElement) {
      const key = Object.keys(node).find((name) => name.startsWith("__reactFiber$"));
      if (key) return { element: node, fiber: node[key] };
    }
    return null;
  }

  function componentName(owner) {
    if (!owner) return "Unknown";
    // React describes a Server Component with a plain { name, owner, debugStack } object, not a fiber.
    if (typeof owner.tag !== "number") return owner.name ?? "Unknown";
    const type = owner.type?.render ?? owner.type?.type ?? owner.type;
    return owner.type?.displayName ?? type?.displayName ?? (type?.name || "Unknown");
  }

  function* jsxCallSites(fiber) {
    let node = fiber;
    while (node) {
      const stack = node._debugStack ?? node.debugStack;
      const owner = node._debugOwner ?? node.owner;
      if (stack) yield { name: componentName(owner), stack };
      node = owner;
    }
  }

  function readStack(error) {
    const prepareStackTrace = Error.prepareStackTrace;
    Error.prepareStackTrace = undefined;
    const { stack } = error;
    Error.prepareStackTrace = prepareStackTrace;
    return String(stack);
  }

  async function loadSourceMap(chunkUrl) {
    const url = new URL(chunkUrl);
    url.pathname += ".map";
    const response = await fetch(url);
    return response.ok ? response.json() : null;
  }

  function sourceMapOf(chunkUrl) {
    if (!sourceMapByChunk.has(chunkUrl)) sourceMapByChunk.set(chunkUrl, loadSourceMap(chunkUrl));
    return sourceMapByChunk.get(chunkUrl);
  }

  // Next only resolves browser chunks by their path on disk, which the page does not know.
  async function resolveBrowserChunk(frame) {
    if (!BROWSER_CHUNK.test(frame.file)) return frame;
    const map = await sourceMapOf(frame.file);
    const original = map && originalPosition(map, frame.line1 - 1, frame.column1 - 1);
    if (!original) return frame;
    return { ...frame, file: original.file, line1: original.line + 1, column1: original.column + 1 };
  }

  // Next 15.4 and older read lineNumber and column. Newer releases read line1 and column1.
  function positionFields(line, column) {
    return { line1: line, column1: column, lineNumber: line, column };
  }

  async function resolveSource(error) {
    const frames = await Promise.all(parseStack(readStack(error)).map(resolveBrowserChunk));
    if (frames.length === 0) return null;
    const response = await fetch("/__nextjs_original-stack-frames", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        frames: frames.map((frame) => ({ ...frame, ...positionFields(frame.line1, frame.column1) })),
        isServer: frames.some((frame) => SERVER_FRAME.test(frame.file)),
        isEdgeServer: false,
        isAppDirectory: true,
      }),
    });
    if (!response.ok) throw new Error(`Next dev server answered ${response.status}`);
    const results = await response.json();
    const traced = results.map((result) => result.value?.originalStackFrame);
    // Next answers with the compiled chunk itself when it finds no source for it.
    const isCompiled = (frame) => /\/static\/chunks\/.+\.js$/.test(frame.file);
    const own = traced.filter(
      (frame) => frame?.file && frame.file !== "<anonymous>" && !frame.ignored && !isCompiled(frame),
    );
    if (own.length === 0) return null;
    // cloneElement can change an element's owner, so the function that wrote the JSX is the better name.
    const component = own.map((frame) => frame.methodName.match(/^[A-Z]\w*/)?.[0]).find(Boolean);
    const { file, line1 = own[0].lineNumber, column1 = own[0].column } = own[0];
    return { file, line1, column1, component };
  }

  function sourceOf(error) {
    if (!sourceByStack.has(error)) {
      const source = resolveSource(error);
      sourceByStack.set(error, source);
      source.catch(() => sourceByStack.delete(error));
    }
    return sourceByStack.get(error);
  }

  async function findSource(fiber, wantParent) {
    if (!("_debugStack" in fiber)) throw new Error("AltPeek needs next dev on Next.js 15.2 or newer");
    let skip = wantParent ? 1 : 0;
    for (const { name, stack } of jsxCallSites(fiber)) {
      const source = await sourceOf(stack);
      if (source && skip-- === 0) return { ...source, name: source.component ?? name };
    }
    return null;
  }

  function createOverlay() {
    box = document.createElement("div");
    label = document.createElement("div");
    // The top layer keeps the outline above open modal dialogs.
    box.popover = "manual";
    box.style.cssText =
      "position:fixed;inset:auto;margin:0;padding:0;overflow:visible;box-sizing:border-box;pointer-events:none;border:2px solid #2563eb;background:rgb(37 99 235 / 12%)";
    label.style.cssText =
      "position:fixed;padding:4px 8px;border-radius:4px;background:#111827;color:#fff;font:12px/1.4 ui-monospace,monospace;white-space:nowrap";
    box.append(label);
  }

  function placeLabel(text, rect) {
    label.textContent = text;
    const { width, height } = label.getBoundingClientRect();
    const above = rect.top - height - 4;
    const top = above >= 0 ? above : Math.min(rect.bottom + 4, innerHeight - height);
    label.style.top = `${Math.max(0, top)}px`;
    label.style.left = `${Math.max(0, Math.min(rect.left, innerWidth - width))}px`;
  }

  function hide() {
    active = null;
    if (box?.isConnected) box.remove();
  }

  async function show(wantParent) {
    const target = window.next && fiberOf(document.elementFromPoint(pointer.x, pointer.y));
    if (!target) return hide();
    if (active?.element === target.element && active.wantParent === wantParent) return;

    const current = { ...target, wantParent };
    active = current;
    if (!box) createOverlay();
    if (!box.isConnected) {
      document.documentElement.append(box);
      box.showPopover();
    }
    const rect = target.element.getBoundingClientRect();
    Object.assign(box.style, {
      top: `${rect.top}px`,
      left: `${rect.left}px`,
      width: `${rect.width}px`,
      height: `${rect.height}px`,
    });
    placeLabel("…", rect);

    const text = await findSource(target.fiber, wantParent).then(
      (source) => (source ? `${source.name} · ${source.file}:${source.line1}` : "No source found"),
      (error) => error.message,
    );
    if (active === current) placeLabel(text, rect);
  }

  async function openInEditor({ fiber, element, wantParent }) {
    const source = await findSource(fiber, wantParent);
    if (!source) return;
    const params = new URLSearchParams({
      file: source.file,
      ...positionFields(source.line1, source.column1 ?? 1),
    });
    const response = await fetch(`/__nextjs_launch-editor?${params}`);
    if (!response.ok && active?.element === element) {
      placeLabel(`Could not open ${source.file} (${response.status})`, element.getBoundingClientRect());
    }
  }

  // Turbopack reuses a chunk URL after a hot update, and saving a file in the editor blurs the page first.
  function onBlur() {
    hide();
    sourceMapByChunk = new Map();
    sourceByStack = new WeakMap();
  }

  function onPointerMove(event) {
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    if (event.altKey) show(event.shiftKey);
    else if (active) hide();
  }

  function onKey(event) {
    if (event.key !== "Alt" && event.key !== "Shift") return;
    if (event.altKey) show(event.shiftKey);
    else if (active) hide();
  }

  function onPress(event) {
    if (!event.altKey) return;
    if (event.type === "pointerdown") {
      pointer.x = event.clientX;
      pointer.y = event.clientY;
      show(event.shiftKey);
    }
    if (!active) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    // Browsers send no click event for a disabled button, but they do send pointerdown.
    if (event.type === "pointerdown" && event.button === 0) {
      openInEditor(active).catch((error) => console.error("[AltPeek]", error));
    }
  }

  addEventListener("pointermove", onPointerMove, true);
  addEventListener("keydown", onKey, true);
  addEventListener("keyup", onKey, true);
  addEventListener("blur", onBlur);
  addEventListener("scroll", hide, true);
  for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup", "click"]) {
    addEventListener(type, onPress, true);
  }
})();
