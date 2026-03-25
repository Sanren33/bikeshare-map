#!/usr/bin/env python3
"""
Bike Share Toronto — CSV Pre-processor

Reads all bikeshare CSV files from the current directory (or a specified folder)
and outputs a small JSON summary file for the web app.

Usage:
  python3 process_data.py                          # reads from current dir
  python3 process_data.py /path/to/csv/folder      # reads from specified folder

Output: bikeshare_summary.json (~20-50KB instead of 40MB+ of CSVs)

When you add new CSV files, just re-run this script to regenerate the summary.
"""

import csv
import json
import os
import sys
from collections import defaultdict
from datetime import datetime

def process_csvs(folder='.'):
    csv_files = sorted([
        f for f in os.listdir(folder)
        if f.lower().endswith('.csv') and 'bikeshare' in f.lower()
    ])

    if not csv_files:
        print(f"No bikeshare CSV files found in {folder}")
        sys.exit(1)

    print(f"Found {len(csv_files)} CSV file(s): {', '.join(csv_files)}")

    # Accumulators
    station_trips = defaultdict(int)       # station_id -> trip count
    station_names = {}                      # station_id -> name
    hourly_member = defaultdict(int)        # "dow-hour" -> count
    hourly_casual = defaultdict(int)
    dow_member = defaultdict(int)           # dow -> count
    dow_casual = defaultdict(int)
    dates_seen = set()
    total_rows = 0
    files_processed = []

    for csv_file in csv_files:
        filepath = os.path.join(folder, csv_file)
        file_rows = 0
        print(f"  Processing {csv_file}...", end=' ')

        with open(filepath, 'r', encoding='utf-8-sig', errors='replace') as f:
            reader = csv.DictReader(f)
            for row in reader:
                try:
                    sid = row.get('Start_Station_Id', '').strip()
                    sname = row.get('Start_Station_Name', '').strip()
                    start_time = row.get('Start_Time', '').strip()
                    user_type = row.get('User_Type', '').strip()

                    if not sid or not start_time:
                        continue

                    # Station popularity
                    station_trips[sid] += 1
                    if sid not in station_names:
                        station_names[sid] = sname

                    # Parse datetime
                    dt = datetime.strptime(start_time, '%Y-%m-%d %H:%M:%S')
                    hour = dt.hour
                    dow = dt.weekday()  # 0=Monday in Python
                    # Convert to JS convention: 0=Sunday
                    js_dow = (dow + 1) % 7

                    date_key = dt.strftime('%Y-%m-%d')
                    dates_seen.add(date_key)

                    key = f"{js_dow}-{hour}"
                    is_member = user_type == 'Member'

                    if is_member:
                        hourly_member[key] += 1
                        dow_member[js_dow] += 1
                    else:
                        hourly_casual[key] += 1
                        dow_casual[js_dow] += 1

                    file_rows += 1
                except Exception:
                    continue

        total_rows += file_rows
        files_processed.append(csv_file)
        print(f"{file_rows:,} trips")

    # Count days per DOW for averaging
    days_per_dow = defaultdict(int)
    for date_str in dates_seen:
        dt = datetime.strptime(date_str, '%Y-%m-%d')
        js_dow = (dt.weekday() + 1) % 7
        days_per_dow[js_dow] += 1

    # Top 30 stations
    top_stations = sorted(station_trips.items(), key=lambda x: -x[1])[:30]

    summary = {
        'totalTrips': total_rows,
        'totalDays': len(dates_seen),
        'filesProcessed': files_processed,
        'generatedAt': datetime.now().isoformat(),

        # Top stations: [[id, name, count], ...]
        'topStations': [
            [sid, station_names.get(sid, ''), count]
            for sid, count in top_stations
        ],

        # All station trip counts for heatmap
        'stationTrips': dict(station_trips),

        # Hourly data: { "dow-hour": [memberCount, casualCount] }
        'hourly': {},

        # DOW totals: { dow: [memberCount, casualCount] }
        'daily': {},

        # Days per DOW for averaging
        'daysPerDow': dict(days_per_dow),
    }

    # Build hourly
    all_keys = set(list(hourly_member.keys()) + list(hourly_casual.keys()))
    for k in all_keys:
        summary['hourly'][k] = [hourly_member.get(k, 0), hourly_casual.get(k, 0)]

    # Build daily
    for d in range(7):
        summary['daily'][str(d)] = [dow_member.get(d, 0), dow_casual.get(d, 0)]

    # Write output
    output_path = os.path.join(folder, 'bikeshare_summary.json')
    with open(output_path, 'w') as f:
        json.dump(summary, f, separators=(',', ':'))

    file_size = os.path.getsize(output_path)
    print(f"\n✓ Done! {total_rows:,} trips from {len(files_processed)} file(s)")
    print(f"✓ Output: {output_path} ({file_size / 1024:.1f} KB)")
    return output_path


if __name__ == '__main__':
    folder = sys.argv[1] if len(sys.argv) > 1 else '.'
    process_csvs(folder)
