# Why `eas.json` looks the way it does

`eas.json` was carrying its explanations as `_comment` keys. EAS CLI validates the
file against a schema that does not allow them — `"build._comment" must be of type
object`, `"build.rider-production._comment" is not allowed` — so **every** build
failed in about a minute with the uninformative "build command failed".

The notes that were inside the file, kept here instead:

- **build**: One profile per variant. `APP_VARIANT` is what `app.config.ts` reads
  to produce a distinct package id, name and permission set — see
  `apps/mobile/app.config.ts`. Running the wrong profile for a variant is the
  mistake this file is meant to make impossible, which is why each profile sets
  `APP_VARIANT` itself rather than relying on the caller's environment.
- **build.rider-production**: Rider is deliberately an APK, not an app-bundle: it
  is distributed by link to a handful of riders in Makrana, not through Play. See
  `docs/THREE_APPS.md` for why.

Rule that follows from this: a config file that a tool validates gets no comments
the tool does not understand. The explanation lives next to it, in markdown.
