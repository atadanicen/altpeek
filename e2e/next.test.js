import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { cp, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium } from "playwright";

const nextVersion = process.env.NEXT_VERSION ?? "latest";
const extension = resolve(import.meta.dir, "../extension");
const LABEL = "html > div[popover] > div";

let appFolder;
let browser;
let nextMajor;

function freePort() {
  return new Promise((done) => {
    const server = createServer().listen(0, () => {
      const { port } = server.address();
      server.close(() => done(port));
    });
  });
}

async function waitFor(read, description) {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    const value = await read().catch(() => null);
    if (value) return value;
    await Bun.sleep(100);
  }
  throw new Error(`Timed out waiting for ${description}`);
}

beforeAll(async () => {
  appFolder = await realpath(await mkdtemp(join(tmpdir(), "altpeek-")));
  await cp(join(import.meta.dir, "app"), appFolder, { recursive: true });
  await Bun.$`bun add next@${nextVersion} react@19 react-dom@19`.cwd(appFolder).quiet();
  const { version } = await Bun.file(join(appFolder, "node_modules/next/package.json")).json();
  nextMajor = Number.parseInt(version, 10);
  console.log(`Next.js ${version}`);
  browser = await chromium.launchPersistentContext("", {
    channel: "chromium",
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
  });
}, 180_000);

afterAll(async () => {
  await browser?.close();
  if (appFolder) await rm(appFolder, { recursive: true, force: true });
});

function bundlerFlags(bundler) {
  if (bundler === "turbopack") return ["--turbopack"];
  return nextMajor >= 16 ? ["--webpack"] : [];
}

describe.each([
  { bundler: "turbopack", setup: "default config" },
  { bundler: "turbopack", setup: "basePath", basePath: "/docs" },
  { bundler: "turbopack", setup: "distDir and a client root layout", distDir: "build/out", clientLayout: true },
  { bundler: "webpack", setup: "default config" },
  { bundler: "webpack", setup: "basePath", basePath: "/docs" },
  { bundler: "webpack", setup: "distDir and a client root layout", distDir: "build/out", clientLayout: true },
])("$bundler with $setup", ({ bundler, basePath = "", distDir = ".next", clientLayout = false }) => {
  let server;
  let page;
  let editorLog;

  beforeAll(async () => {
    await rm(join(appFolder, distDir), { recursive: true, force: true });
    await cp(join(import.meta.dir, "app/app"), join(appFolder, "app"), { recursive: true });
    if (clientLayout) {
      const layout = join(appFolder, "app/layout.jsx");
      await writeFile(layout, `"use client";\n${await readFile(layout, "utf8")}`);
    }
    const port = await freePort();
    editorLog = join(appFolder, `editor-${port}.log`);
    server = Bun.spawn(
      ["node", "node_modules/next/dist/bin/next", "dev", ...bundlerFlags(bundler), "-p", String(port)],
      {
        cwd: appFolder,
        env: {
          ...process.env,
          NODE_ENV: "development",
          NEXT_TELEMETRY_DISABLED: "1",
          BASE_PATH: basePath,
          DIST_DIR: distDir,
          REACT_EDITOR: join(import.meta.dir, "editor/code"),
          EDITOR_LOG: editorLog,
        },
        stdout: process.env.DEBUG ? "inherit" : "ignore",
        stderr: process.env.DEBUG ? "inherit" : "ignore",
      },
    );
    const url = `http://localhost:${port}${basePath}`;
    await waitFor(async () => (await fetch(url)).ok, url);
    page = await browser.newPage();
    await page.goto(url);
    await waitFor(
      () => page.evaluate(() => Object.keys(document.querySelector("button")).some((key) => key.startsWith("__react"))),
      "hydration",
    );
  }, 120_000);

  afterAll(async () => {
    await page?.close();
    server?.kill();
    await server?.exited;
  });

  async function labelFor(selector, keys) {
    await page.mouse.move(0, 0);
    for (const key of keys) await page.keyboard.down(key);
    await page.hover(selector);
    const text = await waitFor(async () => {
      const label = await page.textContent(LABEL, { timeout: 1000 });
      return label === "…" ? null : label;
    }, "the label");
    for (const key of keys) await page.keyboard.up(key);
    return text;
  }

  test("names the line of a client component", async () => {
    expect(await labelFor("button", ["Alt"])).toBe("Button · app/button.jsx:5");
  }, 70_000);

  test("goes one component up with Shift", async () => {
    expect(await labelFor("button", ["Alt", "Shift"])).toBe("Counter · app/counter.jsx:8");
  }, 70_000);

  test("names the line of a server component", async () => {
    expect(await labelFor("h1", ["Alt"])).toBe("Page · app/page.jsx:6");
  }, 70_000);

  async function expectEditorOpened() {
    const opened = await waitFor(() => readFile(editorLog, "utf8"), "the editor");
    expect(opened).toMatch(/app\/button\.jsx:5(:\d+)?\s*$/);
    expect(await page.textContent("button")).toBe("Count 0");
    await rm(editorLog);
  }

  test("opens the line in the editor without clicking the page", async () => {
    await page.click("button", { modifiers: ["Alt"] });
    await expectEditorOpened();
  }, 70_000);

  test("opens the editor after a scroll without moving the pointer", async () => {
    await page.keyboard.down("Alt");
    await page.hover("button");
    await page.waitForSelector(LABEL);
    await page.evaluate(() => scrollBy(0, 4));
    await page.waitForSelector(LABEL, { state: "detached" });
    await page.mouse.down();
    await page.mouse.up();
    await page.keyboard.up("Alt");
    await expectEditorOpened();
  }, 70_000);

  test("names the new line after a hot update", async () => {
    const file = join(appFolder, "app/button.jsx");
    const code = await readFile(file, "utf8");
    await page.evaluate(() => dispatchEvent(new Event("blur")));
    await writeFile(file, code.replace("export", "\n\nexport").replace("{children}\n", "{children}!\n"));
    await page.waitForFunction(() => document.querySelector("button").textContent.endsWith("!"));
    expect(await labelFor("button", ["Alt"])).toBe("Button · app/button.jsx:7");
  }, 70_000);
});
