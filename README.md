# 💪 IronPath Workout Tracker

A workout tracker for lifters who build their own workouts. Make them from a library of exercises or your own, with supersets if you like. Put them on a calendar, log every set, and watch your lifts go up. On your phone, in the gym, with or without signal.

Live at [**https://ironpath.app**](https://ironpath.app) ✨

<table>
  <tr>
    <td align="center" width="25%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/calendar-dark.jpg">
        <img src="docs/images/calendar-light.jpg" alt="The calendar: a month of finished days ticked off, and today's workout, Arms Supersets, with its two supersets listed" width="200">
      </picture>
      <br><sub><b>Plan</b>: your workouts on your days</sub>
    </td>
    <td align="center" width="25%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/workout-dark.jpg">
        <img src="docs/images/workout-light.jpg" alt="A workout in progress: Superset 1 finished and folded away, Superset 2 under way with a note on the exercise" width="200">
      </picture>
      <br><sub><b>Train</b>: set by set, supersets and all</sub>
    </td>
    <td align="center" width="25%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/finish-dark.jpg">
        <img src="docs/images/finish-light.jpg" alt="The finish screen: 52 minutes, 12 sets, a 19-day streak, two new personal bests, and each exercise's best set beside last time" width="200">
      </picture>
      <br><sub><b>Finish</b>: what the session added up to</sub>
    </td>
    <td align="center" width="25%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/progress-dark.jpg">
        <img src="docs/images/progress-light.jpg" alt="Your lifts: each exercise's progress in a sentence, such as Seated Leg Press 230 lbs, up 50 since Sep 2026, with a line showing the trend" width="200">
      </picture>
      <br><sub><b>Progress</b>: each lift, over time</sub>
    </td>
  </tr>
</table>

---

## 🧭 What it is

IronPath is a **local-first progressive web app**. There are no accounts, no server, and no sync: everything you log lives in your browser's `localStorage` on the device you logged it on.

That's a deliberate design choice, not a missing feature. It means the app works identically at full signal and none, nobody else stores your training data, and the whole thing is a static site. The trade is that your history is per-device — which is why **Export Backup** produces a complete, restorable file, and why it's worth keeping one somewhere safe.

---

## ✨ Features

### 🏋️ Build your own
- **Custom workouts** from the exercise library: tick what you want, name it, save it. Start from scratch, or clone a built-in workout and change it.
- **Put it in order.** The builder lists your workout as you build it, and the arrows move things.
- **Supersets.** Tap **Superset** between two exercises to do them back and forth, a set of each in turn. Add a third for a tri-set. The built-in **Superset Example** shows how.
- **Your own exercises** for anything the library is missing. Main exercises are logged with sets, weight and reps; warm-up entries take reps or a duration and no weight.

### 🗓️ Plan
- **Your training days.** Pick the days you train; the others are rest days and never break your streak.
- **Auto-scheduling** lays a rotation of workouts across those days, built from your own workouts, the built-in ones, or both. Or put any workout on any day.
- **Hide the built-in workouts you don't use**, from the ⋮ beside each one. A hidden workout is never scheduled, and each comes back from Hidden at the end of the list.
- **See what's in a workout** before you start it: "2 supersets · 5 exercises · cardio", and tap for the list.

### 📝 Log
- **Set-by-set entry** with weight, reps and rest, pre-filled from the last time you did that exercise.
- **Notes on each exercise**, like a seat height or a grip, which are there again next time.
- **Finished exercises fold to one line**, so the one you're on stays close at hand. A set ticked by mistake can be unticked.
- **A workout clock**, and the screen stays on while you train.
- **See how it's done.** Tap the ? beside an exercise and a figure does it, with the working muscles picked out. A few still have a drawing, and some core exercises have nothing yet.
- **An optional rest timer**, off unless you turn it on. In a superset it waits for the end of each round.
- **Autosave** every couple of seconds, plus an explicit save.

### 📈 Progress
- **A finish screen** with how long it took, the sets you did, your streak, any new personal bests, and each exercise's best set beside last time.
- **Your lifts**, in History: each exercise's progress in a sentence ("230 lbs · up 50 since Sep 2026") with a line showing the trend. Tap one for the detail.
- **Personal bests** come from sets you actually logged, show the date you set them, and can be reset.

### 💾 Your data
- **Works offline.** The app shell, its assets and every exercise picture are cached, so a dead signal in a basement gym changes nothing.
- **Backup and restore.** One JSON file holds every workout, template, exercise, note, history entry and setting. Restoring replaces the lot, after telling you what's in the file.
- **CSV export** for spreadsheets, separately, from the History page.

---

## 🏗️ Architecture

```
client/          React + TypeScript app — this is the whole product
  public/        PWA manifest, service worker, exercise pictures
  src/lib/       storage, workout data, supersets, streaks, image manifest
  src/pages/     calendar, workout, history
shared/          zod schemas and the types inferred from them
e2e/             Playwright end-to-end tests
scripts/         build helpers, and the script that takes these screenshots
```

That really is all of it. **There is no server and no build step beyond `vite build`.** The deployed site is static files on a CDN; nothing runs server-side, and there is nothing to deploy but a folder.

Two things worth stating plainly, because they are easy to get wrong when editing:

**`shared/schema.ts` is not what validates your data.** It holds the shapes — zod schemas for `Exercise`, `ExerciseSet`, `AbsExercise` and `Cardio`, and plain interfaces for `Workout` and `UserPreferences`. The actual validator for a stored workout is `storedWorkoutSchema` in `client/src/lib/storage.ts`, and it is deliberately different: `localStorage` holds JSON, so it coerces date strings back into `Date` objects and is stricter about ids and dates than the bare shape.

**A new field on an exercise must go on `exerciseSchema`.** The stored-workout validator is built from it, and zod drops any field it does not know. Leave a field off and it is silently removed the next time the workout is read: that would have erased every superset (`Exercise.superset`) on its first read back. A round-trip test in `client/src/lib/supersets.test.ts` guards that one.

Whatever `shared/` imports ships to every visitor, so it imports zod and nothing else. A lint rule and a unit test both hold that line — a Postgres query builder reached phones through this module once already.

---

## 🚀 Getting started

Requires Node 22.12 or newer. CI and the live site build with the version in `.nvmrc`.

```bash
npm install
npm run dev          # http://localhost:5173
```

Other scripts:

```bash
npm run build        # production build into dist/
npm run check        # TypeScript
npm run lint         # ESLint
npm test             # unit tests (Vitest)
npm run test:e2e     # end-to-end tests (Playwright)
npm run screenshots  # retake the screenshots above, into docs/images
```

---

## 🔧 Testing

Unit tests run under **Vitest**; end-to-end tests drive a real browser with **Playwright**, against a production build rather than the dev server, at both desktop and mobile viewports.

Everything — lint, typecheck, unit, end-to-end — runs on **every pull request** via GitHub Actions, with the end-to-end tests split into four parallel parts.

Playwright needs its browser once:

```bash
npx playwright install chromium
```

The screenshots come from `scripts/screenshots/readme.spec.ts`: three months of made-up training on a fixed date, so they come out the same every time. They are not part of the test suite.

---

## 🔄 Roadmap

* Animations for the exercises that do not have one yet
* Editing custom exercises after they're created (currently add and remove)
* Code-splitting the client bundle
* React 19, once nested dialogs stop closing the one beneath them ([#191](https://github.com/crflanigan/IronPath/issues/191))

---

## 💼 Contributing

PRs welcome. Please open an issue before large changes. CI must be green.

---

## 🔒 License

[AGPLv3](LICENSE). Use it, fork it, run it — but if you host a modified version
for other people, publish your changes.

The exercise animations are rendered from [TalktoFit 3D Exercises](https://github.com/cihataykas/talktofit-3d-exercises), with machines from [gym3d](https://github.com/devteamdrew/gym3d). They keep [their own licenses](client/public/third-party-notices.txt). `node scripts/exercise-loops/render.mjs` draws them.

---

## 🚀 About

IronPath is a personal project built for lifters who value clarity, flexibility, and intelligent defaults. Inspired by the best parts of ActiveTrax, reimagined for modern training.

---

## 🔗 Resources

* [Live app](https://ironpath.app)
* [Releases](https://github.com/crflanigan/IronPath/releases)
* [Project documentation](docs/full-project-overview.md)
