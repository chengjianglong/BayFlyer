# Publishing BayFlyer on the App Store

BayFlyer is published as a free iPhone and iPad app, with optional tips (consumable in-app purchases). This folder holds everything the listing needs:

| File | What it is |
|---|---|
| `iphone-6.9/*.png` | iPhone screenshots, 6.9" display (2868 × 1320). App Store Connect scales these down for the smaller iPhones. |
| `ipad-13/*.png` | iPad screenshots, 13" display (2752 × 2064) |
| `iap-review-screenshot.png` | The tip jar, for the in-app purchases' review screenshot |
| `privacy.html` | The privacy policy. Upload it to `https://www.chengjianglong.com/bayflyer/privacy` (or anywhere public). |

Regenerate the screenshots with `node scripts/appstore-shots.mjs`, with the stable build served on :4173. Build with your own Cesium token first (step 1 below), so Cesium's "default access token" notice isn't in the pictures.

---

## Steps

### 1. Your own Cesium ion token (required)

The app currently falls back to Cesium's shared demo token, which isn't allowed in a published app.

1. At <https://ion.cesium.com/tokens>, create a token for BayFlyer that can read **Google Photorealistic 3D Tiles** (asset 2275207). Add the asset to your account from the Asset Depot if needed.
2. Check that your Cesium plan covers a free public app that accepts tips. The Community plan is for personal and non-commercial use, so ask Cesium or upgrade if you're unsure. Google's 3D Tiles terms apply through Cesium ion.
3. Put the token in `.env.production.local`. Git ignores this file, so the token stays out of the repo.
   ```
   VITE_CESIUM_ION_TOKEN=eyJhbGciOi...
   ```

### 2. App Store Connect setup (one time)

1. Under **Agreements, Tax, and Banking**, accept the **Paid Apps** agreement and add your banking and tax information. In-app purchases need this, even in a free app.
2. Under **Apps → + → New App**:
   - platform: iOS;
   - name: **BayFlyer**;
   - primary language: English (U.S.);
   - bundle ID: `com.chengjianglong.bayflyer` (register it under Certificates, Identifiers & Profiles if it isn't listed);
   - SKU: `bayflyer`.
3. Under **Pricing and Availability**, set the price to **Free** and choose all countries (or the ones you want).
4. Under **In-App Purchases → +**, add three **Consumable** items. The product IDs must match the app exactly.

   | Reference name | Product ID | Price | Display name | Description |
   |---|---|---|---|---|
   | Tip small | `com.chengjianglong.bayflyer.tip.small` | $1.99 | Coffee for the pilot | A small thank-you for BayFlyer. |
   | Tip medium | `com.chengjianglong.bayflyer.tip.medium` | $4.99 | Fuel for a flight | Helps keep the Bay Area in the air. |
   | Tip large | `com.chengjianglong.bayflyer.tip.large` | $9.99 | Hangar sponsor | A generous boost for new features. |

   For each one, add `iap-review-screenshot.png` as the review screenshot, with this review note: *"An optional tip. It unlocks nothing."*
5. Under **App Privacy**:
   - privacy policy URL: the page from `privacy.html`;
   - data collection: **"No, we do not collect data from this app"**. The app has no accounts, analytics or ads, and requests to the map, search and traffic services are made only to serve that request. This is your legal declaration, so read `privacy.html` and confirm you agree.
6. Optional: join the **App Store Small Business Program** (Agreements). Apple's commission on tips drops to 15%.

### 3. Upload a build

```sh
npm run ios:release
```

This checks your token, stamps a new build number, builds in production mode and opens Xcode. Then:
1. Set the run destination to **Any iOS Device (arm64)** and choose **Product → Archive**.
2. In the Organizer, choose **Distribute App → App Store Connect → Upload**, and accept the defaults (automatic signing).
3. After about 10–30 minutes, the build appears under **TestFlight**. Install it on your iPhone with TestFlight and try a tip: the sandbox charges nothing.

### 4. The version page, then submit

Fill in the fields below, attach the build, add the three in-app purchases under **In-App Purchases and Subscriptions** on the version page, then choose **Add for Review → Submit**.

---

## Listing

**Name:** BayFlyer
**Subtitle** (30 max): Fly over the SF Bay Area
**Category:** Games → Simulation. Secondary: Travel.
**Age rating:** 4+. Answer *None* to every content question; there is no unrestricted web access.
**Price:** Free (tips are optional in-app purchases)
**Copyright:** © 2026 Chengjiang Long
**Support URL:** https://www.chengjianglong.com/
**Marketing URL:** https://www.chengjianglong.com/ (optional)
**Privacy Policy URL:** https://www.chengjianglong.com/bayflyer/privacy (wherever you upload `privacy.html`)

**Promotional text** (170 max, editable any time):
> Fly over the real San Francisco Bay Area in photorealistic 3D. Search any address and circle it, chase live airliners, and race under the Golden Gate.

**Keywords** (100 max, comma-separated):
> flight simulator,plane,pilot,aviation,san francisco,bay area,golden gate,3d map,california,aerial

**Description:**
> Fly a light aircraft over the real San Francisco Bay Area: every city, bridge, vineyard and ridge from Point Reyes to San Jose, in photorealistic 3D.
>
> FLY OVER ANY ADDRESS
> Type an address or place, such as your home, your school or a landmark. BayFlyer finds a safe height from the real terrain and buildings, flies you there and circles it, so you can see the neighbourhood from the air. Take the controls any time.
>
> THE WHOLE BAY AREA
> • 23 destinations in five regions: San Francisco, North Bay, East Bay, the Peninsula and Coast, and the South Bay
> • Google Photorealistic 3D Tiles, streamed live
> • The real sun from sunrise to night, with photographic water, reflections and haze
> • Weather: clear, hazy, overcast, and the marine layer pouring through the Golden Gate
>
> A LIVING BAY
> • Real airliners in the sky right now, from live ADS-B data
> • Ferries, container ships and sailboats on the water
>
> CHALLENGES
> • Timed ring courses: under the Golden Gate Bridge, around the Bay, and up Napa Valley
>
> MADE FOR IPHONE AND IPAD
> • A floating thumb stick, throttle lever and rudder, plus optional tilt steering
> • Chase, cockpit and photo-orbit cameras
> • Engine, wind and stall-horn sound
> • Works with a keyboard or game controller too
>
> Free, with no ads and no tracking. If you enjoy it, an optional tip helps keep BayFlyer flying.
>
> Needs an internet connection to stream the 3D map. Map data: Google, via Cesium ion. Live aircraft: adsb.lol.

**What's New (1.0.0):** First release.

**App Review notes:**
> BayFlyer streams photorealistic 3D map tiles over the internet, so please test on Wi-Fi. No account is needed.
> To fly: press Take off. The left thumb steers and the right thumb sets the throttle.
> To see the tips: on the launch screen, tap "♥ Support BayFlyer" (below the settings), or in flight tap ❚❚ (pause) → "Support BayFlyer". The three tips are consumable in-app purchases that unlock nothing.
> To try address search: on the launch screen, under "Then fly to", type e.g. "Coit Tower" and press Take off.

---

## Updates later

1. Bump `version` in `package.json` (for example `1.1.0`).
2. Run `npm run ios:release`, then archive and upload as in step 3.
3. Create a new version in App Store Connect, add What's New, and submit.

Once a new version is live, installed apps show an **Update available** card on the launch screen within a day (`src/update.ts`).
