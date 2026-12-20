# Finn Tunes 🎵

The music site for **Finn Shapiro**, made to run free on GitHub Pages.

- **Fans' page:** `https://YOUR-GITHUB-NAME.github.io/finn-tunes/`
- **Admin:** `https://YOUR-GITHUB-NAME.github.io/finn-tunes/#admin`

## Put it online (one time, ~5 minutes)

1. Sign in at github.com and create a **new public repository** named `finn-tunes`.
2. On the new repo page, click **"uploading an existing file"**. Drag in **everything in this folder** (`index.html`, `app.js`, `admin.js`, `icons.js`, `themes.js`, `style.css`, `README.md`, and the `data` and `media` folders), then press **Commit changes**.
3. In the repo, open **Settings → Pages**. Under "Build and deployment" choose **Deploy from a branch**, pick branch **main** and folder **/ (root)**, then **Save**.
4. Wait about a minute. Your site is now at `https://YOUR-GITHUB-NAME.github.io/finn-tunes/`.

## Your secret code

The admin unlocks with your own secret code. Under the hood the code locks (encrypts) a GitHub token, which is stored in `data/admin-key.json`.

**Set it up once:** open `#admin`, click **"First time here, or want a new code? Set it up"**, paste a GitHub token, and pick your code.

To make the token:
1. Go to **github.com → Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**.
2. Name it "Finn Tunes admin" and set **Expiration** as long as it allows.
3. Under **Repository access**, choose **Only select repositories** and pick `finn-tunes`.
4. Under **Permissions → Repository permissions**, set **Contents** to **Read and write**, then generate it.

When the token expires, the admin will tell you. Make a new token and run **Set it up** again; you can keep the same code.

⚠️ The locked token is in your public repo, so anyone could try guessing your code. A short or simple code is easier to guess. If someone ever gets in, delete the token on GitHub and set up a new one with a longer code.

## Using the admin

- **New album:** add the cover, the songs, the tracklist and the album name. The artist is always Finn Shapiro. Then pick **Right away** or **Schedule for** a date and time.
- **Discs:** in the tracklist, a line starting with `#` starts a new disc, and the text after `#` is the disc's name:
  ```
  # Side A
  First Song
  Second Song
  # Side B — Night
  Third Song
  ```
  You can rename discs or move songs between them later with **Edit**.
- **Music videos:** click **Edit** on an album, then **Add music video** next to a song. The sync tool opens:
  - **✨ Auto-sync** listens to the video's sound and lines it up with the song for you.
  - Or use the **±** buttons, or **Unlock video → Lock sync here**, to set it by hand.
- **Publish:** edits are saved to GitHub when you press **Publish**. The site updates about a minute later.
- **Downloads:** turn on **Let fans download the songs** for any album.
- **Themes:** there are 16 (8 dark, 8 light). Under **Site theme** in the admin, pick the one new visitors see, then press **Publish**. Fans can switch to any theme with the 🎨 **Theme** button, and their choice is saved on their device.
  - Dark: Midnight Grape, Neon Arcade, Deep Sea Dive, Ember Glow, Forest Rave, Cherry Cola, Galaxy Gold, Vapor Dream
  - Light: Cotton Candy, Lemon Soda, Peach Fuzz, Mint Chip, Sky Splash, Lavender Haze, Paper Tape, Sunset Sorbet

## Good to know

- Each file must be **under 100 MB** (a GitHub limit). For big videos, shrink them first with the free app **HandBrake** using the "Fast 1080p30" preset.
- Scheduled albums don't show on the site until their release time (only a countdown, if you turn that on). But the files are in your public GitHub repo, so someone who goes looking there could find them early.
- MP4 (H.264) videos play in every browser. `.mov` files may not play in Chrome.
