# Herrmann Estate · Home Assistant

Configuration for the Herrmann house: one clean interface for Paul, Lyss and the caregivers,
on phones and two wall iPads. Built from the requirements doc and tested on a real Home
Assistant instance (with the visionOS theme, Bubble Card, Calendar Card Pro and the custom
Star Jar card) before handoff.

![Home on the 13-inch iPad](docs/screenshots/tablet13_home.png)

## What's in v1

| Area | What you get | File |
| --- | --- | --- |
| Look and feel | visionOS / Liquid Glass theme, automatic light/dark, Bubble Card throughout, one color per kind of thing, things glow only while on | `packages/theme.yaml`, `build_dashboard.py` |
| Home screen | Greeting, calm status pill (green / amber / red), who's home, weather, household (house mode, SNOO, white noise, dinner, to-do), quick actions, climate, today's calendar, money, car, rooms by floor with pop-ups | `dashboards/family.yaml` |
| Calendar | Skylight-style week across the full iPad width, color per person, add events from the tablet, Family To-Do and Groceries lists, tonight's dinner, link to Herrmann Kitchen | `dashboards/family.yaml`, `packages/family_calendar.yaml` |
| Home screen | Greeting and big clock, who's home, a row of live chips (lights on, charging, washer, SNOO, prizes waiting, door unlocked, dinner), a living illustration of the house (sky follows the sun and weather, windows glow when that room's lights are on, roofline twinkles with the Christmas lights, the car glows while charging), weather with daily ranges, and a Rooms list with one-line summaries and a light toggle per room | `www/house-cards.js` |
| Navigation | Floating bottom tab bar (Home, Calendar, Star Jar with prize badge, Money, Model Y, Settings for admins). HA's top bar is hidden with kiosk-mode; wall iPads should sign in as non-admin users so the sidebar hides too | `www/house-cards.js`, kiosk-mode (HACS) |
| Calendar | Skylight-style week: a lane per person, color by person, legend chips to filter, tap a day to add an event, family to-do and groceries in a side rail | Calendar Card Pro (HACS) |
| Money | Net worth with a 1M/3M/1Y/All trend, assets vs debts bars, FIRE progress, this month's budget with a pace marker per category, an accounts list with sync dots, and rent status. Amounts start hidden (percentages only) and hide again 2 minutes after you tap the eye | `www/money-card.js`, `packages/money.yaml` |
| Model Y | Charging status, a power gauge, energy and miles added, monthly cost, savings vs gas, a 14-day charging chart, the plug-in reminder and your electricity rate. Battery, range and car controls (lock, climate) appear once Tesla Fleet is added and its entities are set on the card (`battery`, `range`, `controls`). Optional: put a cut-out photo of your car at `www/model-y.webp` and set `image:` on the card | `www/ev-card.js`, `packages/car.yaml` |
| Star Jar | Kid sticker chart: 10 spots per boy, every star stamps a spot with a full-screen celebration (confetti, big star, "Great job, Parker!", chime) on every screen. 10 stars fills the jar, then it empties into a prize with a bigger party. Tap the gift when the prize is handed over | `www/star-jar-card.js`, `packages/star_jar.yaml` |
| House mode | Home / Away / Night; Away when both phones leave, Home when someone returns; Goodnight and Good morning one-tap scenes | `packages/house_mode.yaml` |
| Status pill | Red for CO or leaks, amber for an unlocked door at night/away, a prize waiting, or laundry done, otherwise "All good" | `packages/house_status.yaml` |
| Lights | Outside lights sunset → midnight; Kitchen, Main Floor, Upstairs, All Inside, Holiday groups | `packages/outside_lights.yaml`, `packages/light_groups.yaml` |
| Alerts | Both phones + both iPads; CO and leaks break through silent mode | `packages/notifications.yaml` |
| Money | Net worth, FIRE progress bar, cash, everyday spending vs plan (bar turns amber when ahead of the month), rentals paid, categories over budget; tap for a full breakdown. Late rent shows on the status pill | `packages/money.yaml` |
| Car | Tesla Wall Connector (local): plugged in / charging, live kW, kWh this charge, kWh and cost this month, 9:30 pm plug-in reminder, charging-finished alert | `packages/car.yaml` |
| Irrigation | The two B-hyve sides never water at the same time | `packages/irrigation.yaml` |
| Home Detail | Everything that didn't make Home: the Roborock (clean all, dock, one room, parts due, and its live floor-plan map with the robot's position and what it has cleaned), laundry and ovens, purifiers / humidifiers / fan / shades / Pura, kids' sound machines and outlets, safety (CO, man door, leak sensors), outside (drip, holiday lights, pet feeder), and Music (Spotify with speaker picker, TV, office display). Groups open with a tap to show each device | `www/house-cards.js` (group, vacuum, media cards) |
| Hedwig | The car's own page: battery and range, labeled Doors / Climate / Charging / Frunk / Trunk / Port buttons, cabin temperature, charge limit (70/80/90/100%), this month's cost and savings, the 14-day chart | `www/ev-card.js` |
| Network | Internet: online, drops this week, speed test, a 24-hour traffic chart and 7 days of speed tests. Wi-Fi: devices per network, pause the kids' iPads, whose phone is on Wi-Fi, and a QR code to join the main Wi-Fi. UniFi gateway / switch / access points / firmware. Unraid: array, CPU, RAM, storage, disk temperatures, Docker apps, parity. Nothing here restarts anything | `packages/network.yaml` |
| Basement | Staged for after the finish: theater scenes (Movie time, Intermission, Lights up), theater, bar, bedroom and bath, utility (sump and water heater leaks, dehumidifier). Hidden until you turn on "Show the Basement tab" | `packages/basement.yaml` |

| Star Jar | Celebration | Calendar |
| --- | --- | --- |
| ![](docs/screenshots/tablet13_starjar.png) | ![](docs/screenshots/phone_celebrate.png) | ![](docs/screenshots/tablet13_calendar.png) |

## Install (after the VM runbook in the requirements doc)

1. **Onboard HA**: Paul (admin) and Lyss logins, home location Mars, PA, US units.
2. **Add-ons**: Samba share and Studio Code Server (or File editor).
3. **HACS**, then from HACS install:
   - Bubble Card (Dashboard)
   - Calendar Card Pro (Dashboard)
   - kiosk-mode (Dashboard), which hides HA's top bar so the floating nav bar takes over
   - visionOS theme (Theme) and the `uix` integration it uses
4. **Copy this repo into `/config`** over the Samba share: `packages/`, `dashboards/`, `www/`.
   Merge `configuration.yaml` into the existing one (keep `default_config:`).
5. **Photos**: put `model-y.png` (the cut-out of Hedwig) and the front photo of the house at `www/house.jpg` (kept out of git on purpose; it shows the house number). The window, lamp and roofline positions in `build_dashboard.py` (HERO) are measured on that photo.
6. **Add the custom card resources**: Settings → Dashboards → ⋮ → Resources → Add
   `/local/star-jar-card.js`, `/local/money-card.js`, `/local/ev-card.js` and `/local/house-cards.js` as JavaScript modules.
7. **Check and restart**: Developer tools → YAML → Check configuration → Restart.
   The Star Jar works now, with no devices needed.
8. **Integrations** (one at a time): TP-Link Kasa, Google Nest, Google Calendar, Remote Calendar
   (school feed), Local To-do (Family To-Do, Groceries), VeSync, Tuya, Govee, LG ThinQ,
   Samsung Smart TV, Tesla Wall Connector, Roborock, UniFi Network, Happiest Baby Snoo, Monarch Money, Google Cast;
   from HACS: GE Home, Kidde HomeSafe, Pura, Orbit B-hyve, Eufy Security.
9. **Rename and place devices** with `ENTITY-MAP.md`. Convert Kasa light switches with
   Helpers → "Change device type of a switch" → Light first.
10. **People**: add Parker and Preston (photos show on their Star Jar cards); attach Paul's and
   Lyss's phones and UniFi trackers to their people.
11. **Phones**: install the Companion app on both iPhones, name them as in the map, allow
    notifications and Critical Alerts, set "Home" as the default dashboard.

## Wall iPads (kitchen 13", hallway 11")

- SimpliDock flush in-wall, powered from the PoE switch through a PoE-to-USB-C splitter.
- iPad Settings → Battery → Charging Optimization: **80% limit**.
- **Tablet login** (you create it; I never set passwords): Settings → People → Users → Add user
  "Wall Tablet", **not** an administrator, "Can only log in from the local network" on.
  Non-admins get no sidebar or Settings tab (kiosk-mode), so caregivers only see the family dashboard.
- Companion app named "Kitchen iPad" / "Hallway iPad", signed in as Wall Tablet, default dashboard "Home".
- Companion app → Settings → **Kiosk mode** on: hides the sidebar and status bar, clock
  screensaver at night, wakes on camera motion.
- Turn on Guided Access (Settings → Accessibility) so the app stays in front.
- Tap the screen once after each restart so the Star Jar chime is allowed to play.

## Changing things

- **Layout**: edit `build_dashboard.py`, run `python3 build_dashboard.py`, copy
  `dashboards/family.yaml` over. Or edit the YAML directly.
- **Star goal**: `goal: 10` in the dashboard and `goal: 10 # STAR GOAL` in `packages/star_jar.yaml`.
- **Avatars**: emoji in `build_dashboard.py` (🦖 Parker, 🚀 Preston); a person photo wins if set.
- **Colors**: the `C = {...}` palette at the top of `build_dashboard.py`.

## Testing locally

`dev/demo_entities.yaml` creates fake devices with the real entity IDs so the dashboard can be
previewed on a throwaway HA instance. Never copy it to the real house.

## Money privacy

Paul and Lyss see real dollars (with percentages alongside) by default; the eye hides them. Only the logins named in
`reveal_users` (Paul, Lyss) get the eye button; on the shared wall-tablet login the eye doesn't
appear, so caregivers only ever see percentages. Revealing on one card reveals every money card
on the screen, and they all hide again after 2 minutes.

## Tabs on the wall iPads

Home, Home Detail, Calendar, Star Jar, Money, Hedwig, Network (and Basement once it's turned on), plus Settings for
admins. When there are more tabs than room, they tighten up and the tab row runs under the clock (the who's-home
circles move down next to the heads-up pill); if that still isn't enough, only the open tab keeps its label. Phones
have Home, Calendar, Star Jar, Money and Hedwig in the bottom bar, and everything else behind **More**.

## Trash and recycling

Pickup is Tuesday morning; recycling every other week. Nothing goes on the calendar: `packages/trash.yaml`
works out the weeks. Monday from 4 pm the heads-up pill and a "Trash night" chip show (tap the chip once
it's at the curb), and both phones get a 7 pm reminder with an "It's at the curb" button. If it ever says
"Trash only" on a recycling week, flip **Swap recycling week** (Settings > Helpers); it counts every other Tuesday from Dec 22, 2026. On a holiday week
turn on **Holiday week** and everything moves to Wednesday; it turns itself off after pickup.

## Countdowns (Calendar page)

Christmas and the other big holidays are built in. Birthdays are in `COUNTDOWN` in `build_dashboard.py`
(everyone's is in). For anything else (a trip, a party), make a Google calendar
called **Special days** and add an all-day event; start the title with an emoji to pick the icon
("🏖️ Beach trip").

## Night screen and photos

From 10 pm to 6 am, after 2 minutes without a touch, the wall iPads show a dim clock, date and weather;
tap anywhere to wake. A doorbell ring still pops the camera. Photos: put them in a folder named
**slideshow** in Home Assistant's media folder, or add an Unraid share (Settings > System > Storage >
Add network storage, usage **Media**, name it `slideshow`), and they fade by behind the clock every
20 seconds. **Pause night screen** (Helpers) turns it off. An iPad can't switch its own screen off from
a web page, so the screen stays lit, just nearly black.

## Network alerts (Paul's phone)

Internet back after an outage (with how long it was down), speed tests under 300 Mbps for 2 hours, a new
device on the network, the gateway / switch / an access point offline for 5 minutes, a server disk over
122 °F, storage over 90 %, the array stopped, and a Sunday note when UniFi firmware is waiting.
`packages/network_alerts.yaml`.

## Backups (after the move to the VM)

Settings > System > Storage > Add network storage: an Unraid share, usage **Backup**. Then Settings >
System > Backups > Set up automatic backups: daily, keep 14, location = that share (plus Home Assistant
Cloud if you use it). Save the encryption key in your password manager. The Network page shows the last
good backup, and the heads-up pill turns amber if none has finished in 2½ days.

## Later: the Basement tab

Settings > Devices & services > Helpers > **Show the Basement tab**. Name the Lutron Caséta devices as in
ENTITY-MAP.md (Basement) and every "Not added yet" row comes alive; the theater scenes already point at them.

## Later: Sophie's Star Jar

Sophie's pink jar (red bow) is already built and hidden. When she's ready, turn on
**Show Sophie's star jar** (`input_boolean.star_jar_sophie`) in Settings → Devices & services →
Helpers, and a third jar appears on the Star Jar page on the iPads and phones.

## Later: Tesla battery and control (optional, free)

The car card is already wired for Tesla Fleet (`TESLA_FLEET` in `build_dashboard.py`, IDs in
`ENTITY-MAP.md`): name the car Hedwig during setup and battery, range, charge limit, time to full,
lock, frunk, trunk, climate, charge port and Start/Stop Charging appear on their own.

The Wall Connector can't see battery level or control charging. To add those without a
subscription: the Tesla Local Control add-on (Bluetooth, at home) and/or the Tesla Fleet
integration with your own Tesla developer account, its public key hosted free on Cloudflare
Pages (`<name>.pages.dev/.well-known/appspecific/com.tesla.3p.public-key.pem`).
The key is generated by HA during Tesla Fleet setup, so this happens after the VM is up.

## Not in v1 (backlog in the requirements doc)

AI daily brief, Herrmann Kitchen hosted on Unraid, Levoit flashing, Tesla BLE board, Bluetooth
proxies, leak sensors, UniFi doorbell, basement theater mode, kids' chores.

### Tesla key Worker (Cloudflare)

Cloudflare is connected to Claude, but that connector can't upload Worker code, so this is a 2-minute dashboard step once Home Assistant has generated the Tesla key:

1. Cloudflare dashboard → Workers & Pages → Create → Start with Hello World → name it `herrmann-tesla-key` → Deploy.
2. Edit code → replace everything with `cloudflare/tesla-key-worker.js`, paste the **public** key into it → Deploy.
3. Open `https://herrmann-tesla-key.<your-subdomain>.workers.dev/.well-known/appspecific/com.tesla.3p.public-key.pem` and check the key shows.
4. In the Tesla developer app, use `herrmann-tesla-key.<your-subdomain>.workers.dev` as the allowed origin/domain.
