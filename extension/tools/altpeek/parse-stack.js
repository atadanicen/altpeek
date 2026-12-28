"use strict";

globalThis.__altPeekParseStack = (stack) => {
  const frames = [];
  for (const line of stack.split("\n")) {
    if (line.includes("react_stack_bottom_frame")) break;
    const match = line.match(/^\s*at (?:(.*?) \()?(.+?):(\d+):(\d+)\)?$/);
    if (!match) continue;
    const [, methodName = "<unknown>", file, line1, column1] = match;
    frames.push({ methodName, file, line1: Number(line1), column1: Number(column1), arguments: [] });
  }
  return frames;
};
