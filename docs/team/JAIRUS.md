# Jairus · Frontend and UI/UX

Start with [local setup](../development/DEVELOPER_SETUP.md), then learn React state, TypeScript props, Tailwind and keyboard navigation. Read the [design blueprint](../ATENZA_UI_UX_MASTER_BLUEPRINT.md). Compare the current `frontend/src/components/Layout.tsx` and `frontend/src/App.tsx` with the separate `frontend/src/preview/Preview.tsx` and `preview.css` on staging.

```powershell
git fetch origin
git switch Jairus
git merge --ff-only origin/staging
```

1. [#15 Map the five destinations](https://github.com/DIGITSAtenza/Atenza/issues/15). Try Student and Administrator in [Preview](https://atenza-staging.pages.dev/preview/).
2. [#16 Review responsive navigation](https://github.com/DIGITSAtenza/Atenza/issues/16). Test 320, 390, 768 and 1440px, both themes, keyboard and touch.
3. [#17 Improve one shared control](https://github.com/DIGITSAtenza/Atenza/issues/17). Confirm its scope with Jan and JD. Preserve scan outcomes and finance permissions.

Run [frontend checks](../operations/TESTING.md). Include before/after screenshots and keyboard results. Push `git push -u origin Jairus`, then open a [staging PR](../development/BRANCHING.md).
