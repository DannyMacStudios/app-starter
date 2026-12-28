# <Project name>: standing rules
Short and testable. Each rule says why in a few words and, where possible, names the check that enforces it (`tools/checks.js`).

## Safety
- AI and other paid keys live only in the host's settings, never in GitHub secrets or browser or phone code, and each has a spending cap at its provider. Why: a leaked or looping key can run up a bill overnight.
- Updates never wipe user data: a new saved field gets a migration and a test. IDs that saved data depends on are never renamed.

## Quality
- Accessibility: text at least 16px, readable contrast, tap targets at least 44px, every image and icon button labelled, nothing by colour alone.
- Privacy: collect the least data that works, say in the app what is stored, no tracking without the user's OK, extra care with children, health, location and photos.
- First-run walkthrough, for any app used by people other than the owner: a short walkthrough plays once, the first time a person opens the app and the first time a new user signs in, and never again unless they ask. It covers only what that person can do in this app, how to add it to their home screen as a web app, and one plain line on any data the app uses, and no more. Never build details, secrets, connected services or other apps. Why: nobody should need the owner to explain the app, and oversharing gives away how it is built. Check: a test that it shows once, stays gone, and holds nothing private.
- <This project's own rules, each with its check.>

## Reuse
Anything taken from elsewhere (library, snippet, asset) is well known and maintained, has a licence that fits `use` in `kit.json` (paid or maybe: no GPL, AGPL or non-commercial; the check enforces it), keeps its credit, has no known security holes, is read before use, has its exact version locked, and is never a package named only by a web page or message.

## Real-device checklist (only the owner can do these)
- <3 to 8 things that must work on a real phone or computer.>
