#!/usr/bin/env python3
"""
Fetch Dutch scouting locations (clubhouses, scout groups, scout campsites)
from OpenStreetMap via the Overpass API and output compact JSON files.
"""

import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone

OVERPASS_MIRRORS = [
    "https://overpass-api.de/api/interpreter",
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
]

OUTPUT_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data")
LOCATIES_DIR = os.path.join(OUTPUT_DIR, "locaties")
INDEX_FILE = os.path.join(OUTPUT_DIR, "index.json")

USER_AGENT = "ScoutingLocaties/1.0 (https://github.com/jaspersss/scoutinglocaties; open-source OSM navigator)"


def slugify(text: str) -> str:
    text = text.lower().strip()
    text = re.sub(r"[àáâãäå]", "a", text)
    text = re.sub(r"[èéêë]", "e", text)
    text = re.sub(r"[ìíîï]", "i", text)
    text = re.sub(r"[òóôõö]", "o", text)
    text = re.sub(r"[ùúûü]", "u", text)
    text = re.sub(r"[^a-z0-9]+", "-", text)
    return text.strip("-") or "locatie"


def round_coord(val: float, decimals: int = 5) -> float:
    return round(val, decimals)


def overpass_query(query: str, max_retries: int = 5, timeout: int = 90) -> dict:
    data = urllib.parse.urlencode({"data": query}).encode("utf-8")
    last_err = None
    for attempt in range(max_retries):
        mirror = OVERPASS_MIRRORS[attempt % len(OVERPASS_MIRRORS)]
        req = urllib.request.Request(
            mirror,
            data=data,
            headers={"User-Agent": USER_AGENT, "Content-Type": "application/x-www-form-urlencoded"},
        )
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except (urllib.error.HTTPError, urllib.error.URLError, TimeoutError, json.JSONDecodeError) as e:
            last_err = e
            wait = min(2 ** attempt * 2, 30)
            print(f"  [!] Overpass error on {mirror} (attempt {attempt + 1}/{max_retries}): {e}. Waiting {wait}s...", file=sys.stderr)
            time.sleep(wait)
    raise RuntimeError(f"All Overpass mirrors failed: {last_err}")


def extract_poly_and_center(el: dict):
    etype = el.get("type")
    if etype == "node":
        return [], round_coord(el["lat"]), round_coord(el["lon"])
    if etype == "way":
        geom = el.get("geometry", [])
        poly = [[round_coord(pt["lat"]), round_coord(pt["lon"])] for pt in geom]
        if poly:
            lat = round_coord(sum(p[0] for p in poly) / len(poly))
            lon = round_coord(sum(p[1] for p in poly) / len(poly))
            return poly, lat, lon
    if etype == "relation":
        center = el.get("center", {})
        members = el.get("members", [])
        outer = [m.get("geometry", []) for m in members if m.get("role") in ("outer", "") and m.get("geometry")]
        poly = [[round_coord(pt["lat"]), round_coord(pt["lon"])] for pt in outer[0]] if outer else []
        lat = round_coord(center.get("lat", poly[0][0] if poly else 0.0))
        lon = round_coord(center.get("lon", poly[0][1] if poly else 0.0))
        return poly, lat, lon
    return [], 0.0, 0.0


def main():
    os.makedirs(LOCATIES_DIR, exist_ok=True)
    print("Ophalen van Nederlandse scoutinglocaties via Overpass API...")
    queries = [
        """
        [out:json][timeout:60];
        area["ISO3166-1"="NL"][admin_level=2]->.nl;
        (
          nwr["club"="scout"](area.nl);
          nwr["tourism"="camp_site"]["scout"="yes"](area.nl);
        );
        out center geom;
        """,
        """
        [out:json][timeout:60];
        area["ISO3166-1"="NL"][admin_level=2]->.nl;
        (
          nwr["tourism"="camp_site"]["name"~"Scouting|Labelterrein|Gilwell|Naaldenveld|Buitenzorg|Zeewolde",i](area.nl);
          nwr["club"="sailing"]["name"~"Scouting|Zeeverkenners|Waterscouting",i](area.nl);
          nwr["leisure"="marina"]["name"~"Scouting|Zeeverkenners|Waterscouting",i](area.nl);
        );
        out center geom;
        """,
    ]
    elements = []
    for idx, q in enumerate(queries, 1):
        print(f"  Deelquery {idx}/{len(queries)}...")
        try:
            res = overpass_query(q, timeout=60)
            elements.extend(res.get("elements", []))
        except Exception as e:
            print(f"  [!] Deelquery {idx} overgeslagen na fout: {e}", file=sys.stderr)
            if idx == 1:
                raise
    print(f"Gevonden ruwe elementen: {len(elements)}")

    sites_by_slug = {}
    for el in elements:
        tags = el.get("tags", {})
        name = (tags.get("name") or tags.get("operator") or "").strip()
        if not name:
            continue
        poly, lat, lon = extract_poly_and_center(el)
        if not lat or not lon:
            continue

        slug = slugify(name)
        if slug in sites_by_slug and len(poly) <= len(sites_by_slug[slug]["poly"]):
            continue

        plaats = (tags.get("addr:city") or "").strip()
        street = (tags.get("addr:street") or "").strip()
        hnr = (tags.get("addr:housenumber") or "").strip()
        desc = (tags.get("description") or "").strip()
        opening_hours = (tags.get("opening_hours") or "").strip()
        phone = (tags.get("phone") or tags.get("contact:phone") or "").strip()
        email = (tags.get("email") or tags.get("contact:email") or "").strip()
        website = (tags.get("website") or tags.get("contact:website") or "").strip()
        if website and not website.startswith(("http://", "https://")):
            website = "https://" + website

        sites_by_slug[slug] = {
            "id": f"{el['type'][0]}{el['id']}",
            "name": name,
            "slug": slug,
            "plaats": plaats,
            "street": street,
            "housenumber": hnr,
            "description": desc,
            "opening_hours": opening_hours,
            "phone": phone,
            "email": email,
            "website": website,
            "lat": lat,
            "lon": lon,
            "poly": poly,
        }

    index_items = []
    for site in sorted(sites_by_slug.values(), key=lambda s: s["name"]):
        b = {
            "id": site["id"],
            "name": site["name"],
            "ref": "",
            "housenumber": site["housenumber"],
            "street": site["street"],
            "description": site["description"],
            "opening_hours": site["opening_hours"],
            "phone": site["phone"],
            "email": site["email"],
            "website": site["website"],
            "lat": site["lat"],
            "lon": site["lon"],
            "poly": site["poly"],
        }
        loc_data = {
            "name": site["name"],
            "slug": site["slug"],
            "plaats": site["plaats"],
            "type": "scouting",
            "opening_hours": site["opening_hours"],
            "phone": site["phone"],
            "email": site["email"],
            "website": site["website"],
            "poly": site["poly"],
            "gates": [],
            "buildings": [b],
            "roads": {"nodes": [], "edges": []},
        }
        with open(os.path.join(LOCATIES_DIR, f"{site['slug']}.json"), "w", encoding="utf-8") as f:
            json.dump(loc_data, f, separators=(",", ":"), ensure_ascii=False)

        index_items.append({
            "id": site["id"],
            "kazerne": site["name"],
            "slug": site["slug"],
            "plaats": site["plaats"],
            "gebouw_naam": site["name"],
            "ref": "",
            "huisnummer": site["housenumber"],
            "lat": site["lat"],
            "lon": site["lon"],
        })

    index_data = {
        "updated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "total_sites": len(index_items),
        "total_buildings": len(index_items),
        "items": index_items,
    }
    with open(INDEX_FILE, "w", encoding="utf-8") as f:
        json.dump(index_data, f, separators=(",", ":"), ensure_ascii=False)

    print(f"Klaar! {len(index_items)} scoutinglocaties opgeslagen in {OUTPUT_DIR}.")


if __name__ == "__main__":
    main()
