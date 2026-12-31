"""Refresh the portable New Year snapshot from an installed IANA database."""
from datetime import datetime
import json
from pathlib import Path
import zoneinfo

root = Path(__file__).resolve().parents[1]
source = next(Path(path) for path in zoneinfo.TZPATH if (Path(path) / "zone.tab").exists())
version = (source / "tzdata.zi").read_text().splitlines()[0].split()[-1]
zones = {}
for line in (source / "zone.tab").read_text().splitlines():
    if line and not line.startswith("#"):
        code, _, name, *_ = line.split("\t")
        zones[name] = code

# Baker and Howland have no permanent residents and no city entry in zone.tab.
zones["Etc/GMT+12"] = "UM"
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
