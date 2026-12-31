"""Refresh the portable New Year snapshot from an installed IANA database."""
from datetime import datetime
import json
import re
from pathlib import Path
import zoneinfo

root = Path(__file__).resolve().parents[1]
source = next(Path(path) for path in zoneinfo.TZPATH if (Path(path) / "zone.tab").exists())
version = (source / "tzdata.zi").read_text().splitlines()[0].split()[-1]


def degrees(value):
    # ISO 6709 signed DDMM[SS] latitude or DDDMM[SS] longitude.
    whole, minutes, seconds = re.fullmatch(r"([+-]\d{2,3})(\d{2})(\d{2})?", value).groups()
    magnitude = abs(int(whole)) + int(minutes)/60 + int(seconds or 0)/3600
    return round(-magnitude if value.startswith("-") else magnitude, 4)


zones = {}
coordinates = {}
for line in (source / "zone.tab").read_text().splitlines():
    if line and not line.startswith("#"):
        code, point, name, *_ = line.split("\t")
        zones[name] = code
        lat, lon = re.findall(r"[+-]\d+", point)
        coordinates[name] = [degrees(lon), degrees(lat)]

# Baker and Howland have no permanent residents and no city entry in zone.tab.
zones["Etc/GMT+12"] = "UM"
# Use Baker Island as the representative point for the final midnight.
coordinates["Etc/GMT+12"] = [-176.477, 0.194]
(root / "data" / "coordinates.json").write_text(
    "{\n  " + ",\n  ".join(f'"{k}": {coordinates[k]}' for k in sorted(zones)) + "\n}\n"
)
start_year = 2027
end_year = 2036
entries = []
for name, code in sorted(zones.items()):
    zone = zoneinfo.ZoneInfo(name)
    offsets = {}
    previous = None
    for year in range(start_year, end_year + 1):
        midnight = datetime(year, 1, 1, tzinfo=zone)
        minutes = int(midnight.utcoffset().total_seconds() / 60)
        if minutes != previous:
            offsets[year] = minutes
            previous = minutes
    entries.append([code, name, offsets])

with (root / "data" / "zones.json").open("w") as out:
    out.write('{\n')
    out.write(f'  "version": "{version}", "start": {start_year}, "end": {end_year},\n')
    out.write('  "zones": [\n    ')
    out.write(',\n    '.join(map(json.dumps, entries)))
    out.write('\n  ]\n}\n')
