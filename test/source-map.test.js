import { expect, test } from "bun:test";
import "../extension/tools/altpeek/source-map.js";

const originalPosition = globalThis.__altPeekOriginalPosition;
const map = { sources: ["a.jsx", "b.jsx"], mappings: "AAAA,IAAIA;;ACCJ,U" };

test("finds the closest mapping before a position", () => {
  expect(originalPosition(map, 0, 2)).toEqual({ file: "a.jsx", line: 0, column: 0 });
  expect(originalPosition(map, 0, 9)).toEqual({ file: "a.jsx", line: 0, column: 4 });
  expect(originalPosition(map, 2, 3)).toEqual({ file: "b.jsx", line: 1, column: 0 });
});

test("returns null where the map has no source", () => {
  expect(originalPosition(map, 1, 0)).toBeNull();
  expect(originalPosition(map, 2, 10)).toBeNull();
  expect(originalPosition(map, 9, 0)).toBeNull();
});

test("applies the offset of the section that holds the position", () => {
  const indexMap = {
    sections: [
      { offset: { line: 3, column: 0 }, map: { sources: ["first.jsx"], mappings: "AAAA" } },
      { offset: { line: 5, column: 10 }, map },
    ],
  };
  expect(originalPosition(indexMap, 0, 0)).toBeNull();
  expect(originalPosition(indexMap, 3, 1)).toEqual({ file: "first.jsx", line: 0, column: 0 });
  expect(originalPosition(indexMap, 5, 14)).toEqual({ file: "a.jsx", line: 0, column: 4 });
  expect(originalPosition(indexMap, 7, 0)).toEqual({ file: "b.jsx", line: 1, column: 0 });
});
