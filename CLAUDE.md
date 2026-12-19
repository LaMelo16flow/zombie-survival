# Dead Ground and THE LAST BREATH

One repository, two branches:

| Branch | Game |
|---|---|
| `main` | Dead Ground 0.51, the older browser version |
| `the-last-breath` | THE LAST BREATH, where the newest work is: isometric, in the style of Project Zomboid, for Windows |

Work on `the-last-breath` unless the task names Dead Ground.

## Every time

1. Read `STATUS.md` first. Trust it, and check again only what the new task changes.
2. If something needed is missing or unclear, ask. Do not invent it.
3. After a change, update `STATUS.md` in the same commit: the date, what is done, what is next, one line of history.
4. The owner works from a phone, so give results that open there: a link, a picture or a short summary.
5. Never commit passwords, keys or personal details.

## Where to look

- `js/`: the game. `js/state.js` holds the version
- `DEVLOG.md`: very long. Read only the newest entry
- On `the-last-breath`: `docs/STORY.md` for the story
- The repository is large. Clone one branch with `--depth 1`

## Check before pushing

- `main`: `node tools/playtest.mjs`. After adding or renaming files: `python3 tools-make-sw.py`
- `the-last-breath`: `node tools/playtest.mjs`, then the story tests and the bot named in that branch's `README.md`
- Every push to `the-last-breath` builds a new Windows preview release. For a change to notes only, put `[skip ci]` in the commit message
- Write a `DEVLOG.md` entry for each version

## Decisions to keep

- Realistic people, not anime. No air system, no factions or camps, only a few wandering survivors
- Saves stay on the computer
- Online play only after the offline game is very well polished

## Save tokens

- Search for the exact place first, then read only those lines. Do not read whole long files or list the whole repository
- Do not read again what is already in this chat or in `STATUS.md`
- Skip `node_modules`, built files, `lib/`, models, pictures and lock files
- Change only what the task needs, test once at the end, and reply in a few short lines
- No helper agents, long reports or extra features unless asked
