import { expect, test } from "bun:test";
import "../extension/tools/altpeek/parse-stack.js";

const parseStack = globalThis.__altPeekParseStack;

test("reads client and server frames and stops at React's own frames", () => {
  const frames = parseStack(`Error: react-stack-top-frame
    at Card (http://localhost:3000/_next/static/chunks/src_a.js:12:34)
    at about://React/Server/file:///app/.next/dev/server/chunks/(app)/b.js?3:5:6
    at Object.react_stack_bottom_frame (http://localhost:3000/react.js:1:2)
    at later (http://localhost:3000/react.js:3:4)`);

  expect(frames.map(({ methodName, file, line1, column1 }) => [methodName, file, line1, column1])).toEqual([
    ["Card", "http://localhost:3000/_next/static/chunks/src_a.js", 12, 34],
    ["<unknown>", "about://React/Server/file:///app/.next/dev/server/chunks/(app)/b.js?3", 5, 6],
  ]);
});
