# Bike Share Toronto Map

An interactive map of Toronto's bike share network with real-time availability, e-bike tracking, trip heatmaps, and peak hours charts — all in a single, lightweight web page.

![Bike Share Toronto](https://tor.publicbikesystem.net/ube/gbfs/v1/en/station_information)

## Features

- **Live station map** — pulls real-time bike and dock availability from the Bike Share Toronto GBFS feed
- **E-bike mode** — toggle between regular bikes and e-bikes, with charging station indicators
- **Heatmap** — visualize the busiest stations across the city based on historical trip data
- **Peak hours charts** — see average rides by hour and day of week, broken down by Member vs Casual riders
- **Mobile-friendly** — works on phone browsers, supports geolocation

## Getting Started

No build tools or dependencies to install. Just open `index.html` in a browser — station data loads automatically from the live GBFS API.

For the heatmap and peak charts to work, you need to generate `bikeshare_summary.json` first (see below).

## Generating the Trip Summary

The heatmap and peak hours charts are powered by a pre-processed JSON file derived from Bike Share Toronto's open trip data.

**1. Download the trip data**

Get the CSV files from the [City of Toronto Open Data portal](https://open.toronto.ca/dataset/bike-share-toronto-ridership-data/). Place them in the `data/` folder. The filenames should contain "bikeshare" (e.g. `bikeshare_2025_01.csv`).

**2. Run the processor**

```bash
python3 process_data.py
# or point it at a specific folder:
python3 process_data.py data/
```

This reads all matching CSVs and writes `bikeshare_summary.json` (~20–50 KB) to the project root. When you add new months of data, just re-run the script.

**Requirements:** Python 3.6+ with only standard library modules (`csv`, `json`, `collections`, `datetime`).

## Project Structure

```
bikeshare-map/
├── index.html              # Main page
├── style.css               # All styles
├── script.js               # Map logic, charts, GBFS fetching
├── process_data.py         # CSV → JSON pre-processor
├── bikeshare_summary.json  # Generated summary (commit this after running)
└── data/
    └── bikeshare_2025_*.csv  # Raw trip CSVs (not committed — too large)
```

## Data Sources

- **Live station data:** [Bike Share Toronto GBFS](https://tor.publicbikesystem.net/ube/gbfs/v1/en/) (real-time, no API key needed)
- **Historical trip data:** [City of Toronto Open Data](https://open.toronto.ca/dataset/bike-share-toronto-ridership-data/)
- **Map tiles:** [CARTO Positron](https://carto.com/basemaps/) via MapLibre GL

## Tech Stack

- [MapLibre GL JS](https://maplibre.org/) — map rendering
- [Chart.js](https://www.chartjs.org/) — peak hours charts
- Vanilla JS, no framework
