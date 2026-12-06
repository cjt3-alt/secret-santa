# The Boxing Day Bar Crawl — Secret Santa

A Secret Santa sign-up site with an anonymous budget vote and a "who's in" list.

- `docs/` is the website, served by GitHub Pages.
- `apps-script/Code.gs` is the backend. It runs in Google Apps Script and saves to a Google Sheet in your Drive.
- `tools/draw.mjs` runs the draw: everyone goes into one shuffled loop, so nobody gets themselves.

## One-time setup (about 5 minutes)

1. Go to [sheets.new](https://sheets.new) and name the sheet something like `Secret Santa 2026`.
2. Open **Extensions → Apps Script**. Delete what's in the editor, paste in all of `apps-script/Code.gs`, and save.
3. Pick `setup` in the function dropdown, then click **Run**. Google will ask for permission: click **Advanced → Go to (project) (unsafe)**. This is your own script, so that's fine.
4. Open **Execution log** and copy the **ADMIN KEY**. Keep it private.
5. Click **Deploy → New deployment**, choose the ⚙ gear, then **Web app**:
   - Execute as: **Me**
   - Who has access: **Anyone**
   - Click **Deploy** and copy the **Web app URL** (it ends in `/exec`).
6. Paste that URL into `docs/config.js` as `scriptUrl` and push. Or send it to Claude and it'll do this step.

## During sign-ups

- Friends use the main site.
- You check the average budget and who's voted at `/admin.html` using the admin key.

## Running the draw

Tell Claude Code: **"run the Secret Santa draw"** and give it the admin key. It will:

1. Get the participant list from the script, using the admin key.
2. Run `node tools/draw.mjs <list.json> <pairs.json>`, saving both files outside the repo.
3. Send each person one email from your Gmail with their target's name, gift hints and the agreed budget.

The pairs file is never committed. `.gitignore` blocks `*.local.json`.

## If you change the script later

Use **Deploy → Manage deployments → ✎ → Version: New version**. That keeps the same URL.
