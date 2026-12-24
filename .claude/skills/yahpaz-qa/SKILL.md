---
name: yahpaz-qa
description: Record a video that proves each changed flow works, on a private copy of Yahpaz with test users, then send the person one private link. Use after building any change with a screen or other UI component, with or without a plan, before saying the work is finished. Not for work with no UI component.
---

# Prove it works, on video

One video per flow, signed in as a real test user, on a private copy of Yahpaz on this Mac
with made-up data. The person may not be technical: plain words, and never ask them to run a
command. You run everything.

## When

- Every change with a UI component, however small (a colour or wording too), whether the
  person approved a plan, declined one, or the task is small.
- No UI component: no video. Say so, and say what you checked instead.
- The person clearly says to skip the video for this task: skip it, and say it was skipped.

Every command below runs in the task folder: start it with `cd <task folder full path> &&`.

## 1. Write the flows

With a plan: one flow for each QA flow in section 5, with the same id, user, steps and
expected result. Without one: one to three flows from what the person asked for.

Each flow is one file, `~/.local/state/yahpaz-harness/qa/<slug>/flows/<id>.mjs`, where
`<slug>` is the task's short name. Nothing here goes into git, and `task.py destroy` deletes
it all. A flow cannot import packages.

```js
export const id = 'Q1'                 // letters, digits, - and _
export const title = '...'
export const user = 'shift_lead'       // responder, shift_lead, shift_manager, admin, super_admin
export const device = 'computer'       // or 'phone'
export const startsFrom = '...'
export const steps = ['...', '...']
export const expected = '...'
export const notShown = '...'          // what the video does not prove
export async function play(page) {}    // Playwright page, already signed in
export async function check(page) {}   // must throw or return false unless the end state is visible
```

- `check` looks for the exact text or change that proves the flow, not only that a page loaded.
  When something should disappear or change, `play` first waits until it is there, so the video
  shows the change and `check` cannot pass on a screen that never had it. Then it pauses for
  1.5 seconds (`page.waitForTimeout(1500)`), so the frames show that first screen too.
- `play` starts on the user's landing screen: `/mine` for responder, `/events` for the others.
  `page.goto('/path')` works. An action waits 20 seconds, a whole flow 2 minutes.
- `expectedErrors = [{ status, urlIncludes }]` only for an error the flow causes on purpose.
- The data is in `sample-data.sql`, in this skill's folder. Flows of one run share the
  database and play in file-name order.
- A role does not see all of the data. On `/events`, `shift_lead` and `shift_manager` see only
  the events they lead; use `admin` for a list of everyone's events. The 12-hour default of
  that screen keeps every sample event, old dates included, because all are entered at rebuild.
- `notShown` names what this copy cannot prove: messages, email, push, maps, address search,
  plate lookup, AI search, and live settings that differ from the migrations.

## 2. Record

Commit first: the recorder refuses uncommitted or new files.

```
node .claude/skills/yahpaz-qa/record.mjs run            # every flow, or: run Q1 Q2
```

Videos, frames and `publish/` are in `qa/<slug>/`, next to `flows/`. A run of every flow drops
the record of flows whose file is gone.

It rebuilds the private copy from this task's migrations, signs in through the real login
screen and saves a video and frames for each flow. It waits while another task is using the
copy. Exit 0: all recorded. Exit 1: a flow failed, and its reason is printed (see
`frames/<id>/failure.jpg`). Exit 2: it could not record; fix the cause or stop and report.

## 3. A different agent checks

"Recorded" is not "passed". Give an agent that did not write the flows (`sonnet`) the
approved flows (or the person's request), the flow files and the `frames/<id>/` pictures (the
last one is the end state). It looks at every frame, reads `check`, and records one of:

```
node .claude/skills/yahpaz-qa/record.mjs confirm Q1 --seen "<what it saw>"
node .claude/skills/yahpaz-qa/record.mjs confirm Q1 --reject "<what is wrong>"
```

Reject when the frames do not show the expected result, the flow differs from the approved
one, or `check` would pass even if the feature were broken.

## 4. Fix, at most three rounds

A round is one recording and its check. Fix the app or the flow, run the tests and lint,
commit, then record **all** flows and check them again, so every video is from the final
code. After the third round, stop and report what still fails. Never weaken `check` or change
the expected result to get a pass.

On a stacked branch (`-pr<n>`), and on the branch under it, "all" means that pull request's
flows only: `run <ids>`.

An entry that no longer belongs to the branch (a flow the person agreed to drop or rename, or
another pull request's flow recorded here by mistake) blocks `ship`, and `run <ids>` keeps it:
remove it with `record.mjs forget <id>`. Never forget a flow because it fails.

To see that a `check` can fail, break the feature in a throwaway copy and run the flow there:
`git worktree add --detach <new temporary folder>/<slug>-broken`, copy `node_modules` into it
(`cp -Rc`), commit the break on its detached HEAD, copy the flow file to
`qa/detached-<slug>-broken/flows/`, and run `record.mjs run <id> --task-folder <that copy>`. It
must exit 1 for the reason you expect. It keeps its own videos and record, and `task.py
destroy` deletes them with the task's. Then `git worktree remove` it.

`record.mjs status` shows where each flow stands. When finished, free the Mac with
`node .claude/skills/yahpaz-qa/test-copy.mjs stop`.

## 5. Publish one private link

The coordinator does this itself, not a sub-agent.

1. `node .claude/skills/yahpaz-qa/record.mjs page` writes `publish/index.html` and one MP4 per
   passed flow. A warning about an older commit means: record again before publishing.
2. Publish those files with the claude-artifacts `publish_files` tool, each under its own
   file name. Leave it private; the person decides about sharing. One file may be 32 MiB and
   one call 64 MiB, so send more videos in further republishes. If the tool refuses the
   folder, publish a copy from the scratchpad.
3. Save the artifact's slug in `qa/<slug>/artifact.txt`, or `artifact-pr<n>.txt` on a stacked
   `-pr<n>` branch: each stacked pull request has its own link. When videos change, republish
   to that same slug, so the link stays the same, and remove videos that are no longer in
   `publish/`.

## 6. Report

In plain words:

- The link, and one line per flow: who, what it proves, what it does not show.
- Every flow that failed or was not recorded, and why. It has no video on the page.
- That the videos come from a private copy with made-up data, not from yahpz.com.
- Nothing passed: say that first. There is no link. Say what fails and what you will do next.
- Publishing failed: say there is no link and why. Never say "done" for an unchecked flow.
