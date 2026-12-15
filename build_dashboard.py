"""Generate dashboards/family.yaml for the Herrmann house (v1).

Design rules (from the requirements doc + the "Wall Panel Design Language"):
  - Calm by default: a green "All good" pill; amber = attention, red = act now.
  - One color per kind of thing, everywhere; things glow only while active.
  - Summary, then pop-up: the home screen summarizes, rooms open Bubble pop-ups.
  - Phones first; the same sections reflow to 3-4 columns on the 13" and 11" iPads.
  - visionOS / Liquid Glass theme does the glass, blur and automatic dark/light.
Run:  python3 build_dashboard.py   (writes dashboards/family.yaml)
"""
import os
import yaml

# ---------------------------------------------------------------- colors
C = {
    # people
    "paul": "#3B82F6", "lyss": "#EC4899", "parker": "#22C55E",
    "preston": "#0EA5E9", "sophie": "#A855F7", "family": "#14B8A6",
    "school": "#EAB308", "meals": "#EF4444", "events": "#F97316",
    # roles
    "light": "#FBBF24", "climate": "#38BDF8", "ok": "#34D399", "attention": "#FBBF24",
    "alert": "#FF5D7A", "ev": "#2DD4BF", "accent": "#8D7BFF", "holiday": "#EF4444",
    "money": "#34D399", "baby": "#A855F7",
}


def glow(color, on_states=("on",)):
    """Bubble style: icon + soft fill in `color` only while the entity is active."""
    cond = " || ".join(f"state === '{s}'" for s in on_states)
    return (
        f".bubble-icon {{ color: ${{({cond}) ? '{color}' : ''}} !important; }}\n"
        f".bubble-button-card-container {{ background: ${{({cond}) ? 'color-mix(in srgb, {color} 22%, var(--bubble-main-background-color))' : ''}} !important; }}"
    )


def tint(color):
    return f".bubble-icon {{ color: {color} !important; }}"


def bubble(card_type, **kw):
    c = {"type": "custom:bubble-card", "card_type": card_type}
    c.update(kw)
    return c


def light(entity, name, icon="mdi:lightbulb-group", slider=True):
    return bubble("button", button_type="slider" if slider else "switch",
                  entity=entity, name=name, icon=icon, show_state=True,
                  styles=glow(C["light"]))


def toggle(entity, name, icon, color, on_states=("on",)):
    cond = " || ".join(f"state === '{s}'" for s in on_states)
    return bubble("button", button_type="switch", entity=entity, name=name,
                  icon=icon, show_state=True,
                  styles=glow(color, on_states) + (
                      f"\n.bubble-button-background {{ background-color: ${{({cond}) ? '{color}' : ''}} !important; opacity: .45 !important; }}"))


def state(entity, name, icon, color=None, tap=None, **kw):
    c = bubble("button", button_type="state", entity=entity, name=name,
               icon=icon, show_state=True, **kw)
    if color:
        c["styles"] = tint(color)
    if tap:
        c["tap_action"] = tap
    return c


def action_btn(name, icon, script, color):
    return bubble("button", button_type="name", name=name, icon=icon,
                  tap_action={"action": "perform-action", "perform_action": script},
                  styles=tint(color))


def room(entity, name, icon, hash_):
    """Room tile: glows amber while its lights are on; tap opens the room."""
    return bubble("button", button_type="state", entity=entity, name=name,
                  icon=icon, show_state=True, styles=glow(C["light"]),
                  tap_action={"action": "navigate", "navigation_path": hash_},
                  hold_action={"action": "toggle"})


def popup(hash_, name, icon, cards, entity=None):
    """Bubble Card v3.2+ standalone pop-up."""
    p = bubble("pop-up", hash=hash_, name=name, icon=icon, cards=cards)
    if entity:
        p["entity"] = entity
    return p


def heading(text, icon=None):
    h = {"type": "heading", "heading": text, "heading_style": "title"}
    if icon:
        h["icon"] = icon
    return h


def cols(card, n):
    card["grid_options"] = {"columns": n}
    return card


def half(card):
    return cols(card, 6)


def full(card):
    return cols(card, 12)


def person(entity, name, color):
    """Who's home: colored when home, faded when away."""
    return bubble(
        "button", button_type="state", entity=entity, name=name, icon="mdi:account",
        show_state=True, tap_action={"action": "more-info"},
        styles=(
            f".bubble-icon-container {{ box-shadow: 0 0 0 3px {color}; }}\n"
            f".bubble-icon {{ color: {color} !important; }}\n"
            ".bubble-button-card-container { opacity: ${state === 'home' ? 1 : 0.45}; }"
        ),
    )


# ---------------------------------------------------------------- home view
GREETING = {
    "type": "markdown", "text_only": True,
    "content": (
        "{% set h = now().hour %}\n"
        "# {{ 'Good morning' if h < 12 else 'Good afternoon' if h < 17 else 'Good evening' }}\n"
        "{{ now().strftime('%A, %B %-d') }}"
    ),
}

STATUS_PILL = bubble(
    "button", button_type="state", entity="sensor.house_status",
    name="{{ state_attr('sensor.house_status', 'message') or 'All good' }}",
    show_state=False, show_icon=True,
    tap_action={"action": "more-info"},
    styles=(
        ".bubble-button-card-container { background: ${state === 'alert' ? "
        f"'color-mix(in srgb, {C['alert']} 30%, var(--bubble-main-background-color))' : state === 'attention' ? "
        f"'color-mix(in srgb, {C['attention']} 24%, var(--bubble-main-background-color))' : "
        f"'color-mix(in srgb, {C['ok']} 16%, var(--bubble-main-background-color))'}} !important; }}\n"
        ".bubble-icon { color: ${state === 'alert' ? "
        f"'{C['alert']}' : state === 'attention' ? '{C['attention']}' : '{C['ok']}'}} !important; }}\n"
        ".bubble-name { font-weight: 700; }"
    ),
)

header = {"type": "grid", "cards": [
    full(GREETING),
    full(STATUS_PILL),
    cols(person("person.paul", "Paul", C["paul"]), 6),
    cols(person("person.lyss", "Lyss", C["lyss"]), 6),
    full({"type": "weather-forecast", "entity": "weather.forecast_home", "name": "Mars, PA",
          "show_forecast": True, "forecast_type": "daily"}),
]}

household = {"type": "grid", "cards": [
    heading("Household", "mdi:home-heart"),
    full(bubble("select", entity="input_select.house_mode", name="House mode",
                icon="mdi:home-switch", styles=tint(C["accent"]))),
    half(state("sensor.snoo_state", "SNOO", "mdi:cradle", C["baby"])),
    half(state("switch.sophie_sound_machine", "White noise", "mdi:music-note",
               C["baby"], tap={"action": "toggle"})),
    half(state("sensor.tonights_dinner", "Dinner", "mdi:silverware-fork-knife",
               C["meals"], tap={"action": "navigate", "navigation_path": "/family-home/calendar"})),
    half(state("todo.family_to_do", "To-do", "mdi:format-list-checks", C["family"],
               tap={"action": "navigate", "navigation_path": "/family-home/calendar"})),
]}

quick = {"type": "grid", "cards": [
    heading("Quick actions", "mdi:flash"),
    full(action_btn("Leaving the house", "mdi:home-export-outline", "script.leaving_home", "#6366F1")),
    half(toggle("light.all_inside_lights", "All lights", "mdi:home-lightbulb", C["light"])),
    half(toggle("light.outside_lights", "Outside", "mdi:outdoor-lamp", C["light"])),
    half(action_btn("Goodnight", "mdi:weather-night", "script.goodnight", C["accent"])),
    half(action_btn("Good morning", "mdi:weather-sunny", "script.good_morning", C["light"])),
    half(toggle("switch.holiday_lights", "Christmas lights", "mdi:pine-tree", C["holiday"])),
    half(state("lock.man_door", "Man door", "mdi:lock", tap={"action": "more-info"},
               styles=".bubble-icon { color: ${state === 'locked' ? '" + C["ok"] + "' : '" + C["alert"] + "'} !important; }")),
    half(state("vacuum.robot_vacuum", "Vacuum", "mdi:robot-vacuum", C["accent"],
               tap={"action": "more-info"})),
    half(bubble("button", button_type="name", name="Star Jar", icon="mdi:star-face",
                tap_action={"action": "navigate", "navigation_path": "/family-home/star-jar"},
                styles=tint("#F5A524"))),
]}

climate = {"type": "grid", "cards": [
    heading("Climate", "mdi:thermostat"),
    full(bubble("climate", entity="climate.downstairs", name="Downstairs", show_state=True,
                styles=tint(C["climate"]))),
    full(bubble("climate", entity="climate.upstairs", name="Upstairs", show_state=True,
                styles=tint(C["climate"]))),
]}

today = {"type": "grid", "cards": [
    heading("Today", "mdi:calendar-today"),
    full({
        "type": "custom:calendar-card-pro",
        "entities": [
            {"entity": "calendar.family", "color": C["family"], "label": "👪"},
            {"entity": "calendar.paul", "color": C["paul"], "label": "P"},
            {"entity": "calendar.lyss", "color": C["lyss"], "label": "L"},
            {"entity": "calendar.school", "color": C["school"], "label": "🏫"},
            {"entity": "calendar.meals", "color": C["meals"], "label": "🍽️"},
        ],
        "view": "list", "days_to_show": 2, "show_empty_today": True,
        "background_color": "transparent",
        "tap_action": {"action": "navigate", "navigation_path": "/family-home/calendar"},
    }),
]}

def bar(color, expr):
    """Bubble style: fill the tile like a progress bar. `expr` is JS returning 0-100."""
    return (
        ".bubble-button-card-container { background: linear-gradient(90deg, "
        f"color-mix(in srgb, {color} 32%, var(--bubble-main-background-color)) ${{Math.min(Math.max({expr}, 0), 100)}}%, "
        f"var(--bubble-main-background-color) ${{Math.min(Math.max({expr}, 0), 100)}}%) !important; }}\n"
        f".bubble-icon {{ color: {color} !important; }}"
    )


MONEY_CATEGORIES = [
    {"key": "groceries", "name": "Groceries", "icon": "mdi:cart-outline"},
    {"key": "restaurants", "name": "Restaurants", "icon": "mdi:silverware-fork-knife"},
    {"key": "amazon", "name": "Amazon", "icon": "mdi:package-variant"},
    {"key": "shopping", "name": "Shopping", "icon": "mdi:shopping-outline"},
]
MONEY_RENTALS = [
    {"key": "234_maple_ridge_income", "name": "234 Maple Ridge"},
    {"key": "236_maple_ridge_income", "name": "236 Maple Ridge"},
]

# Home tile: net worth, 30-day trend, this month's spending (tap opens #money)
money = {"type": "grid", "cards": [
    heading("Money", "mdi:cash"),
    full({"type": "custom:money-card", "mode": "compact", "navigate": "/family-home/money", "privacy": True,
          "reveal_users": ["Paul", "Lyss"], "reveal_default": True}),
]}

# Tesla's own render of the car (the same "compositor" image the Tesla account shows).
# For the exact car, copy the image URL from tesla.com > Account > My products and paste it here.
# Car picture: a cut-out of the car saved as www/model-y.png (e.g. cropped from a Tesla
# app screenshot). Until that file exists the card shows a drawn car in CAR_COLOR.
TESLA_IMAGE = "/local/model-y.png"
TESLA_IMAGE_UNPLUGGED = "/local/model-y-unplugged.png"   # optional; falls back to model-y.png
CAR_COLOR = "#d7263d"
CAR_NAME = "Hedwig"
# Tesla Fleet entities. HA names them after the car ("Hedwig" -> hedwig_*). They don't exist
# until Tesla Fleet is set up; the card leaves out anything missing, so these are safe now.
TESLA_FLEET = {
    "battery": "sensor.hedwig_battery_level",
    "range": "sensor.hedwig_battery_range",
    "charge_limit": "number.hedwig_charge_limit",
    "time_to_full": "sensor.hedwig_time_to_full_charge",
    "lock": "lock.hedwig_lock",
    "frunk": "cover.hedwig_frunk",
    "trunk": "cover.hedwig_trunk",
    "climate": "climate.hedwig_climate",
    "charge_port": "cover.hedwig_charge_port_door",
    "charge_switch": "switch.hedwig_charge",
    "inside_temp": "sensor.hedwig_inside_temperature",
    "outside_temp": "sensor.hedwig_outside_temperature",
    "odometer": "sensor.hedwig_odometer",
    "tires": {"fl": "sensor.hedwig_tire_pressure_front_left", "fr": "sensor.hedwig_tire_pressure_front_right",
              "rl": "sensor.hedwig_tire_pressure_rear_left", "rr": "sensor.hedwig_tire_pressure_rear_right"},
}
CAR_PAGE = "/family-home/hedwig"
# Home tile: car + charging at a glance (tap opens the Hedwig page)
car = {"type": "grid", "cards": [
    heading(CAR_NAME, "mdi:car-electric"),
    full({"type": "custom:ev-card", "mode": "compact", "style": "app", "name": CAR_NAME, "navigate": CAR_PAGE,
          "image": TESLA_IMAGE, "image_unplugged": TESLA_IMAGE_UNPLUGGED, "car_color": CAR_COLOR, **TESLA_FLEET}),
]}

# Only Paul's and Lyss's logins get the eye button; the wall-tablet login always sees percentages.
MONEY_BASE = {"type": "custom:money-card", "mode": "full", "privacy": True, "reveal_users": ["Paul", "Lyss"],
              "reveal_default": True,  # Paul and Lyss see dollars by default; the eye hides them
              "categories": MONEY_CATEGORIES, "rentals": MONEY_RENTALS, "bills": "calendar.bills"}


# ---------------------------------------------------------------- v1.1 home layout
NAV_ITEMS = [
    {"name": "Home", "icon": "mdi:home-variant", "navigate": "/family-home/home"},
    {"name": "Home Detail", "icon": "mdi:home-search-outline", "navigate": "/family-home/home-detail", "bar": "more"},
    {"name": "Calendar", "icon": "mdi:calendar-heart", "navigate": "/family-home/calendar",
     "badge": "sensor.events_left_today", "badge_color": C["family"]},
    {"name": "Star Jar", "icon": "mdi:star-face", "navigate": "/family-home/star-jar",
     "badge": "sensor.prizes_waiting", "badge_color": "#F5A524"},
    {"name": "Money", "icon": "mdi:cash", "navigate": "/family-home/money"},
    {"name": CAR_NAME, "icon": "mdi:car-electric", "navigate": CAR_PAGE},
    # on phones these sit behind "More"; Basement stays hidden until the finish is done
    {"name": "Network", "icon": "mdi:lan", "navigate": "/family-home/network", "bar": "more"},
    {"name": "Basement", "icon": "mdi:home-floor-b", "navigate": "/family-home/basement", "bar": "more",
     "show_if": "input_boolean.basement_ready"},
]
# wall iPads (1000px+) show these tabs in the header; phones keep the floating bottom bar
NAV = {"type": "custom:house-nav-card", "base": "/family-home", "items": NAV_ITEMS,
       "doorbell": {"camera": "camera.front_doorbell", "ring": "event.front_doorbell_chime", "name": "Front door"}}
# Night screen on the wall iPads: dim clock (and photos from Media > slideshow, if any) after 10 pm
# once nobody has touched it for 2 minutes; tap to wake. "Pause night screen" helper turns it off.
NAV["night"] = {"start": "22:00", "end": "06:00", "idle_minutes": 2, "weather": "weather.forecast_home",
                "photos": "media-source://media_source/local/slideshow", "photo_seconds": 20,
                "pause": "input_boolean.pause_night_screen"}
NAV_HOME = dict(NAV, hide_min_width=1000)

HEADER_CARD = {
    "type": "custom:house-header-card",
    "status": "sensor.house_status",
    "family_name": "Herrmann Family",
    "weather": "weather.forecast_home",
    "nav": NAV_ITEMS,
    "people": [
        {"entity": "person.paul", "name": "Paul", "color": C["paul"]},
        {"entity": "person.lyss", "name": "Lyss", "color": C["lyss"]},
    ],
    "chips": [
        {"entity": "light.all_inside_lights", "name": "{count_on} lights on", "sub": "{names_on}",
         "icon": "mdi:lightbulb-group", "color": C["light"]},
        {"entity": "lock.man_door", "active": ["unlocked", "open"], "name": "Man door unlocked",
         "sub": "Tap to see", "icon": "mdi:lock-open-variant", "color": C["alert"]},
        {"entity": "sensor.car_charging_status", "active": ["Charging"], "name": "Charging",
         "sub": CAR_NAME + " · {s:sensor.car_charging_power} kW", "icon": "mdi:ev-station",
         "color": C["ev"], "tap": CAR_PAGE},
        {"entity": "binary_sensor.trash_tonight", "active": ["on"], "name": "Trash night",
         "sub": "{s:binary_sensor.trash_tonight:what} · tap when out", "icon": "mdi:delete-empty", "color": "#94A3B8",
         "tap": "toggle", "toggle_entity": "input_boolean.trash_at_curb"},
        {"entity": "sensor.washer_status", "inactive": ["off", "power_off", "Power off", "idle", "Off"],
         "name": "Washer", "sub": "{state}", "icon": "mdi:washing-machine", "color": C["climate"], "tap": "#laundry"},
        {"entity": "sensor.dryer_status", "inactive": ["off", "power_off", "Power off", "idle", "Off"],
         "name": "Dryer", "sub": "{state}", "icon": "mdi:tumble-dryer", "color": "#FF8C1A", "tap": "#laundry"},
        {"entity": "sensor.snoo_state", "inactive": ["off", "stop", "Off", "Stopped", "none"],
         "name": "SNOO", "sub": "{state}", "icon": "mdi:cradle", "color": C["baby"], "tap": "#sophie"},
        {"entity": "sensor.prizes_waiting", "above": 0, "name": "{state} prize waiting",
         "sub": "Star Jar", "icon": "mdi:gift", "color": "#F5A524", "tap": "/family-home/star-jar"},
        {"entity": "sensor.tonights_dinner", "inactive": ["none", "None", ""], "name": "Dinner",
         "sub": "{state}", "icon": "mdi:silverware-fork-knife", "color": C["meals"], "tap": "/family-home/calendar"},
        {"entity": "switch.holiday_lights", "name": "Christmas lights", "sub": "On",
         "icon": "mdi:pine-tree", "color": C["holiday"], "tap": "#outside"},
        {"entity": "vacuum.robot_vacuum", "active": ["cleaning", "returning"], "name": "Vacuum",
         "sub": "{state}", "icon": "mdi:robot-vacuum", "color": C["accent"]},
    ],
}

# Your house: www/house.jpg (front photo, 2576x1450). Coordinates are photo pixels.
# Windows glow when their room's lights are on; edit the room for each window here.
HERO = {"type": "custom:house-hero-card", "caption": "Herrmann Estate", "height": 360,
        "image": "/local/house.jpg", "image_size": [2576, 1450], "view": [560, 130, 2190, 1080],
        "holiday": "switch.holiday_lights", "outside": "light.outside_lights",
        "car": "sensor.car_charging_status", "navigate": "#outside",
        "photo_windows": [
            # Sophie's room has no smart light yet: add one and put it here to make these glow
            {"name": "Sophie (left)", "entity": "light.sophie_room_lights", "x": 1274, "y": 521, "w": 60, "h": 108},
            {"name": "Sophie (right)", "entity": "light.sophie_room_lights", "x": 1421, "y": 521, "w": 60, "h": 108},
            # two-story foyer: no smart switch yet
            {"name": "Foyer", "entity": None, "x": 1604, "y": 521, "w": 60, "h": 108},
            {"name": "Preston (left)", "entity": "light.preston_room_lights", "x": 1787, "y": 521, "w": 61, "h": 108},
            {"name": "Preston (right)", "entity": "light.preston_room_lights", "x": 1935, "y": 521, "w": 62, "h": 108},
            {"name": "Over garage", "entity": "light.game_room_light", "x": 944, "y": 549, "w": 44, "h": 72},
            {"name": "Lyss's office", "entity": "light.lyss_office_lights", "x": 1822, "y": 745, "w": 174, "h": 140},
        ],
        # outside lights (light.outside_lights) = the uplighting that washes the brick front;
        # facade outline below is in photo pixels

        "photo_facade": [[676, 990], [668, 688], [968, 402], [1205, 640], [1198, 488], [1384, 306],
                         [1563, 482], [1712, 482], [1886, 300], [2088, 490], [2072, 500], [2072, 990]],
        # garage sconces are on their own switch; set it here once it's in HA
        "lamps_entity": "light.front_lights",
        "photo_lamps": [[705, 790], [1205, 795], [1523, 800]],
        # the lamp post runs on its own dusk sensor: always lit after dark
        "photo_dusk_lamps": [[1695, 768]],
        # holiday lights: twinkle in the front beds + glow on the door wreath
        "photo_twinkle": [[1790, 900, 2110, 1000, 26], [560, 930, 700, 990, 8], [1560, 930, 1640, 990, 6]],
        "photo_wreath": [1640, 822, 34],
        "photo_ev": [1240, 950, 280, 70],
        # drawn fallback if the photo is missing
        "windows": {"up1": "light.parker_room_lights", "up2": "light.preston_room_lights",
                    "up3": "light.game_room_light", "up4": "light.master_bedroom_lights",
                    "down1": "light.living_room_lights", "down2": "light.dining_room_lights",
                    "down3": "light.kitchen_lights"}}

WEATHER = {"type": "custom:house-weather-card", "entity": "weather.forecast_home", "name": "Mars, PA"}

OFF = ["off", "Off", "power_off", "Power off", "idle", "unknown"]
ROOMS_CARD = {"type": "custom:house-rooms-card", "title": "Rooms", "floors": [
    {"name": "First floor", "rooms": [
        {"name": "Kitchen", "icon": "mdi:countertop", "navigate": "#kitchen", "light": "light.kitchen_lights",
         "extras": [{"entity": "sensor.upper_oven_status", "inactive": OFF, "label": "Oven on"},
                    {"entity": "sensor.lower_oven_status", "inactive": OFF, "label": "Lower oven on"}]},
        {"name": "Dining", "icon": "mdi:table-chair", "navigate": "#dining", "light": "light.dining_room_lights"},
        {"name": "Living Room", "icon": "mdi:sofa", "navigate": "#living-room", "light": "light.living_room_lights",
         "extras": [{"entity": "media_player.living_room_tv", "active": ["on", "playing", "paused"], "label": "TV on"},
                    {"entity": "switch.downstairs_tree", "label": "Tree lit"},
                    {"entity": "fan.living_room_purifier", "label": "Purifier"}]},
        {"name": "Entryway", "icon": "mdi:door", "navigate": "#entryway", "color": C["ok"],
         "extras": [{"entity": "lock.man_door", "active": ["locked"], "label": "Man door locked", "alert": "Man door unlocked"},
                    {"entity": "binary_sensor.entryway_co_detector", "active": ["off"], "label": "CO clear", "alert": "CO detected"}]},
        {"name": "Paul's Office", "icon": "mdi:desk", "navigate": "#paul-office", "color": C["paul"],
         "extras": [{"entity": "media_player.pauls_office_display", "active": ["on", "playing"], "label": "Display on"}]},
        {"name": "Lyss's Office", "icon": "mdi:desk", "navigate": "#lyss-office", "color": C["lyss"],
         "light": "light.lyss_office_lights"},
    ]},
    {"name": "Second floor", "rooms": [
        {"name": "Master", "icon": "mdi:bed-king", "navigate": "#master", "light": "light.master_bedroom_lights",
         "extras": [{"entity": "fan.master_bedroom_fan", "label": "Fan"}, {"entity": "fan.master_purifier", "label": "Purifier"},
                    {"entity": "humidifier.master_humidifier", "label": "Humidifier"}]},
        {"name": "Sophie", "icon": "mdi:baby-face-outline", "navigate": "#sophie", "color": C["sophie"],
         "extras": [{"entity": "switch.sophie_sound_machine", "label": "White noise"},
                    {"entity": "sensor.snoo_state", "show": "state", "label": "SNOO"}]},
        {"name": "Parker", "icon": "mdi:teddy-bear", "navigate": "#parker", "color": C["parker"],
         "light": "light.parker_room_lights", "extras": [{"entity": "switch.parker_sound_machine", "label": "Sound machine"}]},
        {"name": "Preston", "icon": "mdi:rocket-launch", "navigate": "#preston", "color": C["preston"],
         "light": "light.preston_room_lights", "extras": [{"entity": "switch.preston_sound_machine", "label": "Sound machine"}]},
        {"name": "Game Room", "icon": "mdi:controller", "navigate": "#game-room", "light": "light.game_room_light"},
        {"name": "Laundry", "icon": "mdi:washing-machine", "navigate": "#laundry", "color": C["climate"],
         "extras": [{"entity": "sensor.washer_status", "inactive": OFF, "label": "Washer running"},
                    {"entity": "sensor.dryer_status", "inactive": OFF, "label": "Dryer running"}]},
    ]},
    {"name": "Outside & basement", "rooms": [
        {"name": "Outside", "icon": "mdi:home-outline", "navigate": "#outside", "light": "light.outside_lights",
         "extras": [{"entity": "switch.holiday_lights", "label": "Christmas lights"},
                    {"entity": "switch.left_drip_zone", "label": "Left drip"}, {"entity": "switch.right_drip_zone", "label": "Right drip"}]},
        {"name": "Basement", "icon": "mdi:paw", "navigate": "#basement", "color": C["accent"],
         "extras": [{"entity": "sensor.pet_feeder_status", "show": "state", "label": "Feeder"}]},
    ]},
]}


def span(section, n):
    """Widen a section; its cards fill the wider grid (12 columns per span)."""
    section["column_span"] = n
    for card in section["cards"]:
        card["grid_options"] = {"columns": "full"}
    return section

rooms = {"type": "grid", "cards": [
    heading("First floor", "mdi:home-floor-1"),
    half(room("light.kitchen_lights", "Kitchen", "mdi:countertop", "#kitchen")),
    half(room("light.dining_room_lights", "Dining", "mdi:table-chair", "#dining")),
    half(room("light.living_room_lights", "Living Room", "mdi:sofa", "#living-room")),
    half(room("binary_sensor.entryway_co_detector", "Entryway", "mdi:door", "#entryway")),
    half(room("media_player.pauls_office_display", "Paul's Office", "mdi:desk", "#paul-office")),
    half(room("light.lyss_office_lights", "Lyss's Office", "mdi:desk", "#lyss-office")),
    heading("Second floor", "mdi:home-floor-2"),
    half(room("light.master_bedroom_lights", "Master", "mdi:bed-king", "#master")),
    half(room("switch.sophie_sound_machine", "Sophie", "mdi:baby-face-outline", "#sophie")),
    half(room("light.parker_room_lights", "Parker", "mdi:teddy-bear", "#parker")),
    half(room("light.preston_room_lights", "Preston", "mdi:rocket-launch", "#preston")),
    half(room("light.game_room_light", "Game Room", "mdi:controller", "#game-room")),
    half(room("sensor.washer_status", "Laundry", "mdi:washing-machine", "#laundry")),
    heading("Outside & basement", "mdi:pine-tree"),
    half(room("light.outside_lights", "Outside", "mdi:home-outline", "#outside")),
    half(room("sensor.pet_feeder_status", "Pet feeder", "mdi:paw", "#basement")),
]}


def sep(name, icon):
    return bubble("separator", name=name, icon=icon)


def grid2(cards, n=2):
    return {"type": "grid", "columns": n, "square": False, "cards": cards}


def group(name, icon, cards, n=2):
    return [sep(name, icon), grid2(cards, n)]

popups = [
    popup("#kitchen", "Kitchen", "mdi:countertop", [
        *group("Lights", "mdi:lightbulb-group", [light("light.kitchen_lights", "Kitchen lights")], 1),
        *group("Appliances", "mdi:stove", [
            state("sensor.upper_oven_status", "Upper oven", "mdi:stove", "#FF8C1A"),
            state("sensor.lower_oven_status", "Lower oven", "mdi:stove", "#FF8C1A"),
            state("sensor.tonights_dinner", "Tonight's dinner", "mdi:silverware-fork-knife", C["meals"]),
        ]),
        sep("Groceries", "mdi:cart"),
        {"type": "todo-list", "entity": "todo.groceries", "hide_create": False},
    ], entity="light.kitchen_lights"),
    popup("#dining", "Dining Room", "mdi:table-chair", [
        *group("Lights", "mdi:lightbulb-group", [light("light.dining_room_lights", "Dining lights")], 1),
    ], entity="light.dining_room_lights"),
    popup("#living-room", "Living Room", "mdi:sofa", [
        *group("Lights", "mdi:lightbulb-group", [
            light("light.living_room_lights", "Living room lights"),
            toggle("switch.downstairs_tree", "Christmas tree", "mdi:pine-tree", C["holiday"]),
        ], 1),
        *group("Comfort", "mdi:thermostat", [
            bubble("climate", entity="climate.downstairs", name="Downstairs", show_state=True, styles=tint(C["climate"])),
            toggle("fan.living_room_purifier", "Purifier", "mdi:air-purifier", C["climate"]),
        ], 1),
        sep("TV", "mdi:television"),
        bubble("media-player", entity="media_player.living_room_tv", name="Living room TV"),
    ], entity="light.living_room_lights"),
    popup("#entryway", "Entryway", "mdi:door", [
        *group("Safety", "mdi:shield-home", [
            state("lock.man_door", "Man door", "mdi:lock",
                  tap={"action": "toggle", "confirmation": {"text": "Lock or unlock the man door?"}},
                  styles=".bubble-icon { color: ${state === 'locked' ? '" + C["ok"] + "' : '" + C["alert"] + "'} !important; }"),
            state("binary_sensor.entryway_co_detector", "CO detector", "mdi:molecule-co",
                  styles=".bubble-icon { color: ${state === 'on' ? '" + C["alert"] + "' : '" + C["ok"] + "'} !important; }"),
        ]),
        sep("Front door", "mdi:doorbell-video"),
        {"type": "picture-entity", "entity": "camera.front_doorbell", "name": "Front door", "camera_view": "auto"},
    ]),
    popup("#paul-office", "Paul's Office", "mdi:desk", [
        *group("Media", "mdi:monitor", [bubble("media-player", entity="media_player.pauls_office_display", name="Office display")], 1),
    ]),
    popup("#lyss-office", "Lyss's Office", "mdi:desk", [
        *group("Lights", "mdi:lightbulb-group", [light("light.lyss_office_lights", "Office lights")], 1),
    ]),
    popup("#master", "Master Bedroom", "mdi:bed-king", [
        *group("Lights", "mdi:lightbulb-group", [
            light("light.master_bedroom_lights", "Bedroom lights"),
            light("light.master_closet_light", "Closet light", "mdi:hanger", slider=False),
        ], 1),
        *group("Shades", "mdi:blinds", [
            bubble("cover", entity="cover.master_left_shade", name="Left shade", icon_open="mdi:blinds-open", icon_close="mdi:blinds"),
            bubble("cover", entity="cover.master_right_shade", name="Right shade", icon_open="mdi:blinds-open", icon_close="mdi:blinds"),
        ], 1),
        *group("Comfort", "mdi:thermostat", [
            bubble("climate", entity="climate.upstairs", name="Upstairs", show_state=True, styles=tint(C["climate"])),
        ], 1),
        grid2([
            toggle("fan.master_bedroom_fan", "Ceiling fan", "mdi:ceiling-fan", C["climate"]),
            toggle("fan.master_purifier", "Purifier", "mdi:air-purifier", C["climate"]),
            toggle("humidifier.master_humidifier", "Humidifier", "mdi:air-humidifier", C["climate"]),
        ]),
        *group("Closet outlets", "mdi:power-socket-us", [
            toggle("switch.closet_outlet_1", "Outlet 1", "mdi:power-socket-us", C["light"]),
            toggle("switch.closet_outlet_2", "Outlet 2", "mdi:power-socket-us", C["light"]),
        ]),
    ], entity="light.master_bedroom_lights"),
    popup("#sophie", "Sophie's Room", "mdi:baby-face-outline", [
        *group("Sleep", "mdi:sleep", [
            toggle("switch.sophie_sound_machine", "White noise", "mdi:music-note", C["sophie"]),
            state("sensor.snoo_state", "SNOO", "mdi:cradle", C["sophie"]),
        ]),
    ]),
    popup("#parker", "Parker's Room", "mdi:teddy-bear", [
        *group("Lights", "mdi:lightbulb-group", [light("light.parker_room_lights", "Lights")], 1),
        *group("Sleep & air", "mdi:sleep", [
            toggle("switch.parker_sound_machine", "Sound machine", "mdi:music-note", C["parker"]),
            toggle("fan.parker_purifier", "Purifier", "mdi:air-purifier", C["climate"]),
            toggle("humidifier.parker_humidifier", "Humidifier", "mdi:air-humidifier", C["climate"]),
            toggle("switch.parker_outlet", "Outlet", "mdi:power-socket-us", C["light"]),
        ]),
    ], entity="light.parker_room_lights"),
    popup("#preston", "Preston's Room", "mdi:rocket-launch", [
        *group("Lights", "mdi:lightbulb-group", [light("light.preston_room_lights", "Lights")], 1),
        *group("Sleep", "mdi:sleep", [
            toggle("switch.preston_sound_machine", "Sound machine", "mdi:music-note", C["preston"]),
            toggle("switch.preston_outlet", "Outlet", "mdi:power-socket-us", C["light"]),
        ]),
    ], entity="light.preston_room_lights"),
    popup("#game-room", "Game Room", "mdi:controller", [
        *group("Lights", "mdi:lightbulb-group", [light("light.game_room_light", "Game room light")], 1),
    ], entity="light.game_room_light"),
    popup("#laundry", "Laundry", "mdi:washing-machine", [
        *group("Machines", "mdi:washing-machine", [
            state("sensor.washer_status", "Washer", "mdi:washing-machine", C["climate"]),
            state("sensor.dryer_status", "Dryer", "mdi:tumble-dryer", "#FF8C1A"),
        ]),
    ]),
    popup("#outside", "Outside", "mdi:home-outline", [
        # the living picture of the house: lights, holiday lights and the car show up on it
        {k: v for k, v in dict(HERO, height=300).items() if k != "navigate"},
        *group("Lights", "mdi:outdoor-lamp", [
            toggle("light.outside_lights", "Outside lights", "mdi:outdoor-lamp", C["light"]),
            toggle("switch.holiday_lights", "All Christmas", "mdi:pine-tree", C["holiday"]),
            toggle("switch.outside_christmas_1", "Christmas 1", "mdi:string-lights", C["holiday"]),
            toggle("switch.outside_christmas_2", "Christmas 2", "mdi:string-lights", C["holiday"]),
        ]),
        *group("Watering", "mdi:sprinkler-variant", [
            toggle("switch.left_drip_zone", "Left drip", "mdi:sprinkler-variant", C["climate"]),
            toggle("switch.right_drip_zone", "Right drip", "mdi:sprinkler-variant", C["climate"]),
        ]),
        sep("Front door", "mdi:doorbell-video"),
        {"type": "picture-entity", "entity": "camera.front_doorbell", "name": "Front door", "camera_view": "auto"},
    ], entity="light.outside_lights"),
    popup("#basement", "Basement", "mdi:paw", [
        *group("Pets", "mdi:paw", [state("sensor.pet_feeder_status", "Pet feeder", "mdi:paw", C["accent"])], 1),
    ]),
]

# One Google calendar per person (Skylight style): Family is the default; when adding an
# event, pick the kid's calendar instead (phone: the calendar row; iPad: the + form's dropdown).
# Each calendar gets its own color and a key chip that hides/shows it. School is the iCal feed.
CAL_WEEK = [
    {"entity": "calendar.family", "accent_color": C["family"], "name": "Family"},
    {"entity": "calendar.paul", "accent_color": C["paul"], "name": "Paul"},
    {"entity": "calendar.lyss", "accent_color": C["lyss"], "name": "Lyss"},
    {"entity": "calendar.parker", "accent_color": C["parker"], "name": "Parker"},
    {"entity": "calendar.preston", "accent_color": C["preston"], "name": "Preston"},
    {"entity": "calendar.sophie", "accent_color": C["sophie"], "name": "Sophie"},
    {"entity": "calendar.school", "accent_color": C["school"], "name": "School"},
    {"entity": "calendar.events", "accent_color": C["events"], "name": "Events"},
]
CAL_V6 = CAL_WEEK + [{"entity": "calendar.meals", "accent_color": C["meals"], "name": "Meals"}]

WIDE = [{"condition": "screen", "media_query": "(min-width: 1000px)"}]
NARROW = [{"condition": "screen", "media_query": "(max-width: 999px)"}]

TODAY_LIST = {
    "type": "custom:calendar-card-pro", "config_version": 6, "entities": CAL_V6,
    "view": "list", "days_to_show": 2, "show_empty_today": True, "filter_duplicates": True,
    "show_progress_bar": True, "card_height": "100%",
    "tap_action": {"action": "navigate", "navigation_path": "/family-home/calendar"},
}

# Groceries first: it's the list the family adds to most, right from the kitchen iPad.
LISTS = {"type": "custom:house-list-card", "lists": [
    {"entity": "todo.groceries", "name": "Groceries", "icon": "mdi:cart-outline", "color": "#34D399"},
    {"entity": "todo.family_to_do", "name": "To-do", "icon": "mdi:format-list-checks", "color": "#60A5FA"},
]}

# Thermostats get their own card: big current temp, big - / + and the mode, nothing else mixed in.
THERMOSTATS = {"type": "custom:house-climate-card", "zones": [
    {"entity": "climate.downstairs", "name": "Downstairs"},
    {"entity": "climate.upstairs", "name": "Upstairs"},
]}

# Leaving (big) plus the four everyday buttons; the rest stay in the room pop-ups and on phones.
LEAVING = {"name": "Leaving", "icon": "mdi:home-export-outline", "service": "script.leaving_home", "color": "#6366F1", "tall": True}
WALL_ACTIONS = {"type": "custom:house-actions-card", "columns": 3, "tiles": True, "actions": [
    LEAVING,
    {"name": "All lights", "icon": "mdi:home-lightbulb", "entity": "light.all_inside_lights", "color": C["light"]},
    {"name": "Outside", "icon": "mdi:outdoor-lamp", "entity": "light.outside_lights", "color": C["light"]},
    {"name": "Goodnight", "icon": "mdi:weather-night", "service": "script.goodnight", "color": C["accent"]},
    {"name": "Morning", "icon": "mdi:weather-sunny", "service": "script.good_morning", "color": C["light"]},
]}

# Front doorbell: snapshot tile on the wall panel; a ring pops the live camera full screen
# on the wall iPads (any tab, via the nav bar) for 90 seconds. Phones get the push notification.
DOORBELL = {"camera": "camera.front_doorbell", "ring": "event.front_doorbell_chime", "name": "Front door",
            "popup_min_width": 1000, "popup_seconds": 90}
DOOR_TILE = {"type": "custom:house-door-card", **DOORBELL, "snapshot": False}  # glass tile; camera only on tap or ring
# Cameras that matter, as slim rows (no pictures on the home page): front door and Sophie's Nanit.
WATCH = {"type": "custom:house-watch-card", "rows": [
    {**DOORBELL, "icon": "mdi:doorbell-video", "color": "#FBBF24"},
    {"name": "Sophie", "icon": "mdi:baby-face-outline", "color": C["baby"], "camera": "camera.sophie_nanit",
     "status": "sensor.snoo_state", "status_label": "SNOO",
     "details": ["sensor.sophie_nanit_temperature", "sensor.sophie_nanit_humidity"],
     "toggle": "switch.sophie_sound_machine", "toggle_name": "White noise", "toggle_icon": "mdi:music-note"},
]}
THERMOSTATS_WALL = dict(THERMOSTATS, compact=True)

ROOMS_COMPACT = dict(ROOMS_CARD, compact=True)
EV_TILE = {"type": "custom:ev-card", "mode": "compact", "style": "app", "name": CAR_NAME, "navigate": CAR_PAGE,
           "fill": True, "image": TESLA_IMAGE, "image_unplugged": TESLA_IMAGE_UNPLUGGED, "car_color": CAR_COLOR, **TESLA_FLEET}
MONEY_TILE = {"type": "custom:money-card", "mode": "compact", "navigate": "/family-home/money", "privacy": True,
              "mini": True, "reveal_users": ["Paul", "Lyss"], "reveal_default": True}
DOOR_CAM = {"type": "picture-entity", "entity": "camera.front_doorbell", "name": "Front door",
            "camera_view": "auto", "show_state": False, "fit_mode": "cover",
            "tap_action": {"action": "more-info"}}

# Wall iPads (landscape, 13" and 11"): one screen, no scrolling. Everything the family
# needs at a glance or with one tap; money and the car live behind the nav bar.
PANEL = {"type": "custom:house-panel-card", "offset": 28, "gap": 14,
         "breakpoints": [
             # 13" and 11" landscape: car + lists | today + money | rooms, thermostats across the bottom
             {"min_width": 1000, "columns": "1.25fr 1fr 0.9fr",
              "rows": "auto minmax(0, 1fr) minmax(0, 1fr) auto auto",
              "areas": ["header header header", "car today rooms", "lists today rooms", "lists money rooms",
                        "climate door quick"]},
         ],
         "cards": [
             {"area": "header", "card": HEADER_CARD, "fit": "auto"},
             {"area": "car", "card": EV_TILE},
             {"area": "money", "card": MONEY_TILE, "fit": "auto"},
             {"area": "today", "card": TODAY_LIST, "scroll": True},
             {"area": "lists", "card": LISTS},
             {"area": "rooms", "card": ROOMS_COMPACT},
             {"area": "climate", "card": THERMOSTATS_WALL},
             {"area": "door", "card": WATCH},
             {"area": "quick", "card": WALL_ACTIONS},
         ]}


def narrow(section):
    section["visibility"] = NARROW
    return section


home_sections = [
    # wall iPads
    span({"type": "grid", "visibility": WIDE, "cards": [full(PANEL)]}, 4),
    # phones: one scrolling column, most-used first
    narrow({"type": "grid", "cards": [full(HEADER_CARD)]}),
    # phones: same calendars as the wall (kids, Events, meals), just the next two days
    narrow({"type": "grid", "cards": [heading("Today", "mdi:calendar-today"),
                                      full({k: v for k, v in TODAY_LIST.items() if k != "card_height"})]}),
    # front door + Sophie, same rows as the wall (Live buttons); weather lives in the header
    narrow({"type": "grid", "cards": [full(WATCH)]}),
    narrow({"type": "grid", "cards": [heading("Climate", "mdi:thermostat"), full(THERMOSTATS)]}),
    narrow({"type": "grid", "cards": [heading("Lists", "mdi:cart-outline"), full(LISTS)]}),
    narrow(quick),
    narrow({"type": "grid", "cards": [full({k: v for k, v in EV_TILE.items() if k != "fill"})]}),
    narrow(money),
    narrow({"type": "grid", "cards": [full(ROOMS_CARD)]}),
    # pop-ups + nav (always present)
    {"type": "grid", "cards": [full(p) for p in popups] + [full(NAV_HOME)]},
]

# ---------------------------------------------------------------- calendar view
CAL_ENTITIES = [
    {"entity": "calendar.family", "color": C["family"], "label": "👪"},
    {"entity": "calendar.paul", "color": C["paul"], "label": "P"},
    {"entity": "calendar.lyss", "color": C["lyss"], "label": "L"},
    {"entity": "calendar.school", "color": C["school"], "label": "🏫"},
    {"entity": "calendar.meals", "color": C["meals"], "label": "🍽️"},
]
# Panel view so the week gets the full width of the 13" iPad
# Skylight-style week: person-colored events, legend chips to filter by person,
# tap a day to add an event, to-do lists in a side rail. Panel view = full width.
KITCHEN_URL = "https://claude.ai/artifact/GoWUmCecTf1ykWQFtJiaq9"

WEEK_CAL = {
    "type": "custom:calendar-card-pro",
    "config_version": 6,
    "entities": CAL_WEEK,
    "view": "column",
    "days_to_show": 7,
    "start_date": "start_of_week",
    "first_day_of_week": "sunday",
    "filter_duplicates": True,
    "show_progress_bar": True,
    "show_empty_days": True,
    "show_past_events": True,
    "past_event_opacity": 55,
    "day_tap_action": {"action": "add-event"},
    "weather": {"entity": "weather.forecast_home", "position": "date",
                "date": {"show_conditions": True, "show_high_temp": True, "show_low_temp": True,
                         "icon_size": "18px", "font_size": "13px"}},
    "toolbar": {"show": True, "legend": "chips", "refresh": False, "navigation": True, "add_event": True,
                "view_switcher": True, "view_switcher_layouts": ["column", "grid", "month", "list"],
                "search": False},
    # Skylight style: one tall column per day, events stacked by time, colored by person
    "column": {"lanes": False, "event_background_opacity": 26, "weather": {"position": "date"},
               "min_day_width": 96,
               "day_font_size": "26px", "event_font_size": "15px", "time_font_size": "13px",
               "today_background_color": "color-mix(in srgb, #8D7BFF 12%, transparent)"},
    "time_grid": {"start_time": "07:00", "end_time": "21:00", "hour_height": "56px"},
    "month": {"weekday_font_size": "14px"},
    "card_height": "100%",
}
DINNERS = {"type": "custom:house-dinners-card", "entity": "calendar.meals", "url": KITCHEN_URL, "color": C["meals"]}
HEADER_PLAIN = dict(HEADER_CARD, chips=[])  # same header and tabs as Home, minus the alert chips
CAL_HEADER = HEADER_PLAIN  # the calendar's own chips are the color key

# Wall iPads: header and tabs exactly where they sit on Home, the week fills the middle,
# dinners along the bottom. Same panel offset as Home so nothing shifts between tabs.
# Countdowns: birthdays here (yearly), holidays built in, and any all-day event on the
# "Special days" Google calendar (trips, parties: start the title with an emoji to pick the icon).
COUNTDOWN = {"type": "custom:house-countdown-card", "calendar": "calendar.special_days", "max": 6, "items": [
    {"name": "Parker", "date": "01-09", "born": 2023, "icon": "🏎️"},
    {"name": "Sophie", "date": "12-01", "born": 2026, "icon": "🎀"},
    {"name": "Paul's birthday", "date": "09-21", "icon": "🎂"},
    # add the exact days:
    # {"name": "Preston", "date": "04-DD", "born": 2024, "icon": "🦖"},
    # {"name": "Lyss's birthday", "date": "MM-DD", "icon": "🎂"},
    # {"name": "Our anniversary", "date": "MM-DD", "icon": "💍"},
]}
CAL_PANEL = {"type": "custom:house-panel-card", "offset": 28, "gap": 14,
             "breakpoints": [{"min_width": 1000, "columns": "1fr", "rows": "auto minmax(0, 1fr) auto auto",
                              "areas": ["header", "cal", "countdown", "dinners"]}],
             "cards": [
                 {"area": "header", "card": CAL_HEADER, "fit": "auto"},
                 # hide the "No events" placeholders so empty days are just open space
                 {"area": "cal", "card": WEEK_CAL, "card_css": ".event:has(.empty-day-title) { display: none !important; }"},
                 {"area": "countdown", "card": COUNTDOWN, "fit": "auto"},
                 {"area": "dinners", "card": DINNERS, "fit": "auto"},
             ]}

calendar_sections = [
    span({"type": "grid", "visibility": WIDE, "cards": [full(CAL_PANEL)]}, 4),
    # phones: header, the week as a list, dinners, bottom bar
    narrow({"type": "grid", "cards": [full(CAL_HEADER)]}),
    narrow({"type": "grid", "cards": [full(dict(WEEK_CAL, view="list", card_height="auto"))]}),
    narrow({"type": "grid", "cards": [full(COUNTDOWN)]}),
    narrow({"type": "grid", "cards": [full(DINNERS)]}),
    {"type": "grid", "cards": [full(NAV_HOME)]},
]

# ---------------------------------------------------------------- star jar view
AVATAR_FIX = {"🏎️": {"avatar_scale": 74}}  # wide emoji: a little bigger; the card centers it


def star_card(kid, name, avatar):
    return {"type": "custom:star-jar-card", "child": kid, "name": name, "avatar": avatar, **AVATAR_FIX.get(avatar, {}),
            "person": f"person.{kid}", "color": C[kid], "goal": 10, "sound": True,
            "fullscreen": True}


GROWNUPS = {"type": "vertical-stack", "cards": [
    {"type": "entities", "title": "Why the star?", "entities": ["input_text.star_jar_reason"]},
    {"type": "markdown", "title": "Recent stars", "content":
     "{% set ev = state_attr('sensor.star_jar_history', 'events') or [] %}"
     "{% for e in ev[:12] %}**{{ e.when }}** · {{ e.what }}\n\n{% else %}No stars yet.{% endfor %}"},
]}
SOPHIE_ON = [{"condition": "state", "entity": "input_boolean.star_jar_sophie", "state": "on"}]
SOPHIE_OFF = [{"condition": "state", "entity": "input_boolean.star_jar_sophie", "state_not": "on"}]
SOPHIE_STAR = dict(star_card("sophie", "Sophie", "🎀"), color="#F472B6")  # pink, red bow


def star_panel(with_sophie):
    kids = ["parker", "preston"] + (["sophie"] if with_sophie else [])
    cols = " ".join(["1fr"] * len(kids)) + (" 0.8fr" if not with_sophie else " 0.7fr")
    cards = [{"area": "header", "card": HEADER_PLAIN, "fit": "auto"},
             {"area": "parker", "card": star_card("parker", "Parker", "🏎️"), "scroll": True},
             {"area": "preston", "card": star_card("preston", "Preston", "🦖"), "scroll": True},
             {"area": "grown", "card": GROWNUPS, "scroll": True}]
    if with_sophie:
        cards.insert(3, {"area": "sophie", "card": SOPHIE_STAR, "scroll": True})
    n = len(kids) + 1
    return {"type": "custom:house-panel-card", "offset": 28, "gap": 14,
            "breakpoints": [{"min_width": 1000, "columns": cols, "rows": "auto minmax(0, 1fr)",
                             "areas": [" ".join(["header"] * n), " ".join(kids + ["grown"])]}],
            "cards": cards}


# Sophie's jar is built but hidden until input_boolean.star_jar_sophie is on.
star_sections = [
    span({"type": "grid", "visibility": WIDE + SOPHIE_OFF, "cards": [full(star_panel(False))]}, 4),
    span({"type": "grid", "visibility": WIDE + SOPHIE_ON, "cards": [full(star_panel(True))]}, 4),
    narrow({"type": "grid", "cards": [full(HEADER_PLAIN)]}),
    narrow({"type": "grid", "cards": [full(star_card("parker", "Parker", "🏎️"))]}),
    narrow({"type": "grid", "cards": [full(star_card("preston", "Preston", "🦖"))]}),
    {"type": "grid", "visibility": NARROW + SOPHIE_ON, "cards": [full(SOPHIE_STAR)]},
    narrow({"type": "grid", "cards": [heading("For grown-ups", "mdi:account-supervisor"), full(GROWNUPS)]}),
    {"type": "grid", "cards": [full(NAV_HOME)]},
]

# ---------------------------------------------------------------- money view
# Wall iPads: same header and tabs as every page, three columns, no scrolling.
MONEY_PANEL = {"type": "custom:house-panel-card", "offset": 28, "gap": 14,
               "breakpoints": [{"min_width": 1000, "columns": "1.15fr 1fr 0.9fr", "rows": "auto minmax(0, 1fr)",
                                "areas": ["header header header", "worth month side"]}],
               "cards": [
                   {"area": "header", "card": HEADER_PLAIN, "fit": "auto"},
                   {"area": "worth", "card": dict(MONEY_BASE, parts=["hero", "investments"], fill=True, chart_height=90)},
                   # 13": room for what-we-own and the full account list
                   {"area": "month", "show_from": 1300,
                    "card": dict(MONEY_BASE, parts=["flow", "budget", "fire", "assets"], fill=True)},
                   {"area": "side", "show_from": 1300,
                    "card": dict(MONEY_BASE, parts=["rentals", "bills", "accounts"], fill=True,
                                 accounts_open=True, accounts_skip=["invested"])},
                   # 11": same page, tighter: balances as one line per group (tap to see the accounts)
                   {"area": "month", "show_below": 1300, "card": dict(MONEY_BASE, parts=["flow", "budget", "fire"], fill=True)},
                   {"area": "side", "show_below": 1300,
                    "card": dict(MONEY_BASE, parts=["rentals", "bills", "balances"], fill=True, bills_count=4,
                                 accounts_skip=["invested"])},
               ]}


# ---------------------------------------------------------------- Home Detail view
# Everything that didn't make Home: one card per kind of thing, four columns, no scrolling.
GROUP = "custom:house-group-card"


def stack(*parts):
    """Several cards in one column of the wall panel: (card, grow) or (card, "auto")."""
    return [{"card": c, "fit": "auto"} if g == "auto" else {"card": c, "grow": g} for c, g in parts]


VACUUM = {"type": "custom:house-vacuum-card", "name": "Roborock", "entity": "vacuum.robot_vacuum",
          "battery": "sensor.robot_vacuum_battery", "last_clean": "sensor.robot_vacuum_last_clean_end",
          "area": "sensor.robot_vacuum_cleaning_area",
          # HA area IDs; map the vacuum's rooms to these once (vacuum > gear > Map vacuum segments to areas)
          "rooms": [{"name": "Kitchen", "area": "kitchen"}, {"name": "Living room", "area": "living_room"},
                    {"name": "Dining", "area": "dining_room"}, {"name": "Entryway", "area": "entryway"},
                    {"name": "Offices", "area": "paul_s_office"}],
          # live floor plan: Roborock "Map" image; turn on Vacuum position, Cleaned area and Path in its options
          "map": "image.robot_vacuum_map", "map_select": "select.robot_vacuum_selected_map",
          "consumables": [{"entity": "sensor.robot_vacuum_main_brush_time_left", "name": "Main brush"},
                          {"entity": "sensor.robot_vacuum_side_brush_time_left", "name": "Side brush"},
                          {"entity": "sensor.robot_vacuum_filter_time_left", "name": "Filter"}]}
LAUNDRY_KITCHEN = {"type": GROUP, "title": "Laundry & kitchen", "icon": "mdi:washing-machine", "color": C["climate"], "rows": [
    {"entity": "sensor.washer_status", "name": "Washer", "icon": "mdi:washing-machine", "detail": "sensor.washer_remaining_time"},
    {"entity": "sensor.dryer_status", "name": "Dryer", "icon": "mdi:tumble-dryer", "detail": "sensor.dryer_remaining_time"},
    {"entities": ["sensor.upper_oven_status", "sensor.lower_oven_status"], "names": ["Upper oven", "Lower oven"],
     "name": "Ovens", "icon": "mdi:stove", "control": "more"},
]}
AIR = {"type": GROUP, "title": "Air & comfort", "icon": "mdi:air-filter", "color": "#38BDF8", "rows": [
    {"entities": ["fan.living_room_purifier", "fan.master_purifier", "fan.parker_purifier"], "name": "Air purifiers",
     "names": ["Living room", "Master", "Parker's room"], "icon": "mdi:air-purifier"},
    {"entities": ["humidifier.master_humidifier", "humidifier.parker_humidifier"], "name": "Humidifiers",
     "names": ["Master", "Parker's room"], "icon": "mdi:air-humidifier"},
    {"entity": "fan.master_bedroom_fan", "name": "Bedroom fan", "icon": "mdi:ceiling-fan"},
    {"entities": ["cover.master_left_shade", "cover.master_right_shade"], "name": "Master shades",
     "names": ["Left", "Right"], "icon": "mdi:roller-shade", "control": "cover"},
    # Pura (HACS: Pura): rename each diffuser's on/off to these
    {"entities": ["switch.living_room_pura", "switch.master_bedroom_pura"], "name": "Pura scents",
     "names": ["Living room", "Master"], "icon": "mdi:scent", "color": "#F472B6", "planned": True},
]}
KIDS_ROOMS = {"type": GROUP, "title": "Kids' rooms", "icon": "mdi:teddy-bear", "color": C["accent"], "rows": [
    {"entity": "switch.sophie_sound_machine", "name": "Sophie", "note": "White noise", "icon": "mdi:music-note", "color": "#F472B6"},
    {"entity": "switch.preston_sound_machine", "name": "Preston", "note": "Sound machine", "icon": "mdi:music-note", "color": "#0EA5E9"},
    {"entity": "switch.parker_sound_machine", "name": "Parker", "note": "Sound machine", "icon": "mdi:music-note", "color": "#EF4444"},
    {"entities": ["switch.parker_outlet", "switch.preston_outlet"], "name": "Bedroom outlets",
     "names": ["Parker's outlet", "Preston's outlet"], "icon": "mdi:power-socket-us"},
    {"entity": "camera.parker_room", "name": "Parker's camera", "icon": "mdi:cctv", "control": "more", "sub": "Tap to watch"},
]}
OUTSIDE = {"type": GROUP, "title": "Outside", "icon": "mdi:pine-tree", "color": "#4ADE80", "rows": [
    {"entities": ["switch.left_drip_zone", "switch.right_drip_zone"], "name": "Drip watering",
     "names": ["Left beds", "Right beds"], "icon": "mdi:sprinkler-variant"},
    {"entities": ["switch.christmas_wreath_1", "switch.christmas_wreath_2", "switch.christmas_wreath_4",
                  "switch.christmas_wreath_5", "switch.outside_christmas_1", "switch.outside_christmas_2",
                  "switch.downstairs_tree"], "name": "Christmas lights", "icon": "mdi:pine-tree-variant", "color": "#EF4444",
     "names": ["Wreath 1", "Wreath 2", "Wreath 4", "Wreath 5", "Outside 1", "Outside 2", "Downstairs tree"]},
    {"entity": "sensor.trash_day", "name": "Trash day", "icon": "mdi:delete-empty", "color": "#94A3B8",
     "attr": "label", "control": "none"},
    {"entity": "sensor.pet_feeder_status", "name": "Pet feeder", "icon": "mdi:bowl-mix", "control": "more"},
]}
SAFETY = {"type": GROUP, "title": "Safety", "icon": "mdi:shield-home", "color": C["ok"] if "ok" in C else "#34D399", "rows": [
    {"entity": "binary_sensor.entryway_co_detector", "name": "CO detector", "icon": "mdi:molecule-co", "alert": ["on"]},
    {"entity": "lock.man_door", "name": "Man door", "icon": "mdi:door"},
    {"entities": ["binary_sensor.laundry_leak", "binary_sensor.water_heater_leak", "binary_sensor.kitchen_sink_leak"],
     "names": ["Laundry", "Water heater", "Kitchen sink"], "name": "Leak sensors", "icon": "mdi:water-alert",
     "alert": ["on"], "planned": True, "planned_text": "To buy: laundry, water heater, kitchen sink"},
]}
MUSIC = {"type": "custom:house-media-card", "name": "Music", "entity": "media_player.spotify_paul", "players": [
    {"entity": "media_player.living_room_tv", "name": "Living room TV", "icon": "mdi:television"},
    {"entity": "media_player.pauls_office_display", "name": "Paul's office display", "icon": "mdi:monitor-speaker"},
]}

DETAIL_PANEL = {"type": "custom:house-panel-card", "offset": 28, "gap": 14,
                "breakpoints": [{"min_width": 1000, "columns": "1fr 1fr 1fr 1fr", "rows": "auto minmax(0, 1fr)",
                                 "areas": ["header header header header", "c1 c2 c3 c4"]}],
                "cards": [
                    {"area": "header", "card": HEADER_PLAIN, "fit": "auto"},
                    {"area": "c1", "card": VACUUM},
                    {"area": "c2", "stack": stack((AIR, "auto"), (SAFETY, 1))},
                    {"area": "c3", "stack": stack((KIDS_ROOMS, "auto"), (OUTSIDE, 1))},
                    {"area": "c4", "stack": stack((MUSIC, "auto"), (LAUNDRY_KITCHEN, 1))},
                ]}
detail_sections = [
    span({"type": "grid", "visibility": WIDE, "cards": [full(DETAIL_PANEL)]}, 4),
    narrow({"type": "grid", "cards": [full(HEADER_PLAIN)]}),
    *[narrow({"type": "grid", "cards": [full(c)]}) for c in (VACUUM, LAUNDRY_KITCHEN, AIR, KIDS_ROOMS, MUSIC, OUTSIDE, SAFETY)],
    {"type": "grid", "cards": [full(NAV_HOME)]},
]

# ---------------------------------------------------------------- Network view
# UniFi on the left and middle, the Unraid server on the right. Read-only: nothing here restarts anything.
INTERNET = {"type": GROUP, "title": "Internet", "icon": "mdi:web", "color": "#38BDF8",
            "hero": {"entity": "binary_sensor.internet", "ok": ["on"], "ok_text": "Online", "bad_text": "Internet is down",
                     "sub_entity": "sensor.internet_this_week", "missing_text": "Add the Ping integration"},
            "tiles": [{"entity": "sensor.speedtest_download", "name": "Down Mbps", "unit": ""},
                      {"entity": "sensor.speedtest_upload", "name": "Up Mbps", "unit": ""},
                      {"entity": "sensor.speedtest_ping", "name": "Ping ms", "unit": ""}],
            "charts": [
                # the gateway's WAN port, live (UniFi "Port bandwidth" on the internet port, set to Mbit/s)
                {"title": "Traffic · 24 hrs", "hours": 24, "series": [
                    {"entity": "sensor.udm_wan_download", "name": "Down", "color": "#38BDF8", "unit": ""},
                    {"entity": "sensor.udm_wan_upload", "name": "Up", "color": "#A78BFA", "unit": ""}]},
                {"title": "Speed tests · 7 days", "hours": 168, "zero": False, "series": [
                    {"entity": "sensor.speedtest_download", "name": "Down", "color": "#34D399", "unit": ""}]},
            ]}
WIFI = {"type": GROUP, "title": "Wi-Fi", "icon": "mdi:wifi", "color": "#38BDF8",
        "summary_entity": "sensor.wifi_clients", "summary_prefix": "",
        "rows": [{"entity": "sensor.herrmann_wifi_clients", "name": "Herrmann", "icon": "mdi:wifi", "control": "none", "unit": "devices"},
                 {"entity": "sensor.iot_wifi_clients", "name": "Smart home (IoT)", "icon": "mdi:home-automation", "control": "none", "unit": "devices"},
                 {"entity": "sensor.guest_wifi_clients", "name": "Guest", "icon": "mdi:account-group", "control": "none", "unit": "devices"},
                 # UniFi "Block network access" switches (add the kids' devices in the UniFi integration options):
                 # on = online, off = paused
                 {"entities": ["switch.parker_ipad", "switch.preston_ipad"], "names": ["Parker's iPad", "Preston's iPad"],
                  "name": "Kids' devices", "icon": "mdi:tablet-cellphone", "color": "#34D399",
                  "state_text": {"on": "Online", "off": "Paused"}, "planned": True,
                  "planned_text": "Add their iPads to pause Wi-Fi from here"},
                 # UniFi device trackers for the phones (on the home Wi-Fi or not)
                 {"entities": ["device_tracker.paul_iphone", "device_tracker.lyss_iphone"], "names": ["Paul's iPhone", "Lyss's iPhone"],
                  "name": "Phones", "icon": "mdi:cellphone", "control": "more",
                  "sub": None, "state_text": {"home": "On Wi-Fi", "not_home": "Away"}}],
        # main Wi-Fi QR (UniFi image entity for the "Herrmann" network; enable it in the integration)
        "image": {"entity": "image.herrmann_wifi_qr_code", "name": "Join our Wi-Fi", "sub": "Scan with a phone camera"}}
UNIFI = {"type": GROUP, "title": "UniFi", "icon": "mdi:access-point-network", "color": "#38BDF8",
         "tiles": [{"entity": "sensor.udm_cpu_utilization", "name": "CPU", "unit": "%", "warn_above": 85},
                   {"entity": "sensor.udm_memory_utilization", "name": "Memory", "unit": "%", "warn_above": 90},
                   {"entity": "sensor.udm_temperature", "name": "Temp", "unit": "°"}],
         "rows": [{"entity": "sensor.udm_state", "name": "Gateway", "icon": "mdi:router-network", "control": "more",
                   "detail": "sensor.udm_uptime"},
                  {"entity": "sensor.core_switch_state", "name": "24-port PoE switch", "icon": "mdi:switch", "control": "more",
                   "detail": ["sensor.core_switch_poe_power", "sensor.core_switch_temperature"]},
                  {"entity": "sensor.upstairs_ap_state", "name": "Upstairs AP", "icon": "mdi:access-point", "control": "more",
                   "detail": "sensor.upstairs_ap_clients"},
                  {"entity": "sensor.downstairs_ap_state", "name": "Downstairs AP", "icon": "mdi:access-point", "control": "more",
                   "detail": "sensor.downstairs_ap_clients"},
                  {"entities": ["update.udm", "update.core_switch", "update.upstairs_ap", "update.downstairs_ap"],
                   "names": ["Gateway", "Switch", "Upstairs AP", "Downstairs AP"], "name": "Firmware", "icon": "mdi:update",
                   "control": "more"}]}
SERVER = {"type": GROUP, "title": "Unraid", "icon": "mdi:server", "color": "#F97316",
          "hero": {"entity": "sensor.unraid_array_state", "ok": ["Started", "started"], "ok_text": "Array started",
                   "sub_entity": "sensor.unraid_uptime", "sub_prefix": "Up since ", "missing_text": "Add the Unraid integration"},
          "tiles": [{"entity": "sensor.unraid_cpu_usage", "name": "CPU", "unit": "%", "warn_above": 90},
                    {"entity": "sensor.unraid_ram_usage", "name": "RAM", "unit": "%", "warn_above": 90},
                    {"entity": "sensor.unraid_cpu_temperature", "name": "CPU temp", "unit": "°", "warn_above": 80}],
          "bars": [{"entity": "sensor.unraid_array_usage", "name": "Array storage", "warn_above": 85},
                   {"entity": "sensor.unraid_cache_usage", "name": "Cache", "warn_above": 85}],
          "rows": [{"entity": "sensor.unraid_containers", "name": "Docker apps", "icon": "mdi:docker", "control": "none"},
                   {"entities": ["sensor.unraid_parity_temperature", "sensor.unraid_disk1_temperature",
                                 "sensor.unraid_disk2_temperature", "sensor.unraid_disk3_temperature",
                                 "sensor.unraid_cache_temperature"],
                    "names": ["Parity", "Disk 1", "Disk 2", "Disk 3", "Cache"], "name": "Disks", "icon": "mdi:harddisk",
                    "control": "more", "sub_mode": "max", "sub_label": "Hottest"},
                   {"entity": "sensor.unraid_parity_check", "name": "Parity check", "icon": "mdi:shield-check-outline",
                    "control": "none", "detail": "sensor.unraid_last_parity_check"},
                   {"entity": "switch.unraid_vm_home_assistant", "name": "Home Assistant VM", "icon": "mdi:home-assistant",
                    "control": "none", "planned": True, "planned_text": "After the move to a VM"},
                   # HA's own nightly backup (Settings > System > Backups, saved to an Unraid share)
                   {"entity": "sensor.backup_last_successful_automatic_backup", "name": "HA backup", "icon": "mdi:backup-restore",
                    "control": "none", "note": "Last good", "detail": "sensor.backup_next_scheduled_automatic_backup",
                    "planned": True, "planned_text": "Turn on nightly backups after the move"}]}
NETWORK_PANEL = {"type": "custom:house-panel-card", "offset": 28, "gap": 14,
                 "breakpoints": [{"min_width": 1000, "columns": "1fr 1fr 1fr 1fr", "rows": "auto minmax(0, 1fr)",
                                  "areas": ["header header header header", "net wifi unifi server"]}],
                 "cards": [
                     {"area": "header", "card": HEADER_PLAIN, "fit": "auto"},
                     {"area": "net", "card": INTERNET},
                     {"area": "wifi", "card": WIFI},
                     {"area": "unifi", "card": UNIFI},
                     {"area": "server", "card": SERVER},
                 ]}
network_sections = [
    span({"type": "grid", "visibility": WIDE, "cards": [full(NETWORK_PANEL)]}, 4),
    narrow({"type": "grid", "cards": [full(HEADER_PLAIN)]}),
    *[narrow({"type": "grid", "cards": [full(c)]}) for c in (INTERNET, WIFI, UNIFI, SERVER)],
    {"type": "grid", "cards": [full(NAV_HOME)]},
]

# ---------------------------------------------------------------- Basement view (staged)
# Ready for the finish: every row says "Not added yet" until its Lutron/other device exists.
THEATER_SCENES = {"type": "custom:house-actions-card", "columns": 3, "tiles": True, "actions": [
    {"name": "Movie time", "icon": "mdi:movie-open", "service": "script.movie_time", "color": C["accent"]},
    {"name": "Intermission", "icon": "mdi:popcorn", "service": "script.intermission", "color": C["light"]},
    {"name": "Lights up", "icon": "mdi:lightbulb-on", "service": "script.lights_up", "color": C["light"]},
]}
THEATER = {"type": GROUP, "title": "Theater", "icon": "mdi:theater", "color": C["accent"], "rows": [
    {"entity": "light.theater_lights", "name": "Theater lights", "icon": "mdi:ceiling-light-multiple", "planned": True},
    {"entity": "light.theater_sconces", "name": "Sconces", "icon": "mdi:wall-sconce-round", "planned": True},
    {"entity": "media_player.theater_projector", "name": "Projector / TV", "icon": "mdi:projector", "control": "more", "planned": True},
    {"entity": "media_player.theater_receiver", "name": "Receiver", "icon": "mdi:speaker", "control": "more", "planned": True},
]}
BAR = {"type": GROUP, "title": "Bar", "icon": "mdi:glass-cocktail", "color": C["light"], "rows": [
    {"entity": "light.bar_lights", "name": "Bar lights", "icon": "mdi:lightbulb-group", "planned": True},
    {"entity": "light.bar_undercabinet", "name": "Under-cabinet", "icon": "mdi:led-strip-variant", "planned": True},
    {"entity": "sensor.bar_fridge_temperature", "name": "Beverage fridge", "icon": "mdi:fridge", "control": "none", "planned": True},
]}
BED_BATH = {"type": GROUP, "title": "Bedroom & bath", "icon": "mdi:bed", "color": "#38BDF8", "rows": [
    {"entity": "light.basement_bedroom_lights", "name": "Bedroom lights", "icon": "mdi:ceiling-light", "planned": True},
    {"entity": "light.basement_bath_lights", "name": "Bathroom lights", "icon": "mdi:vanity-light", "planned": True},
    {"entity": "fan.basement_bath_fan", "name": "Bath fan", "icon": "mdi:fan", "detail": "sensor.basement_bath_humidity", "planned": True},
]}
UTILITY = {"type": GROUP, "title": "Utility & storage", "icon": "mdi:water-pump", "color": "#34D399", "rows": [
    {"entity": "binary_sensor.sump_pump_leak", "name": "Sump pump leak", "icon": "mdi:water-alert", "alert": ["on"], "planned": True},
    {"entity": "binary_sensor.water_heater_leak", "name": "Water heater leak", "icon": "mdi:water-boiler-alert", "alert": ["on"], "planned": True},
    {"entity": "humidifier.basement_dehumidifier", "name": "Dehumidifier", "icon": "mdi:air-humidifier",
     "detail": "sensor.basement_humidity", "planned": True},
    {"entity": "sensor.basement_temperature", "name": "Basement temperature", "icon": "mdi:thermometer", "control": "none", "planned": True},
    {"entity": "sensor.pet_feeder_status", "name": "Pet feeder", "icon": "mdi:bowl-mix", "control": "more"},
]}
BASEMENT_PANEL = {"type": "custom:house-panel-card", "offset": 28, "gap": 14,
                  "breakpoints": [{"min_width": 1000, "columns": "1fr 1fr 1fr", "rows": "auto minmax(0, 1fr)",
                                   "areas": ["header header header", "theater bar utility"]}],
                  "cards": [
                      {"area": "header", "card": HEADER_PLAIN, "fit": "auto"},
                      {"area": "theater", "stack": stack((THEATER_SCENES, "auto"), (THEATER, 1))},
                      {"area": "bar", "stack": stack((BAR, "auto"), (BED_BATH, 1))},
                      {"area": "utility", "card": UTILITY},
                  ]}
basement_sections = [
    span({"type": "grid", "visibility": WIDE, "cards": [full(BASEMENT_PANEL)]}, 4),
    narrow({"type": "grid", "cards": [full(HEADER_PLAIN)]}),
    *[narrow({"type": "grid", "cards": [full(c)]}) for c in (THEATER_SCENES, THEATER, BAR, BED_BATH, UTILITY)],
    {"type": "grid", "cards": [full(NAV_HOME)]},
]

# ---------------------------------------------------------------- Hedwig view
# Wall iPads: car + battery | labeled controls + charge limit | charging cost + history. No scrolling.
CAR_BASE = {"type": "custom:ev-card", "style": "app", "name": CAR_NAME, "image": TESLA_IMAGE,
            "image_unplugged": TESLA_IMAGE_UNPLUGGED, "car_color": CAR_COLOR, "fill": True, **TESLA_FLEET}
HEDWIG_PANEL = {"type": "custom:house-panel-card", "offset": 28, "gap": 14,
                "breakpoints": [{"min_width": 1000, "columns": "1.2fr 1fr 1fr", "rows": "auto minmax(0, 1fr)",
                                 "areas": ["header header header", "hero ctl chg"]}],
                "cards": [
                    {"area": "header", "card": HEADER_PLAIN, "fit": "auto"},
                    {"area": "hero", "card": dict(CAR_BASE, part="hero")},
                    {"area": "ctl", "card": dict(CAR_BASE, part="controls")},
                    {"area": "chg", "card": dict(CAR_BASE, part="charging")},
                ]}

hedwig_sections = [
    span({"type": "grid", "visibility": WIDE, "cards": [full(HEDWIG_PANEL)]}, 4),
    narrow({"type": "grid", "cards": [full(HEADER_PLAIN)]}),
    narrow({"type": "grid", "cards": [full(dict(CAR_BASE, part="hero", fill=False))]}),
    narrow({"type": "grid", "cards": [full(dict(CAR_BASE, part="controls", fill=False))]}),
    narrow({"type": "grid", "cards": [full(dict(CAR_BASE, part="charging", fill=False))]}),
    {"type": "grid", "cards": [full(NAV_HOME)]},
]

money_sections = [
    span({"type": "grid", "visibility": WIDE, "cards": [full(MONEY_PANEL)]}, 4),
    narrow({"type": "grid", "cards": [full(HEADER_PLAIN)]}),
    narrow({"type": "grid", "cards": [full(MONEY_BASE)]}),
    narrow({"type": "grid", "cards": [full({"type": "entities", "title": "Settings",
                                            "entities": ["input_number.fire_target"]})]}),
    {"type": "grid", "cards": [full(NAV_HOME)]},
]

dash = {
    "title": "Home",
    # kiosk-mode (HACS): the floating nav bar replaces HA's top tabs. Admins keep the
    # sidebar on phones; the wall iPads use non-admin accounts, so it is hidden there.
    "kiosk_mode": {"hide_header": True, "non_admin_settings": {"hide_sidebar": True}},
    "views": [
        {"title": "Home", "path": "home", "icon": "mdi:home", "type": "sections",
         "max_columns": 4, "dense_section_placement": True,
         "sections": home_sections},
        {"title": "Home Detail", "path": "home-detail", "icon": "mdi:home-search-outline", "type": "sections",
         "max_columns": 4, "dense_section_placement": True, "sections": detail_sections},
        # every view uses the same layout as Home so the header and tabs never move
        {"title": "Calendar", "path": "calendar", "icon": "mdi:calendar-heart", "type": "sections",
         "max_columns": 4, "dense_section_placement": True, "sections": calendar_sections},
        {"title": "Star Jar", "path": "star-jar", "icon": "mdi:star-face", "type": "sections",
         "max_columns": 4, "dense_section_placement": True, "sections": star_sections},
        {"title": "Money", "path": "money", "icon": "mdi:cash", "type": "sections",
         "max_columns": 4, "dense_section_placement": True, "sections": money_sections},
        {"title": CAR_NAME, "path": "hedwig", "icon": "mdi:car-electric", "type": "sections",
         "max_columns": 4, "dense_section_placement": True, "sections": hedwig_sections},
        {"title": "Network", "path": "network", "icon": "mdi:lan", "type": "sections",
         "max_columns": 4, "dense_section_placement": True, "sections": network_sections},
        {"title": "Basement", "path": "basement", "icon": "mdi:home-floor-b", "type": "sections",
         "max_columns": 4, "dense_section_placement": True, "sections": basement_sections},
    ],
}

HEADER = (
    "# =============================================================================\n"
    "# Herrmann house dashboard v1 (phones + kitchen 13\" iPad + hallway 11\" iPad)\n"
    "# HACS: Bubble Card, Calendar Card Pro, kiosk-mode, visionOS theme.\n"
    "# Local: star-jar-card.js, money-card.js, ev-card.js, house-cards.js\n"
    "# Generated by build_dashboard.py; edit freely or regenerate.\n"
    "# Entity IDs follow ENTITY-MAP.md; rename devices in HA to match.\n"
    "# =============================================================================\n"
)


class Dumper(yaml.SafeDumper):
    pass


def _str(dumper, data):
    if "\n" in data:
        return dumper.represent_scalar("tag:yaml.org,2002:str", data, style="|")
    return dumper.represent_scalar("tag:yaml.org,2002:str", data)


Dumper.add_representer(str, _str)

if __name__ == "__main__":
    here = os.path.dirname(os.path.abspath(__file__))
    out = os.path.join(here, "dashboards", "family.yaml")
    os.makedirs(os.path.dirname(out), exist_ok=True)
    with open(out, "w") as f:
        f.write(HEADER)
        yaml.dump(dash, f, Dumper=Dumper, sort_keys=False, allow_unicode=True, width=120)
    print("wrote", out)
