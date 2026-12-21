// Finn Tunes home-screen widget for the free "Scriptable" app (iPhone / iPad).
// Shows the next album countdown, or the newest album. Tap it to open Finn Tunes.
const SITE = 'https://qwerty-ally.github.io/finn-tunes/';

async function getJSON(url) { const r = new Request(url + '?t=' + Date.now()); return r.loadJSON(); }
async function getImage(url) { try { return await new Request(url).loadImage(); } catch (e) { return null; } }

const data = await getJSON(SITE + 'data/albums.json');
const now = Date.now();
const albums = (data.albums || []).map(a => ({ ...a, at: new Date(a.releaseAt).getTime() }));
const upcoming = albums.filter(a => a.at > now && a.teaser).sort((x, y) => x.at - y.at)[0];
const latest = albums.filter(a => a.at <= now).sort((x, y) => y.at - x.at)[0];
const show = upcoming || latest;

const w = new ListWidget();
w.url = show ? `${SITE}#/album/${show.id}` : SITE;
const g = new LinearGradient();
g.colors = [new Color('#ff4fa3'), new Color('#14070f')];
g.locations = [0, 1];
w.backgroundGradient = g;
w.setPadding(12, 12, 12, 12);

const cover = show && show.cover ? await getImage(SITE + show.cover) : null;
if (cover) {
  w.backgroundImage = cover;
  const shade = new LinearGradient();
  shade.colors = [new Color('#000000', 0.05), new Color('#000000', 0.75)];
  shade.locations = [0, 1];
  w.backgroundGradient = shade;
}

const top = w.addText('FINN TUNES');
top.font = Font.boldSystemFont(10);
top.textColor = new Color('#ffffff', 0.85);
w.addSpacer();

if (show) {
  const title = w.addText(show.title);
  title.font = Font.boldSystemFont(16);
  title.textColor = Color.white();
  title.minimumScaleFactor = 0.6;
  title.lineLimit = 2;
  if (upcoming) {
    const label = w.addText('Drops in');
    label.font = Font.systemFont(11);
    label.textColor = new Color('#ffffff', 0.85);
    // a live countdown the phone updates by itself
    const d = w.addDate(new Date(upcoming.at));
    d.applyTimerStyle();
    d.font = Font.boldMonospacedSystemFont(14);
    d.textColor = new Color('#ff9ccc');
  } else {
    const sub = w.addText('Finn Shapiro · Out now');
    sub.font = Font.systemFont(11);
    sub.textColor = new Color('#ffffff', 0.85);
  }
} else {
  const t = w.addText('Music by Finn Shapiro');
  t.font = Font.boldSystemFont(15);
  t.textColor = Color.white();
}

w.refreshAfterDate = new Date(now + 30 * 60 * 1000);
if (config.runsInWidget) Script.setWidget(w); else await w.presentSmall();
Script.complete();
