# Contributing

Development runs in Docker only: see "Development (Docker only)" in the `README.md`.

## Capturing a page to build a fixture

The development build (`npm run build:dev`, never the production one) adds an "Export page"
button at the bottom of the panel. It saves `document.documentElement.outerHTML` and the tab URL
to an `.html` file. The code is removed from the production bundle by a build constant, and a test
checks it.

1. Load the development build, open the offer, press the Aplica icon and then "Export page".
2. Keep the downloaded file in `fixtures-raw/` (ignored by Git). **It contains personal data and
   real content: never commit it or share it outside the project.**
3. Turn it into `tests/fixtures/<portal>.html`: keep the structure the extractor uses (tags,
   classes, attributes, JSON-LD), replace every piece of real content with an invented offer
   ("Desarrolladora backend", "Empresa Ficticia S.L."), and drop third-party scripts and styles.
   A test rejects fixtures that mention the real companies of the pages used so far.
4. Add the portal to `src/extract/portals.ts` and a case to `tests/extract-fixtures.test.ts`.
5. For an application form, the same applies to `tests/fixtures/forms/<ats>.html`, with a case in
   `tests/fill-fixtures.test.ts`. A page with shadow roots (SmartRecruiters) is exported with them
   as `<template shadowrootmode="open">`, and the tests attach them
   (`attachDeclarativeShadowRoots` in `tests/helpers/fill.ts`). Strip scripts, styles, svg and
   noscript before looking at it with happy-dom.

Confirmation pages go to `tests/fixtures/sent/<ats>.html` in the same way.
