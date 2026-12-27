"use strict";

(() => {
  const BASE64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

  function decodeSegment(segment) {
    const numbers = [];
    let value = 0;
    let shift = 0;
    for (const character of segment) {
      const digit = BASE64.indexOf(character);
      value |= (digit & 31) << shift;
      shift += 5;
      if (digit & 32) continue;
      numbers.push(value & 1 ? -(value >> 1) : value >> 1);
      value = 0;
      shift = 0;
    }
    return numbers;
  }

  function findInSections(sections, line, column) {
    const section = sections.findLast(
      ({ offset }) => offset.line < line || (offset.line === line && offset.column <= column),
    );
    if (!section) return null;
    const { offset, map } = section;
    return originalPosition(map, line - offset.line, line === offset.line ? column - offset.column : column);
  }

  /** Lines and columns are zero-based, as in the source map format: https://tc39.es/ecma426/ */
  function originalPosition(map, line, column) {
    if (map.sections) return findInSections(map.sections, line, column);

    let source = 0;
    let originalLine = 0;
    let originalColumn = 0;
    let found = null;
    for (const [index, segments] of map.mappings.split(";", line + 1).entries()) {
      let generatedColumn = 0;
      for (const segment of segments.split(",")) {
        if (!segment) continue;
        const [columnDelta, sourceDelta, lineDelta, originalColumnDelta] = decodeSegment(segment);
        generatedColumn += columnDelta;
        if (index === line && generatedColumn > column) return found;
        if (sourceDelta === undefined) {
          found = null;
          continue;
        }
        source += sourceDelta;
        originalLine += lineDelta;
        originalColumn += originalColumnDelta;
        if (index === line) found = { file: map.sources[source], line: originalLine, column: originalColumn };
      }
    }
    return found;
  }

  globalThis.__altPeekOriginalPosition = originalPosition;
})();
