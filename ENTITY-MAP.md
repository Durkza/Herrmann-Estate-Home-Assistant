# Entity map: Google Home name → Home Assistant entity ID

The config files and dashboard use the entity IDs below. When each device shows up in
Home Assistant, open it (Settings → Devices & services → Entities), and set its
**Entity ID**, **Area**, and **Name** to match. Everything then lights up automatically.

**Kasa wall switches that run lights:** first convert them with
Settings → Devices & services → Helpers → Create helper → **Change device type of a switch**
(type: Light). Give the new light the entity ID listed here.

## Floors and areas (Settings → Areas, labels & zones)

| Floor | Areas |
| --- | --- |
| First floor | Entryway, Kitchen, Dining Room, Living Room, Paul's Office, Lyss's Office |
| Second floor | Master Bedroom, Master Closet, Laundry Room, Game Room, Parker's Room, Preston's Room, Sophie's Room |
| Basement | (add after the finish) Pet feeder for now |
| Outside | Outside |

Label: **Holiday** for all Christmas devices.

## Lights

| Google Home name | Entity ID | Area | Notes |
| --- | --- | --- | --- |
| Lyss's office light (if any) | `light.lyss_office_lights` | Lyss's Office | Placeholder tile until a light is added |
| Midway Kitchen 1 | `light.kitchen_midway` | Kitchen | Kasa switch → Switch as X |
| Kitchen 3 | `light.kitchen_3` | Kitchen | Offline today; find "Kitchen 2" too |
| Kitchen Lights (group) | `light.kitchen_lights` | Kitchen | Created by light_groups.yaml |
| Dining Room Lights | `light.dining_room_lights` | Dining Room | |
| Living Room (dimmer, 51%) | `light.living_room_lights` | Living Room | |
| Closet Light | `light.master_closet_light` | Master Closet | |
| Game Room | `light.game_room_light` | Game Room | |
| Master Bedroom Lights | `light.master_bedroom_lights` | Master Bedroom | |
| Parker's Room Lights | `light.parker_room_lights` | Parker's Room | |
| Preston's Room lights | `light.preston_room_lights` | Preston's Room | 2 fixtures in Google; group if separate |
| Outside Lights (uplighting) | `light.outside_lights` | Outside | Drives sunset-to-midnight automation |
| Garage sconces | `light.front_lights` | Outside | Separate switch, not in HA yet; the house picture uses it. The lamp post is on its own dusk sensor (not controllable) |

Created by config: `light.main_floor_lights`, `light.upstairs_lights`, `light.all_inside_lights`.

## Outlets and holiday

| Google Home name | Entity ID | Area |
| --- | --- | --- |
| Christmas Wreath 1, 2, 4, 5 | `switch.christmas_wreath_1` … `_5` | Outside (label Holiday) |
| Downstairs Tree | `switch.downstairs_tree` | Living Room (label Holiday) |
| Outside Christmas Switch 1, 2 | `switch.outside_christmas_1`, `_2` | Outside (label Holiday) |
| Closet Outlet 1, 2 | `switch.closet_outlet_1`, `_2` | Master Closet |
| Outlet Switch (Parker) | `switch.parker_outlet` | Parker's Room |
| Prestons Outlet | `switch.preston_outlet` | Preston's Room |

Created by config: `switch.holiday_lights`.

## Climate, air and fans

| Google Home name | Entity ID | Area | Integration |
| --- | --- | --- | --- |
| Living Room thermostat | `climate.downstairs` | Living Room | Google Nest |
| Master Bedroom thermostat | `climate.upstairs` | Master Bedroom | Google Nest |
| Living Room Purifier | `fan.living_room_purifier` | Living Room | VeSync (move from Master in Google) |
| Master Purifier | `fan.master_purifier` | Master Bedroom | VeSync (move from Living Room in Google) |
| Parker's Purifier | `fan.parker_purifier` | Parker's Room | VeSync |
| Master Humidifier | `humidifier.master_humidifier` | Master Bedroom | VeSync |
| Parker's Humidifier | `humidifier.parker_humidifier` | Parker's Room | VeSync |
| Fan / Fan Switch | `fan.master_bedroom_fan` | Master Bedroom | Keep one; hide the duplicate |
| Left Shade, Right Shade | `cover.master_left_shade`, `cover.master_right_shade` | Master Bedroom | Levolor (hub TBD) |

## Kids and baby

| Device | Entity ID | Area | Integration |
| --- | --- | --- | --- |
| Sophie's white noise (Momcozy) | `switch.sophie_sound_machine` | Sophie's Room | Tuya / Tuya Local |
| Preston's sound machine (Momcozy) | `switch.preston_sound_machine` | Preston's Room | Tuya / Tuya Local |
| Parker's sound machine (Govee) | `switch.parker_sound_machine` | Parker's Room | Govee |
| SNOO | `sensor.snoo_state` | Sophie's Room | Happiest Baby Snoo |
| Nanit camera | `camera.sophie_nanit` (+ `sensor.sophie_nanit_temperature`, `sensor.sophie_nanit_humidity` if offered) | Sophie's Room | Nanit (HACS); Live button on the home page |
| Parker's Room camera | `camera.parker_room` | Parker's Room | Confirm brand |

If a sound machine shows up as a `light`, `fan` or `media_player` instead of a switch,
keep its entity type and update the three dashboard lines that reference it.

## Safety, security, appliances

| Device | Entity ID | Area | Integration |
| --- | --- | --- | --- |
| CO Detector | `binary_sensor.entryway_co_detector` | Entryway | Kidde HomeSafe (HACS) |
| Mandoor Lock | `lock.man_door` | Outside | Eufy Security add-on or Matter |
| Outside doorbell | `camera.front_doorbell`, `event.front_doorbell_chime` | Outside | Google Nest. The chime event pops the live camera on the wall iPads |
| Upper / Lower Oven | `sensor.upper_oven_status`, `sensor.lower_oven_status` | Kitchen | GE Home (SmartHQ) |
| Washer / Dryer | `sensor.washer_status`, `sensor.dryer_status` | Laundry Room | LG ThinQ |
| Living Room TV | `media_player.living_room_tv` | Living Room | Samsung Smart TV |
| Roborock Saros 10R | `vacuum.robot_vacuum` | (no area) | Roborock |
| Leak sensors (to buy) | `binary_sensor.laundry_leak`, `binary_sensor.water_heater_leak`, `binary_sensor.kitchen_sink_leak` | As named | Zigbee |

## Calendars, lists, car, money, outdoor

| Thing | Entity ID | How it's added |
| --- | --- | --- |
| Family / Paul / Lyss calendars | `calendar.family`, `calendar.paul`, `calendar.lyss` | Google Calendar integration |
| Kids' calendars | `calendar.parker`, `calendar.preston`, `calendar.sophie` | New Google calendars named Parker, Preston, Sophie, shared with Lyss ("Make changes to events"). Family stays the default; pick a kid's calendar when an event is just for him/her |
| Events | `calendar.events` | Google calendar "Events" (shared with Lyss) for outings and local happenings |
| School calendar(s) | `calendar.school` | Remote Calendar integration (school iCal link) |
| Meals | `calendar.meals` | Remote Calendar (Herrmann Kitchen feed) or Local Calendar "Meals" |
| Family to-do, Groceries | `todo.family_to_do`, `todo.groceries` | Local To-do integration (two lists) |
| Drip zones | `switch.left_drip_zone`, `switch.right_drip_zone` | Orbit B-hyve (HACS) |
| Pet feeder | `sensor.pet_feeder_status` | Tuya, if the PETZERO feeder pairs to Smart Life |
| Paul's office display | `media_player.pauls_office_display` | Google Cast |
| Weather | `weather.forecast_home` | Created automatically at onboarding |
| People | `person.paul`, `person.lyss`, `person.parker`, `person.preston` | Settings > People (add UniFi + phone trackers to Paul and Lyss; Parker and Preston need no login, just a photo) |

## Tesla Wall Connector (Gen 3, local)

| Wall Connector entity | Rename to |
| --- | --- |
| Vehicle connected | `binary_sensor.wall_connector_vehicle_connected` |
| Contactor closed (charging) | `binary_sensor.wall_connector_charging` |
| Total power | `sensor.wall_connector_power` |
| Session energy | `sensor.wall_connector_session_energy` |
| Energy (lifetime) | `sensor.wall_connector_energy` |
| Status | `sensor.wall_connector_status` |
| Phase A current | `sensor.wall_connector_current` |
| Phase A voltage (or grid voltage) | `sensor.wall_connector_voltage` |

`packages/car.yaml` builds `sensor.car_charging_status`, `sensor.car_charging_power`,
`sensor.car_charging_this_month` and `sensor.car_charging_cost_month`.

## Tesla Fleet (later, for Hedwig)

Name the car **Hedwig** when adding Tesla Fleet and HA names everything `hedwig_*`, which is
what the dashboard already expects. Until then the card simply leaves these out.

| Tesla Fleet entity | Expected ID |
| --- | --- |
| Battery level | `sensor.hedwig_battery_level` |
| Battery range | `sensor.hedwig_battery_range` (set to miles) |
| Charge limit | `number.hedwig_charge_limit` |
| Time to full charge | `sensor.hedwig_time_to_full_charge` |
| Lock | `lock.hedwig_lock` |
| Frunk / Trunk | `cover.hedwig_frunk`, `cover.hedwig_trunk` |
| Climate | `climate.hedwig_climate` |
| Charge port door | `cover.hedwig_charge_port_door` |
| Charge on/off | `switch.hedwig_charge` |
| Inside / outside temp | `sensor.hedwig_inside_temperature`, `sensor.hedwig_outside_temperature` |
| Odometer | `sensor.hedwig_odometer` |
| Tire pressure | `sensor.hedwig_tire_pressure_front_left` (also `_front_right`, `_rear_left`, `_rear_right`) |

If any ID comes out different, rename it here or change `TESLA_FLEET` in `build_dashboard.py`.

## Bills (for the Money page)

| What | Entity | How |
| --- | --- | --- |
| Upcoming bills | `calendar.bills` | Local Calendar named "Bills" (or a Google calendar "Bills"). One repeating event per bill on its due date; put the amount in the description, e.g. `$2,450`. The Money page lists the next five; amounts only show to Paul and Lyss |

## Monarch Money (nothing to rename)

The Monarch Money integration creates one `..._balance` sensor per account and
`..._budget_actual / _planned / _remaining` sensors per budget category. `packages/money.yaml`
finds them automatically and builds: `sensor.net_worth` (with assets and liabilities),
`sensor.cash_on_hand`, `sensor.invested`, `sensor.month_cash_flow` (money in vs out this month), `sensor.credit_cards_owed`, `sensor.fire_progress`
(against `input_number.fire_target`, default $3.75M), `sensor.everyday_spending` (Groceries,
Restaurants, Amazon, Shopping vs plan), `sensor.over_budget`, `sensor.rent_status` (234 and 236
Maple Ridge income, checked after the 5th) and `sensor.net_worth_this_week`.
If a Monarch account or category is renamed, update the keyword lists in `money.yaml`.

## Home Detail extras

| Thing | Entity ID | How it's added |
| --- | --- | --- |
| Roborock status, battery, last clean, area | `vacuum.robot_vacuum`, `sensor.robot_vacuum_battery`, `sensor.robot_vacuum_last_clean_end`, `sensor.robot_vacuum_cleaning_area` | Roborock. Then open the vacuum > gear > **Map vacuum segments to areas** so "Clean one room" works |
| Roborock live map | `image.robot_vacuum_map`, `select.robot_vacuum_selected_map` | Roborock "Map" image (one per floor map) and "Selected map". In the integration's options turn on the Vacuum position, Cleaned area and Path layers |
| Roborock parts | `sensor.robot_vacuum_main_brush_time_left`, `_side_brush_time_left`, `_filter_time_left` | Roborock |
| Washer / dryer time left | `sensor.washer_remaining_time`, `sensor.dryer_remaining_time` | LG ThinQ |
| Pura diffusers | `switch.living_room_pura`, `switch.master_bedroom_pura` (one per diffuser) | HACS: Pura |
| Spotify | `media_player.spotify_paul` | Spotify integration (Paul's account; it lists the speakers to play on) |

## Countdowns and backups

| Thing | Entity ID | How it's added |
| --- | --- | --- |
| Special days (trips, parties) | `calendar.special_days` | Google calendar named "Special days"; all-day events count down on the Calendar page |
| Last / next HA backup | `sensor.backup_last_successful_automatic_backup`, `sensor.backup_next_scheduled_automatic_backup` | Built in once automatic backups are on |

## Network (UniFi, internet, Unraid)

| Thing | Entity ID | How it's added |
| --- | --- | --- |
| Internet up/down | `binary_sensor.internet` | Ping integration, host 1.1.1.1, named "Internet" |
| Speed test | `sensor.speedtest_download`, `sensor.speedtest_upload`, `sensor.speedtest_ping` | Speedtest.net |
| Gateway | `sensor.udm_state`, `sensor.udm_cpu_utilization`, `sensor.udm_memory_utilization`, `sensor.udm_temperature`, `sensor.udm_uptime`, `update.udm` | UniFi Network (name the gateway "UDM") |
| 24-port PoE switch | `sensor.core_switch_state`, `sensor.core_switch_temperature`, `update.core_switch` | UniFi Network (name it "Core switch") |
| Access points | `sensor.upstairs_ap_state`, `sensor.upstairs_ap_clients`, `sensor.downstairs_ap_*`, `update.upstairs_ap`, `update.downstairs_ap` | UniFi Network (rename to your AP names) |
| Wi-Fi devices | `sensor.herrmann_wifi_clients`, `sensor.iot_wifi_clients`, `sensor.guest_wifi_clients` | UniFi "WLAN clients", one per network |
| Wi-Fi QR (main network) | `image.herrmann_wifi_qr_code` | UniFi: enable the "Herrmann" WLAN's QR code image (disabled by default, needs an admin UniFi account) |
| Internet traffic now | `sensor.udm_wan_download`, `sensor.udm_wan_upload` | UniFi "Port bandwidth" (disabled by default) on the gateway's internet port: enable rx/tx, rename to these, set the unit to Mbit/s |
| Kids' devices (pause Wi-Fi) | `switch.parker_ipad`, `switch.preston_ipad` | UniFi options: add the iPads under "Block network access"; on = online, off = paused |
| Phones on Wi-Fi | `device_tracker.paul_iphone`, `device_tracker.lyss_iphone` | UniFi device trackers |
| Switch PoE power | `sensor.core_switch_poe_power` | UniFi (if your switch reports it) |
| Disk temperatures | `sensor.unraid_parity_temperature`, `sensor.unraid_disk1_temperature` … `_disk3_`, `sensor.unraid_cache_temperature` | Unraid |
| Unraid | `sensor.unraid_array_state`, `sensor.unraid_uptime`, `sensor.unraid_cpu_usage`, `sensor.unraid_ram_usage`, `sensor.unraid_cpu_temperature`, `sensor.unraid_array_usage`, `sensor.unraid_cache_usage`, `sensor.unraid_parity_check`, `sensor.unraid_last_parity_check` | HACS: Unraid (ruaan-deysel/ha-unraid, official Unraid API key with the Viewer role) |
| Docker apps | `switch.unraid_container_<name>` | Same; `sensor.unraid_containers` counts them |
| HA VM (after the move) | `switch.unraid_vm_home_assistant` | Same |

## Basement (after the finish)

| Thing | Entity ID |
| --- | --- |
| Theater | `light.theater_lights`, `light.theater_sconces`, `media_player.theater_projector`, `media_player.theater_receiver` |
| Bar | `light.bar_lights`, `light.bar_undercabinet`, `sensor.bar_fridge_temperature` |
| Bedroom & bath | `light.basement_bedroom_lights`, `light.basement_bath_lights`, `fan.basement_bath_fan`, `sensor.basement_bath_humidity` |
| Utility | `binary_sensor.sump_pump_leak`, `humidifier.basement_dehumidifier`, `sensor.basement_humidity`, `sensor.basement_temperature` |

## Created by these config files (nothing to rename)

`counter.parker_stars`, `counter.preston_stars`, `counter.*_prizes_waiting`, `counter.*_total_stars`,
`sensor.star_jar_history`, `sensor.house_status`, `sensor.people_home`, `sensor.tonights_dinner`,
`sensor.events_left_today`, `input_select.house_mode`, `script.goodnight`, `script.good_morning`,
light groups and `switch.holiday_lights`, `sensor.unraid_containers`, `sensor.wifi_clients`,
`input_boolean.basement_ready`, `sensor.trash_day`, `binary_sensor.trash_tonight`,
`input_boolean.recycling_on_even_weeks`, `input_boolean.trash_holiday_week`, `input_boolean.trash_at_curb`,
`input_boolean.pause_night_screen`, `sensor.internet_this_week`, `script.movie_time`, `script.intermission`, `script.lights_up`.

## Phones and tablets (Companion app device names)

| Device | Name in the app | Notify action |
| --- | --- | --- |
| Paul's iPhone | Paul iPhone | `notify.mobile_app_paul_iphone` |
| Lyss's iPhone | Lyss iPhone | `notify.mobile_app_lyss_iphone` |
| Kitchen iPad (13") | Kitchen iPad | `notify.mobile_app_kitchen_ipad` |
| Hallway iPad (11") | Hallway iPad | `notify.mobile_app_hallway_ipad` |

Set each device's name in the Companion app (App Settings → Companion App → Device name)
before signing in, so the notify actions match.

## Person colors

| Person | Color |
| --- | --- |
| Paul | Blue `#3B82F6` |
| Lyss | Pink `#EC4899` |
| Parker | Green `#22C55E` |
| Preston | Orange `#F97316` |
| Sophie | Purple `#A855F7` |
| Family / shared | Teal `#14B8A6` |
| School | Yellow `#EAB308` |
| Meals | Red `#EF4444` |
