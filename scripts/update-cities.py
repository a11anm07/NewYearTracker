"""Build the zoom map's compact geographic index from GeoNames cities500."""
from collections import defaultdict
from io import BytesIO
import json
from pathlib import Path
import sys
from urllib.request import urlopen
from zipfile import ZipFile

root = Path(__file__).resolve().parents[1]
source = "https://download.geonames.org/export/dump/cities500.zip"
archive = sys.argv[1] if len(sys.argv) > 1 else BytesIO(urlopen(source, timeout=60).read())
zones = json.loads((root / "data/coordinates.json").read_text())
cities = defaultdict(list)
with ZipFile(archive) as data, data.open("cities500.txt") as rows:
    for line in rows:
        fields = line.decode().split("\t")
        name, kind, zone = fields[1], fields[7], fields[17]
        if zone not in zones or kind not in {"PPL", "PPLA", "PPLA2", "PPLA3", "PPLA4", "PPLC"}:
            continue
        lon, lat = round(float(fields[5]), 4), round(float(fields[4]), 4)
        # Two mainland NZ suburbs are misclassified as Chatham Islands in the source.
        if zone == "Pacific/Chatham" and lon > 0:
            zone = "Pacific/Auckland"
        cities[zone].append((int(fields[14]), kind, name, lon, lat))

# Keep larger cities and regional capitals, plus local coverage in sparse zones.
# An aggregate per zone makes it cheap to load only the current midnight's names.
result = {}
for zone, rows in sorted(cities.items()):
    points = []
    cells = set()
    for population, kind, name, lon, lat in sorted(rows, reverse=True):
        cell = (round(lon / 2), round(lat / 2))
        if (population >= 100000 or kind in {"PPLC", "PPLA"} or len(points) < 12
                or (population >= 5000 and cell not in cells)):
            points.append([name, lon, lat, population])
            cells.add(cell)
    result[zone] = points

with (root / "data/cities.json").open("w") as out:
    out.write("{\n")
    out.write(",\n".join(f'  "{k}": ' + json.dumps(v, ensure_ascii=False, separators=(",", ":"))
                          for k, v in result.items()))
    out.write("\n}\n")
print(f"Saved {sum(map(len, result.values()))} cities and towns in {len(result)} time zones")
