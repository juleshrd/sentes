# Contributing to Sentes

Thanks for helping. Bug reports, translations, fixes and ideas are all welcome.

Sentes is maintained by one person in their spare time, so answers can take a week or so. For anything bigger than a small fix, [open an issue](https://github.com/juleshrd/sentes/issues/new/choose) first: it avoids work that would not fit the project.

Found a security problem? Do not open an issue, follow [SECURITY.md](SECURITY.md). Everyone taking part follows the [code of conduct](CODE_OF_CONDUCT.md).

## What fits

- **One instance, one runner.** No accounts, teams or leaderboards.
- **The app is the interface, the assistant is the coach.** Sentes stores, shows and compares. Advice written for one runner comes from their assistant, through MCP.
- **The runner has the last word.** Nothing overwrites what they typed, the plan never changes without their yes, and nobody makes up how a session felt.
- **Light to host.** One container, one SQLite file, no third-party account or key beyond the watch.
- **Any assistant.** Texts and tools must not depend on a single one.

## Get started

You need Node 22.17 or later. No watch and no key: the demo fills the app with made-up data.

```sh
git clone --branch experimental https://github.com/juleshrd/sentes.git
cd sentes
npm install
DEMO=1 SENTES_SECRET=$(openssl rand -hex 32) npm run dev
```

Open <http://localhost:5173> and sign in with `demo-sentes`. The database is `data/sentes.db`, which git ignores. Delete the `data` folder to start again from fresh demo data.

[docs/architecture.md](docs/architecture.md) says what lives where.

## Before you open a pull request

```sh
npm run check   # types, no warnings allowed
npm test
npm run build
npm run weight  # initial download budgets
```

CI runs the same four commands, then starts the Docker image and uses it (`node scripts/try-image.mjs`): nothing is published if that fails. `npx vitest run tests/plan.test.ts` runs a single file.

- Add a test when you fix a bug or change a calculation, the plan, the sync or an MCP tool. Tests run on an in-memory database and never touch the network.
- For a screen, attach screenshots with demo data at 390 × 844 and 1440 × 900, in light and dark. A computer gets a real layout, not a phone column in the middle.

## Branches and pull requests

| Branch | What it holds |
| --- | --- |
| `experimental` | Where work happens, and where pull requests go. It must always run: the `experimental` image is built from it at every push. |
| `stable` | The latest published version, never ahead of `experimental`. GitHub shows it by default, so that visitors read about the version they install. Nobody works on it directly. |

1. Fork the repository and start a short branch from `experimental`, such as `fix/sleep-score`. When you fork, untick "Copy the `stable` branch only", then run `git switch experimental` in your clone.
2. Keep one subject per pull request, and open it against `experimental`. GitHub suggests `stable`: change the base branch at the top of the form. On a pull request that is already open, use the Edit button next to its title.
3. Once CI is green, @juleshrd reviews it and squashes it into one commit on `experimental`. For now, nobody else can approve or merge.

The maintainer may push to `experimental` directly. Write commit messages in English or French: a short title that says what changes for the runner, then why if it is not obvious. The older history is in French.

## Code style

There is no formatter, so follow the file you are in: tabs, single quotes, semicolons, strict TypeScript, Svelte 5 runes.

- Code and comments are in English. A comment says why, not what.
- Prefer a small function to a new dependency. A new one needs a reason and a licence compatible with the AGPL.
- Reuse the colours and spacing defined in `src/app.css`.

## Rules worth knowing

**Database.** Migrations are the `MIGRATIONS` list in `src/lib/server/db.ts`. Add yours at the end. Never edit, reorder or remove an existing one: it has already run on people's data. During an update, the old version can keep running for a moment on the new database: add columns and tables freely, but only remove one in a later version than the one that stopped using it.

**MCP tools.** When you change a tool in `src/lib/server/mcp.ts`, update the methods that mention it, in every language: `skills/en`, `skills/fr` and any other. Runners may have installed an older copy of a skill, and an open conversation keeps the old list of tools: add, do not rename, and keep a retired tool working for at least one minor version. Each skill gets a version from its text by itself, so that assistants notice an outdated copy.

**External services.** The browser may only reach the hosts listed in the content security policy, in `vite.config.ts`. A new host needs a good reason, and the README must say what it receives.

**Personal data.** Never commit real activities, health data, GPS traces, addresses or keys, even in a test or a screenshot. Make the data up, as `src/lib/server/demo.ts` does.

**Rewards.** They must never push anyone to train more than planned. The reasoning is in [docs/recompenses.md](docs/recompenses.md) (in French).

## Publishing a version

For the maintainer. The last number goes up for fixes, the middle one for new features, the first one when the runner has to do something by hand. Runners see `1.2` for 1.2.0 and `1.2.1` for its first fix. The tag and `package.json` always have three numbers: npm asks for them, and instances already installed only notice a new version by such a tag.

1. In every file of `changelog/`, add a section such as `## 1.2` (or `## 1.2.1` for a fix) with one line per change a runner will notice.
2. `npm version 1.2.0 --no-git-tag-version`, then `node scripts/release-notes.mjs v1.2.0` to check that everything agrees.
3. Commit, push `experimental`, and wait for CI.
4. `git tag v1.2.0 && git push --atomic origin v1.2.0 experimental:stable`. The `stable` branch moves to this version, then CI builds the image, moves its `stable` tag and publishes the release. From a browser: once the `stable` branch is up to date, publish an empty release with a new `v1.2.0` tag that targets `stable`, and CI fills it in.

A published version is never changed: fix it with a new one. Images are only published from a public repository.

## Adding a language

Open an issue to say which language you are taking on. Then, with `xx` as its code:

1. Copy `src/lib/i18n/en.ts` to `src/lib/i18n/xx.ts` and translate the values. The keys are the French texts found in the code: leave them as they are, and keep `{variables}` unchanged.
2. In `src/lib/i18n/index.ts`, add the language to `LOCALES`, `CATALOGUES` and `REGIONS`. The region sets how dates and numbers are written.
3. Copy `changelog/en.md` to `changelog/xx.md` and translate it.
4. Translate the assistant's methods, `skills/en/<name>/SKILL.md`, into `skills/xx/`, with the same folder names.

`npm run check` fails when a text is missing from a catalogue, and `tests/i18n.test.ts` looks for broken `{variables}`, unused keys and French texts left outside `t()`. Session types such as `Repos` or `EF` are stored in the database, so only their labels are translated.

Translate the meaning rather than the words, use the terms runners use, and check the screens on a phone: longer words are what usually breaks a layout.

When you add a text to the app, write it in French inside `t('…')`, or `tn(n, one, many)` for a plural, and add it to every catalogue. Call them inside a function or a component, never at the top of a module. If you do not speak French, write it in English and say so in the pull request.

## Licence

Sentes is licensed under the [GNU Affero General Public License](LICENSE), version 3 or later. By contributing, you agree that your work is published under the same licence, and you confirm that you have the right to share it. You keep your copyright, and there is no agreement to sign.
