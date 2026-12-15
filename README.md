# Momentum

Your workouts, recovery, food, tasks, calendar and goals in one app. It runs on your iPhone like a normal app, works offline, and keeps your data on your phone.

## Put it online (one time, about 5 minutes, on your PC)

1. Unzip this folder.
2. Go to github.com and sign in. Click **+** (top right) › **New repository**.
3. Name it `momentum`, choose **Public**, and click **Create repository**.
4. On the next page, click **uploading an existing file**.
5. Open the unzipped `momentum` folder, select **everything inside it** (index.html, css, js, fonts, icons, vendor and the rest), and drag it all onto the GitHub page. Use Chrome or Edge so the folders upload too.
6. Click **Commit changes**.
7. Go to **Settings › Pages**. Under "Build and deployment", set Source to **Deploy from a branch**, Branch to **main** and folder to **/ (root)**, then click **Save**.
8. Wait 1–2 minutes and refresh. Your link appears at the top of that page: `https://YOUR-USERNAME.github.io/momentum/`

## Install it on your iPhone

1. Open your link in **Safari**.
2. Tap the **Share** button, then **Add to Home Screen**, then **Add**.
3. Open Momentum from the new icon. It runs full screen with no browser bar.

## AI setup (one time, about 5 minutes)

Meal scan and the daily food check use your own Claude API key. The key is saved only on your phone. It isn't in the code, on GitHub, or in your backups.

**1. Get API credits.** Go to platform.claude.com and sign in. This is the Claude Console, separate from the Claude app. Open **Settings › Billing**, click **Buy credits**, and buy a small amount like $5. **Leave auto-reload off.** Then the API simply stops when the credits run out, so you can never spend more than you put in.

**2. Optional extra cap.** On the **Workspaces** page (platform.claude.com/settings/workspaces), click **Create workspace** and name it `Momentum`. Select it, click **Spend limits**, then **Change limit**, and set a monthly limit such as $2. The Default workspace can't have its own limit, which is why you make a new one.

**3. Create the key.** Open **API keys**, click **Create key**, name it `Momentum` (pick the Momentum workspace if you made one), and copy it. It starts with `sk-ant-`.

**4. Add it to the app.** In Momentum, go to **Today › Settings (top right) › AI**, paste the key, tap **Save key**, then tap **Test key**. You should see "Your key works."

**Cost:** with the default Fast model (Haiku 5.5), each scan or food check costs a tiny fraction of a cent, so $5 lasts a very long time. "Most accurate" (Sonnet 5.5) costs roughly 1 cent per scan. The food check runs once each time today's log changes, and you can turn it off in Settings › AI. Check your actual usage anytime on the Billing page.

**If you lose your phone,** delete the key on the API keys page in the Console. It stops working right away.

## Using the AI features

**Meal scan**
1. Food tab › **Scan meal**. Take a photo or pick one from your library.
2. Optionally say what it is ("Chipotle bowl, white rice, double chicken"), and pick All / Half / A few bites.
3. Tap **Estimate**. You get the calories and macros plus a one- or two-sentence take on how healthy the meal is. Fix anything that's off, slide the portion size if needed, and tap **Log it**.

If there's no internet, or the AI can't tell what the food is, it opens the normal food form with whatever it figured out, so you can finish by hand.

**Daily food check.** A few seconds after you log food for today, the Food tab shows whether the day is looking healthy, mixed or unhealthy so far, with a short reason and one tip. The same rating shows on the Today screen. Tap the arrows on the card to check again. For past days, tap **Check my food**.

## Training

- **Body map.** Train tab › Recovery. Green muscles are ready, amber are almost ready, red are resting. Tap a muscle (on the drawing or the list under it) to see your records for it, when it'll be ready, and **Mark as resting** (for training the app doesn't know about) or **Mark as ready**. You can change how long each muscle rests there too.
- **Next-set suggestions.** When you add an exercise you've done before, the "Last time" box shows **Try today**. If you got 10+ reps on your top set, it adds weight (5 lb, or 10 lb for legs and deadlifts) and aims for 8 reps. Otherwise it keeps the weight and adds a rep. Set 1 is prefilled with it, so tapping the check mark logs it.
- **Gym calendar.** Train tab, under the body map. Days you trained are filled in. Tap one to see that workout.
- **Rest timer** is off now. Turn it back on in Settings › Training if you want a countdown between sets.

## Colors

Settings › Appearance has three colorways: Violet (default), Ocean and Ember.

## Good to know

- **Your data stays on your phone.** Nothing is uploaded, and the GitHub page only holds the app's code. Back up every week or two in Settings › Back up my data, and save the file to iCloud Drive.
- **Reminders:** reminders pop up in the app while it's open. For an alert when the app is closed, open the task and tap **Save and add to iPhone Calendar**. Then open the file from Files › Downloads and tap **Add to Calendar**.
- **Barcode scanning** uses Open Food Facts, a free food database. Allow camera access the first time. If a product isn't in the database, enter it once from the label and it's saved for next time.
- **Updating the app:** upload the changed files the same way, and GitHub replaces the old ones. Change `VERSION` at the top of `sw.js` so your phone notices the update. The next time you open the app, it downloads the new version and reloads by itself. If it doesn't, close the app and open it again.

## How the code is organized

- `index.html`: the page shell
- `css/app.css`: all styling. The three colorways are at the top (`:root` is Violet; Ocean and Ember follow).
- `js/store.js`: the data the app saves, plus default settings
- `js/logic.js`: recovery, records, streaks, weekly recap and goal math
- `js/ai.js`: the Claude features. It shrinks meal photos, holds the instructions sent to Claude (meal scan and daily food check), calls the API and checks the reply.
- `js/foodcheck.js`: decides when to run the daily food check and saves the result
- `js/bodymap.js`: the front/back body drawing on the Train tab
- `js/views/`: one file per tab (today, train, food, goals, progress, settings), plus `meal.js` for the meal scan screens
- `sw.js`: offline support
- `vendor/html5-qrcode.min.js`: the barcode reader (Apache 2.0 license)
- `fonts/`: Plus Jakarta Sans (SIL Open Font License)
