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
    half(toggle("switch.holiday_lights", "Holiday", "mdi:pine-tree", C["holiday"])),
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
    {"name": "Calendar", "icon": "mdi:calendar-heart", "navigate": "/family-home/calendar",
     "badge": "sensor.events_left_today", "badge_color": C["family"]},
    {"name": "Star Jar", "icon": "mdi:star-face", "navigate": "/family-home/star-jar",
     "badge": "sensor.prizes_waiting", "badge_color": "#F5A524"},
    {"name": "Money", "icon": "mdi:cash", "navigate": "/family-home/money"},
    {"name": CAR_NAME, "icon": "mdi:car-electric", "navigate": CAR_PAGE},
]
# wall iPads (1000px+) show these tabs in the header; phones keep the floating bottom bar
NAV = {"type": "custom:house-nav-card", "base": "/family-home", "items": NAV_ITEMS,
       "doorbell": {"camera": "camera.front_doorbell", "ring": "event.front_doorbell_chime", "name": "Front door"}}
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
        {"entity": "switch.holiday_lights", "name": "Holiday lights", "sub": "On",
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
         "extras": [{"entity": "switch.holiday_lights", "label": "Holiday lights"},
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
            toggle("switch.holiday_lights", "All holiday", "mdi:pine-tree", C["holiday"]),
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
    narrow(today),
    narrow({"type": "grid", "cards": [heading("Climate", "mdi:thermostat"), full(THERMOSTATS)]}),
    narrow({"type": "grid", "cards": [heading("Lists", "mdi:cart-outline"), full(LISTS)]}),
    narrow(quick),
    narrow(car),
    narrow({"type": "grid", "cards": [heading("Front door", "mdi:doorbell-video"), full(DOOR_CAM)]}),
    narrow({"type": "grid", "cards": [full(ROOMS_CARD)]}),
    narrow(household),
    narrow({"type": "grid", "cards": [full(WEATHER)]}),
    narrow(money),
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
CAL_PANEL = {"type": "custom:house-panel-card", "offset": 28, "gap": 14,
             "breakpoints": [{"min_width": 1000, "columns": "1fr", "rows": "auto minmax(0, 1fr) auto",
                              "areas": ["header", "cal", "dinners"]}],
             "cards": [
                 {"area": "header", "card": CAL_HEADER, "fit": "auto"},
                 # hide the "No events" placeholders so empty days are just open space
                 {"area": "cal", "card": WEEK_CAL, "card_css": ".event:has(.empty-day-title) { display: none !important; }"},
                 {"area": "dinners", "card": DINNERS, "fit": "auto"},
             ]}

calendar_sections = [
    span({"type": "grid", "visibility": WIDE, "cards": [full(CAL_PANEL)]}, 4),
    # phones: header, the week as a list, dinners, bottom bar
    narrow({"type": "grid", "cards": [full(CAL_HEADER)]}),
    narrow({"type": "grid", "cards": [full(dict(WEEK_CAL, view="list", card_height="auto"))]}),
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
        # every view uses the same layout as Home so the header and tabs never move
        {"title": "Calendar", "path": "calendar", "icon": "mdi:calendar-heart", "type": "sections",
         "max_columns": 4, "dense_section_placement": True, "sections": calendar_sections},
        {"title": "Star Jar", "path": "star-jar", "icon": "mdi:star-face", "type": "sections",
         "max_columns": 4, "dense_section_placement": True, "sections": star_sections},
        {"title": "Money", "path": "money", "icon": "mdi:cash", "type": "sections",
         "max_columns": 4, "dense_section_placement": True, "sections": money_sections},
        {"title": CAR_NAME, "path": "hedwig", "icon": "mdi:car-electric", "type": "sections",
         "max_columns": 4, "dense_section_placement": True, "sections": hedwig_sections},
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
