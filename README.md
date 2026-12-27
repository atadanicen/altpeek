<div align="center">
  <img src="extension/icons/icon.svg" alt="" width="96" height="96" />
  <h1>AltPeek</h1>
  <p>Point at anything in your Next.js app and open the line of code that made it.</p>
  <img src="docs/demo.gif" alt="In a small shop page, holding Alt over a button shows its component, file and line. Alt and click opens that line in VS Code. Adding Shift opens the place where the button is used." width="840" />
</div>

AltPeek is a Chrome extension for Next.js apps running with `next dev`. There is nothing to install or configure in your app.

## Install

You need Chrome 123 or newer, and an App Router project on Next.js 15.2 or newer.

1. Download or clone this repository.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and choose the `extension` folder.
4. Open your app on `localhost`, or reload the tab if it is already open.

## Use

| Keys | What happens |
|---|---|
| <kbd>Alt</kbd> + hover | Shows the element's component, file and line |
| <kbd>Alt</kbd> + click | Opens that line in your editor, without clicking the page |
| <kbd>Alt</kbd> + <kbd>Shift</kbd> + hover or click | Does the same one component up, for example where a shared `Button` is used |

On a Mac, <kbd>Alt</kbd> is the <kbd>Option</kbd> key.

## Troubleshooting

**The wrong editor opens, or none does.** Next.js chooses the editor. To choose it yourself, add this to your app's `.env.local` and restart `next dev`. `code` is VS Code.

```sh
REACT_EDITOR=code
```

**Nothing happens on hover.** Reload the tab. AltPeek only runs on `http://localhost` and `http://127.0.0.1`, so it does not see custom domains or HTTPS.

**"AltPeek needs next dev on Next.js 15.2 or newer".** The page is a production build, or it uses an older Next.js. React in Next.js 15.0 and 15.1 does not record where elements were created, so there is no line to show.

## How it works

1. In development, React records where each element was created. AltPeek reads that record from the element under the pointer.
2. Source maps and the Next.js dev server turn that position into the original file and line.
3. On click, the dev server opens your editor there.

AltPeek sends requests only to your own dev server. It collects and stores nothing.

It relies on internal features of React and Next.js, so a new release can break it. To catch that early, CI tests the extension every week in a real app on Next.js 15.2, 15.3, 15.4, 15.5 and the latest version, with both Turbopack and webpack.

## Development

You need [Bun](https://bun.sh) and Node.js.

```sh
bun install
bun run test                        # unit tests
bunx playwright install chromium    # once, before the end-to-end tests
bun run test:e2e                    # the extension in Chromium with a real Next.js app
bun run package                     # build dist/altpeek.zip
```

The end-to-end tests use the latest Next.js. To test another version, set `NEXT_VERSION`:

```sh
NEXT_VERSION=15.2 bun run test:e2e
```

To try a change by hand, reload the extension in `chrome://extensions`, then reload your app's tab.

## License

[MIT](LICENSE). AltPeek is not affiliated with Vercel.
