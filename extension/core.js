"use strict";

(() => {
  const pointer = { x: 0, y: 0 };
  let tool;
  let selection = null;

  function hide() {
    selection = null;
    tool.hide();
  }

  function select(wantParent) {
    const target = tool.targetAt(document.elementFromPoint(pointer.x, pointer.y));
    if (!target) return hide();
    if (selection?.element === target.element && selection.wantParent === wantParent) return;
    selection = { ...target, wantParent };
    tool.show(selection);
  }

  function onPointerMove(event) {
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    if (event.altKey) select(event.shiftKey);
    else if (selection) hide();
  }

  function onKey(event) {
    if (event.key !== "Alt" && event.key !== "Shift") return;
    if (event.altKey) select(event.shiftKey);
    else if (selection) hide();
  }

  function onPress(event) {
    if (!event.altKey) return;
    if (event.type === "pointerdown") {
      pointer.x = event.clientX;
      pointer.y = event.clientY;
      select(event.shiftKey);
    }
    if (!selection) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    // Browsers send no click event for a disabled button, but they do send pointerdown.
    if (event.type === "pointerdown" && event.button === 0) tool.press(selection);
  }

  /**
   * A tool implements:
   * - targetAt(element): returns { element, ...data } for the element to select, or null.
   * - show(selection): draws the selection, which is the target plus wantParent (Shift is held).
   * - press(selection): handles Alt+Click.
   * - hide(): removes everything the tool has drawn. It also runs when nothing is drawn.
   */
  function start(selectedTool) {
    tool = selectedTool;
    addEventListener("pointermove", onPointerMove, true);
    addEventListener("keydown", onKey, true);
    addEventListener("keyup", onKey, true);
    addEventListener("blur", hide);
    addEventListener("scroll", hide, true);
    for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup", "click"]) {
      addEventListener(type, onPress, true);
    }
  }

  globalThis.__peekCore = { start, currentSelection: () => selection };
})();
