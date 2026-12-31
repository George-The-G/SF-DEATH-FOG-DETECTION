# SF Death Fog

This is a certified BS2 classic.

"Death fog" is the thin, slick film that fog and dew leave on San Francisco's streets, which matters a lot on a skateboard.
This project started as a warning for it. It has grown into a live 3-D model of the city's fog and wet streets, and a skating game
played on those same streets, under that same sky.

Experimental. Not safety advice.

### [Open the live map and game](https://george-the-g.github.io/SF-DEATH-FOG-DETECTION/v3/) · [Try the beta](https://deathfog-beta.dgcnpbvrvf.workers.dev/v3/)

The beta is where new work lands first. It changes often and some of it is rough.

![The fog over San Francisco in the live map, with the Start skating button](docs/img/readme/map.jpg)

## See how it works

| | |
|---|---|
| [**How the fog is made**](https://george-the-g.github.io/SF-DEATH-FOG-DETECTION/v3/story/) | A scroll through the pipeline on a 3-D model of the city: ground, wind, satellite, fog, wet streets, and the limits of each. |
| [**Fog pipeline atlas**](https://george-the-g.github.io/SF-DEATH-FOG-DETECTION/v3/pipeline.html) | The technical version, stage by stage. |
| [**Overworld**](https://george-the-g.github.io/SF-DEATH-FOG-DETECTION/v3/overworld.html) | The map zoomed out to the roads beyond San Francisco that you can skate. |
| [**Animation studio**](https://george-the-g.github.io/SF-DEATH-FOG-DETECTION/v3/animations.html) | How the skater's body moves, pose by pose. |

![First step of the "How the fog is made" page](docs/img/readme/fog-story.jpg)

## What is here

### Weather and fog

* **The sky over the city.** One field of cloud water from the GOES-18 satellite, moved by wind that follows the terrain, drawn as wide clouds and city fog together.
* **Wetness on every street.** About 286,000 street points scored from 0 (dry) to 100 (wet), for past hours, tonight and the next two days.
* **Wind at street scale.** Wind simulations over the city's terrain and about 177,000 buildings, so hills, gaps and shelter show up in where the fog goes.
* **Sun and shade.** Each street point knows its skyline, so the real sun dries the streets it actually reaches.
* **Skate routes, past nights and live buses** on the same map.

### The city

* **San Francisco built from the public laser survey:** buildings, freeways, real street widths, about 295,000 trees, power lines and Muni wires.
* **One map.** The weather map and the game are the same 3-D place. You zoom from the whole Bay down to your board.
* **Roads beyond the city.** A level generator turns real roads into levels, with measured slopes and the scenery beside them. The Overworld holds roads such as Mount Hamilton, Tuna Canyon, Old San Marcos and Jamison Creek.

![The Overworld, with the roads that can be skated](docs/img/readme/overworld.jpg)

### Skating

* **A skater simulated from physics:** four wheels, a board built from real parts, and a body with weight, trained to stay on it. One thumb is the rider's weight; an Xbox controller works on a computer.
* **Gravity first.** Levels start high and end low, and the bus or a car takes you back up.
* **Modes:** hill run, race, group run, free skate, crazy bus, bus line, film car and bumper car, with traffic and other skaters, and you can hold cars at a crossing so someone gets through.
* **With friends:** play online, make a crew, ride events together.
* **Your own skater and board,** hints and lessons, going back a few seconds to retry a corner, and clips to watch, trim and share.

### Simulations and tools behind it

| Tool | What it does |
|---|---|
| [Physics benchmark](https://github.com/George-The-G/SF-DEATH-FOG-DETECTION/blob/v3-dev/tools/physics-bench/README.md) | Scores the skating physics against recorded rides. |
| [Gear test](https://github.com/George-The-G/SF-DEATH-FOG-DETECTION/blob/v3-dev/tools/gear-test/README.md) | Measures what every board and skater setting does to the ride. |
| [Gear test bench](https://github.com/George-The-G/SF-DEATH-FOG-DETECTION/blob/v3-dev/tools/gear-lab/README.md) | Slow, detailed models of urethane, road friction, wheels, trucks, bushings, deck and weights. |
| [Skater training](https://github.com/George-The-G/SF-DEATH-FOG-DETECTION/blob/v3-dev/docs/game/TRAINING.md) | How the skater's trained part is taught, repeated and compared. |
| [Level builder](https://github.com/George-The-G/SF-DEATH-FOG-DETECTION/blob/v3-dev/docs/runbooks/LEVELS.md) | Makes new levels from real roads. |
| [Playgrounds](https://github.com/George-The-G/SF-DEATH-FOG-DETECTION/blob/v3-dev/docs/PLAYGROUNDS.md) and [research journal](https://github.com/George-The-G/SF-DEATH-FOG-DETECTION/blob/v3-dev/docs/journal/README.md) | Ways of drawing fog, city and animation side by side, with what was tried and what failed. |

## Roadmap

New work goes to the [beta](https://deathfog-beta.dgcnpbvrvf.workers.dev/v3/) first and to the live site once it holds up.

**Being worked on**

* The skater's body and slides: speed wobble, gear that feels different to ride, and computer riders that skate like real ones.
* Generated roads that look like the real place.
* Fog that spills over hill crests, and clothes that flap in the wind.
* Split screen for up to four players on one computer (on trial in the beta).
* A faster way of drawing (WebGPU), off by default for now.

**Later**

* Motion capture from skating video.
* More to do beyond the bus runs, and filming and riding with other players.
* A traffic setting in the city, and room for more than 20 players online.
* Checking the wetness model against measured wet roads.

Details: [game design](https://github.com/George-The-G/SF-DEATH-FOG-DETECTION/blob/v3-dev/docs/game/DESIGN.md) ·
[skating direction](https://github.com/George-The-G/SF-DEATH-FOG-DETECTION/blob/v3-dev/docs/game/SKATING.md) ·
[plan and status](https://github.com/George-The-G/SF-DEATH-FOG-DETECTION/blob/v3-dev/docs/game/PLAN.md)

## How the wetness number is made

Every 10 minutes of model time, for every street point:

`wetness += dew + fog + rain - evaporation - sun drying` (kept between 0 and 100)

Weather comes from NOAA's RRFS forecast, corrected by stations, airport reports, a weather balloon and the satellite.

**Limits**

* The number is a physical-style estimate with hand-set constants. It has never been compared with measured wet roads, and it is not a probability.
* The street wetness model handles fog arriving with onshore wind (south through west to north), not fog from the bay side or fog forming in place.
* Forecasts are only as good as the weather model's fog timing, which is often off by hours.
* The live data is rebuilt about twice an hour, and GitHub can delay or skip runs.

## Under the hood

The weather model and site run on GitHub Actions and GitHub Pages. The beta and online play run on Cloudflare's free plan.
No paid hosting and no weather accounts.

| Branch | What it holds |
|---|---|
| `v3-dev` | The live app and game (`site/v3`), the model (`microclimate/`), the docs |
| `main` | This README, the original status page and the workflow that builds and publishes the site |
| `data` | State of the original status page |
| `v1` | The very first version |

Start with the [documentation index](https://github.com/George-The-G/SF-DEATH-FOG-DETECTION/blob/v3-dev/docs/INDEX.md).
Rules for coding agents are in [AGENTS.md](https://github.com/George-The-G/SF-DEATH-FOG-DETECTION/blob/v3-dev/AGENTS.md).

```
python -m pytest                      # weather model and repository checks
node --test tests_js/*.mjs            # app and game
python tools/preview.py --serve       # the site on your own computer
```

## Where it came from: the v2 status page

[The original status page](https://george-the-g.github.io/SF-DEATH-FOG-DETECTION/) watches a few zones for cold, calm,
near-saturated conditions and can push phone alerts. It is kept as a record of where the project started, and it still runs.

<details>
<summary>Running your own copy of the v2 status page</summary>

1. Push this code to a **public** repo's `main` branch.
2. **Settings > Pages > Build and deployment > Source: GitHub Actions.**
3. **Actions > collect > Run workflow.** The first run builds a 30-day baseline and publishes the page.
4. Optional, under **Settings > Secrets and variables > Actions**:

   | name | kind | what it does |
   |---|---|---|
   | `DEATHFOG_REPORT_URL` | variable | Google Form link shown on the page and in alerts |
   | `DEATHFOG_FORM_CSV_URL` | variable | the form's published response sheet (CSV); reports are pulled in automatically |
   | `DEATHFOG_NTFY_TOPIC` | secret | hard-to-guess ntfy topic for phone alerts |
   | `DEATHFOG_USER_AGENT` | secret | contact string for the NWS API; defaults to the repo URL |
   | `DEATHFOG_LIVE` | variable | set to `false` to stop the v3 live build (the pages keep deploying) |

Google Form: turn off "collect email addresses" and do not add a file upload. Question titles need to contain: zone, slick
(0 dry / 1 damp / 2 slick / 3 death fog), mist, sky, grip, surface temperature, side of street, street, cover, notes.

GitHub disables scheduled workflows after 60 days without repository activity; the Actions tab has an **Enable workflow** button.

Commands (Python 3.11+, nothing to install): `python3 run.py collect | evaluate | baseline [--show] | site | status | report | verify | streets | plugins`.
Tests: `python3 -m unittest discover -s tests`. Add a source or detector as a file in `plugins/`
(`@register_source`, `@register_detector`) and name it in `config.toml`.

</details>

## Research behind it

What the models and the skating lean on. Where a model is a guess, its own notes say so.

**Fog, wind and weather**

* Wind: the [lattice Boltzmann method](https://en.wikipedia.org/wiki/Lattice_Boltzmann_methods) with a [Smagorinsky turbulence model](https://en.wikipedia.org/wiki/Large_eddy_simulation#Smagorinsky%E2%80%93Lilly_model), run with XLB.
* Fog top and live buses: the [Kalman filter](https://en.wikipedia.org/wiki/Kalman_filter) and Rauch-Tung-Striebel smoother.
* Clouds: a [survey of real-time cloud rendering](https://github.com/George-The-G/SF-DEATH-FOG-DETECTION/blob/v3-dev/docs/fog/cloud_tech_survey.md). The way Horizon's Nubis and Frostbite draw clouds was tried beside our own method in a playground; ours is what runs.

**Night sky**

* Sun and moon: the short series in Meeus, *Astronomical Algorithms*. Planets: Standish's orbits (NASA JPL).
* Light of the towns: Walker's law (1977), sky glow by a town's people and distance.

**Wheels, road and grip**

* Rubber friction: Persson's theory ([flash temperature](https://arxiv.org/abs/cond-mat/0605273), [tire dynamics](https://arxiv.org/abs/1007.2713)), Grosch (1963), and heat partition after Blok and Jaeger.
* Contact and tyres: Hertz contact, Johnson's *Contact Mechanics*, Pacejka's *Tyre and Vehicle Dynamics*, Gillespie on vehicle motion, the brush model, and radiation damping after Rice (1993).
* Urethane: Gent (1958) on hardness, Gent and Lindley (1959), and the WLF temperature shift.

**Board, rider and balance**

* Speed wobble: Hubbard, *Lateral dynamics and stability of the skateboard* (1979); Kremnev and Kuleshov (2008); [Varszegi, Takacs, Stepan and Hogan (2016)](https://pmc.ncbi.nlm.nih.gov/articles/PMC5014061); Stepan on balancing with late reactions (2009).
* Truck geometry and parts: [Riot's truck database](https://riot-mfg.com/riot-truck-database/) and [Nelson Longboards' measurements](https://nelsonlongboards.com/blogs/blog/15600437-4-truck-specs-that-manufacturers-dont-bother-telling-you-the-longboard-truck-showdown-part-2). Deck wood: [strips cut from used decks](https://www.mdpi.com/2313-4321/3/2/20). Other figures come from makers and shops, listed in the [test bench notes](https://github.com/George-The-G/SF-DEATH-FOG-DETECTION/blob/v3-dev/tools/gear-lab/README.md).
* Training and fitting: evolution strategies for the skater's small trained networks, and CMA-ES (Hansen, 2016) to fit the physics to recorded rides.
* Recorded rides: GPS and motion logs from riders' RaceBox units. The recordings themselves are private.
* Body poses: a [frame-by-frame study](https://github.com/George-The-G/SF-DEATH-FOG-DETECTION/blob/v3-dev/docs/game/ANIMATION_REFERENCE.md) of the public video [*Byron Essert Celebrates Spring*](https://www.youtube.com/watch?v=vJAV6Cbco8I) (thesewheels), using MediaPipe. It informs how the body moves; no likeness or name is used in the game.

## Built with

| What | Used for |
|---|---|
| Python, with NumPy, SciPy, pandas, Pillow, pyproj, h5py, Requests and laspy | Weather model, level generator, data processing |
| [XLB](https://github.com/Autodesk/XLB) on [NVIDIA Warp](https://github.com/NVIDIA/warp) | Wind simulations, run offline on a GPU |
| [pvlib](https://pvlib-python.readthedocs.io/) | Sun position |
| JavaScript, [three.js](https://threejs.org/), WebGL 2 and WebGPU | The map and the game in your browser |
| Node.js and Playwright | Tests, simulations and browser checks |
| MediaPipe | Reading body poses from video |
| GitHub Actions and Pages, Cloudflare Workers | Running and hosting |
| [Barlow](https://github.com/George-The-G/SF-DEATH-FOG-DETECTION/blob/v3-dev/site/v3/ui/fonts/OFL.txt) typeface (Open Font License) | The interface |
| Claude Code and other AI coding agents | Much of the code, research and testing |

## Data and credits

| Source | Used for | Terms |
|---|---|---|
| [Open-Meteo](https://open-meteo.com/) serving NOAA's RRFS model | Forecast and recent weather; history for replayed nights; v2 fill-in | CC BY 4.0 |
| [NOAA GOES-18 on AWS](https://registry.opendata.aws/noaa-goes/) | Satellite cloud | NOAA open data |
| [NOAA CO-OPS](https://tidesandcurrents.noaa.gov/), [Aviation Weather Center](https://aviationweather.gov/data/api/), [NWS](https://www.weather.gov/documentation/services-web-api), [SPC soundings](https://www.spc.noaa.gov/exper/soundings/) | Observed wind, temperature, visibility, cloud ceilings, inversion height | US government, public |
| [Iowa Environmental Mesonet](https://mesonet.agron.iastate.edu/) | v2 30-day baseline | Public archive |
| [OpenStreetMap](https://www.openstreetmap.org/copyright) | Streets, names, surfaces, road search | ODbL |
| [USGS](https://www.usgs.gov/3d-elevation-program) | Terrain, laser survey, map tiles | US government, public |
| [DataSF](https://data.sfgov.org/) | Building footprints and city street data | DataSF open data terms |
| [USGS NAIP](https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPPlus/ImageServer) | Aerial photos for the roads outside the city | US government, public |
| [LANDFIRE](https://landfire.gov) and [iNaturalist](https://www.inaturalist.org/) | Which plants grow beside those roads (counts and places, no photos) | LANDFIRE public domain |
| [Mapillary](https://www.mapillary.com/) | Street photos, for signs and for checking against the real place | CC BY-SA 4.0 |
| [d3-celestial](https://github.com/ofrohn/d3-celestial) (Olaf Frohn), from the Hipparcos and Yale Bright Star catalogues | Stars, constellation figures and names, the outline of the Milky Way | BSD-3 |
| [NASA JPL, *Approximate Positions of the Planets*](https://ssd.jpl.nasa.gov/planets/approx_pos.html) | Where the planets stand | US government, public |
| [GeoNames](https://www.geonames.org/) | Towns and their people, for how much light hides the stars at each road | CC BY 4.0 |
| [ntfy](https://ntfy.sh/), Google Forms | v2 phone alerts and field reports | Their own terms |
| PurpleAir, a GOES-West image link | v2 optional extras, off by default | Their own terms |

Each road level keeps its own list of sources, licences and dates in `site/v3/game/tracks/<road>/source/sources.json`.
