// BayFlyer for macOS (iMac, MacBook): an Electron shell around the web build in dist/.
//
// The game is served from a private app:// origin (not file://) so Cesium's web workers, fetch()
// and localStorage behave exactly as they do on the web. The same handler relays live air traffic
// (app://bayflyer/adsb/... -> https://api.adsb.lol/...), because adsb.lol sends no CORS headers.
const { app, BrowserWindow, Menu, dialog, nativeTheme, net, protocol, shell } = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const { pathToFileURL } = require("node:url");

const SCHEME = "app";
const HOST = "bayflyer";
const WEBSITE = "https://www.chengjianglong.com/";
const EMAIL = "chengjiang.long@gmail.com";
const ADSB = "https://api.adsb.lol";

// dist/ sits next to this file when packaged (desktop/app/), and at the repo root in development.
const DIST = [path.join(__dirname, "dist"), path.join(__dirname, "..", "dist")].find((d) =>
  fs.existsSync(path.join(d, "index.html")),
);

protocol.registerSchemesAsPrivileged([
  { scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
]);

if (!app.requestSingleInstanceLock()) app.quit();

// Live-traffic relay with a short cache, so several polls in a row cost one upstream request.
const trafficCache = new Map();
async function relayTraffic(pathname, search) {
  const upstream = ADSB + pathname.replace(/^\/adsb/, "") + search;
  if (!/^\/v2\//.test(new URL(upstream).pathname)) return new Response("not found", { status: 404 });
  const hit = trafficCache.get(upstream);
  if (hit && Date.now() - hit.at < 4000) return new Response(hit.body, { headers: { "content-type": "application/json" } });
  try {
    const res = await net.fetch(upstream, { headers: { accept: "application/json" } });
    const body = await res.text();
    if (res.ok) trafficCache.set(upstream, { at: Date.now(), body });
    return new Response(body, { status: res.status, headers: { "content-type": "application/json" } });
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), { status: 502 });
  }
}

function serveFile(pathname) {
  const rel = decodeURIComponent(pathname).replace(/^\/+/, "") || "index.html";
  const file = path.normalize(path.join(DIST, rel));
  if (!file.startsWith(DIST)) return new Response("forbidden", { status: 403 });
  return net.fetch(pathToFileURL(file).toString());
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1600,
    height: 960,
    minWidth: 960,
    minHeight: 600,
    title: "BayFlyer",
    backgroundColor: "#05080c",
    show: false,
    webPreferences: {
      contextIsolation: true,
      sandbox: true,
      backgroundThrottling: false,
      autoplayPolicy: "no-user-gesture-required",
    },
  });
  win.once("ready-to-show", () => win.show());

  // Links (developer website, email) open in the default browser / mail app, never in the game window.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^(https?|mailto):/.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (e, url) => {
    if (!url.startsWith(`${SCHEME}://${HOST}/`)) {
      e.preventDefault();
      if (/^(https?|mailto):/.test(url)) shell.openExternal(url);
    }
  });

  win.loadURL(`${SCHEME}://${HOST}/index.html`);
  return win;
}

function showAbout() {
  dialog.showMessageBox({
    type: "info",
    title: "About BayFlyer",
    message: `BayFlyer ${app.getVersion()}`,
    detail:
      "Fly above the San Francisco Bay Area.\n\n" +
      "Developed by Chengjiang Long\n" +
      `${EMAIL}\n${WEBSITE}\n\n` +
      "Map data: Google Photorealistic 3D Tiles via Cesium ion.\nLive aircraft: adsb.lol.",
    buttons: ["OK", "Visit website"],
  }).then(({ response }) => response === 1 && shell.openExternal(WEBSITE));
}

function buildMenu() {
  const template = [
    {
      label: "BayFlyer",
      submenu: [
        { label: "About BayFlyer", click: showAbout },
        { type: "separator" },
        { role: "services" },
        { type: "separator" },
        { role: "hide" },
        { role: "hideOthers" },
        { role: "unhide" },
        { type: "separator" },
        { role: "quit" },
      ],
    },
    { role: "editMenu" },
    {
      label: "View",
      submenu: [
        { role: "togglefullscreen" },
        { type: "separator" },
        { role: "resetZoom" },
        { role: "zoomIn" },
        { role: "zoomOut" },
        { type: "separator" },
        { role: "reload" },
        ...(app.isPackaged ? [] : [{ role: "toggleDevTools" }]),
      ],
    },
    { role: "windowMenu" },
    {
      role: "help",
      submenu: [
        { label: "Developer website", click: () => shell.openExternal(WEBSITE) },
        { label: "Contact the developer", click: () => shell.openExternal(`mailto:${EMAIL}?subject=BayFlyer`) },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

app.setAboutPanelOptions({
  applicationName: "BayFlyer",
  credits: `Developed by Chengjiang Long\n${EMAIL}\n${WEBSITE}`,
  website: WEBSITE,
});

app.whenReady().then(() => {
  if (!DIST) {
    dialog.showErrorBox("BayFlyer", "The game files are missing. Run `npm run build` first.");
    app.quit();
    return;
  }
  nativeTheme.themeSource = "dark";
  protocol.handle(SCHEME, (req) => {
    const { host, pathname, search } = new URL(req.url);
    if (host !== HOST) return new Response("not found", { status: 404 });
    if (pathname.startsWith("/adsb/")) return relayTraffic(pathname, search);
    return serveFile(pathname);
  });
  buildMenu();
  const win = createWindow();
  app.on("second-instance", () => {
    if (win.isMinimized()) win.restore();
    win.focus();
  });
  app.on("activate", () => BrowserWindow.getAllWindows().length === 0 && createWindow());
});

app.on("window-all-closed", () => app.quit());
