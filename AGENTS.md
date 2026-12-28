# Project workflow

## After code changes

- Run the relevant tests after every code change. For broad changes, run the full test suite and `npm run test:types` before reporting completion. If an environment limitation prevents the normal command, run an equivalent supported command and state that clearly.

## Releases

- A pushed Git tag is not a GitHub Release. Never report a release as published just because its tag exists.
- Before publishing, check the current version in `package.json` and the existing GitHub Releases. Increment from the latest published release; do not reuse a version or assume the next version.
- Publish the GitHub Release for the new tag with release notes, then verify its title, tag, publication status, and public URL in the Releases page or with `gh release view`.
- Deploy to production and verify the deployment is ready and the production domain resolves to it. Report the version, release URL, and deployment result separately.

## UI copy and chrome

- Prefer sparse UI copy. Do not add meta commentary, process notes, “draft stub / planned / content phase” labels, or filler helper text the user did not ask for.
- Match existing dashboard design language: glass pills, `glassTextField` / `plan-glass-field` for search and form inputs (`rounded-full`, Remote/Plan patterns). Do not invent a second input style.
- Documentation and similar product surfaces: titles, navigation, and real content only — no eyebrows, status badges, or “this page is a placeholder” paragraphs unless the user explicitly wants them.
