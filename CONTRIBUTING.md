# Contributing to Graphite

## Report a bug

Search [existing issues](https://github.com/baylorinf/Graphite/issues) first. If you can reproduce the problem in an empty vault, [open an issue](https://github.com/baylorinf/Graphite/issues/new) with a short example:

> **Example:** On Graphite [version] for [OS], I made a card from page 3 of a four-page PDF. After reopening the vault, I opened its source from Review. I expected page 3, but the PDF opened on page 1.

Use invented notes and files you can share. For dates, include the time zone and whether the assignment had a time or just a date. Leave out account details, private calendar links, tokens, course files and full logs.

## Send a change

1. Follow the [development setup](README.md#development). Work in a test vault, not your own notes.
2. Keep the patch focused. For a bug fix, add a small test that fails before the change and passes afterwards. Translations and corrections to the [guides](public/help) are welcome too.
3. In your pull request, describe the behavior before and after, list what you tested, and mention anything you could not check. For UI changes, use a screenshot with sample data.

## Run a first check

From the repository root, after installing dependencies:

```sh
node --test test/canvas-calendar.cjs test/canvas-deadlines.cjs
```

These tests cover recurring events, time zones and deadline changes using mock data. They need no school login or AI key. Use a Node.js runtime with `Promise.withResolvers` (tested on 26.7.0). For other changes, pick a matching test in [test/](test) and check its setup first.

Skip `npm run dist` and `npm run publish` for ordinary changes. One bumps the version; the other publishes a release.
