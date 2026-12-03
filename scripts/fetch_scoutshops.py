#!/usr/bin/env python3
"""
Fetch all physical ScoutShop stores (and Scouting Nederland Zeewolde)
including opening hours from https://www.scoutshop.nl/winkels
and merge them into data/index.json and data/locaties/*.json.
"""

import html
import json
import os
import re
import urllib.request
from datetime import datetime, timezone

URL = "https://www.scoutshop.nl/winkels"
OUTPUT_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data")
LOCATIES_DIR = os.path.join(OUTPUT_DIR, "locaties")
INDEX_FILE = os.path.join(OUTPUT_DIR, "index.json")


def slugify(text: str) -> str:
    text = text.lower().strip()
    text = re.sub(r"[àáâãäå]", "a", text)
    text = re.sub(r"[èéêë]", "e", text)
    text = re.sub(r"[ìíîï]", "i", text)
    text = re.sub(r"[òóôõö]", "o", text)
    text = re.sub(r"[ùúûü]", "u", text)
    text = re.sub(r"[^a-z0-9]+", "-", text)
    return text.strip("-") or "scoutshop"


def strip_tags(raw: str) -> str:
    txt = re.sub(r"<br\s*/?>", "\n", raw, flags=re.I)
    txt = re.sub(r"<[^>]+>", " ", txt)
    txt = html.unescape(txt)
    lines = [re.sub(r"\s+", " ", line).strip() for line in txt.splitlines()]
    return "\n".join(line for line in lines if line and "Bekijk op Google Maps" not in line)


def main():
    os.makedirs(LOCATIES_DIR, exist_ok=True)
    req = urllib.request.Request(URL, headers={"User-Agent": "Mozilla/5.0 (ScoutingLocaties/1.0)"})
    with urllib.request.urlopen(req, timeout=30) as resp:
        page = resp.read().decode("utf-8", errors="replace")

    idx = page.find('[{"id":')
    if idx == -1:
        raise RuntimeError("Kon winkel-JSON niet vinden op scoutshop.nl/winkels")

    stores, _ = json.JSONDecoder().raw_decode(page[idx:])
    print(f"Gevonden ScoutShop-locaties: {len(stores)}")

    if os.path.exists(INDEX_FILE):
        with open(INDEX_FILE, "r", encoding="utf-8") as f:
            index_data = json.load(f)
    else:
        index_data = {"updated_at": "", "total_sites": 0, "total_buildings": 0, "items": []}

    existing_items = [it for it in index_data.get("items", []) if not str(it.get("id", "")).startswith("ss-")]

    for st in stores:
        name = (st.get("name") or "").strip()
        if not name:
            continue
        lat = round(float(str(st.get("lat", "0")).strip()), 5)
        lng = round(float(str(st.get("lng", "0")).strip()), 5)
        if not lat or not lng:
            continue

        slug = slugify(name)
        desc_html = st.get("description") or ""
        if isinstance(desc_html, dict):
            desc_html = desc_html.get("html", "")
        clean_desc = strip_tags(str(desc_html))

        # Probeer plaatsnaam uit adres/naam te halen
        plaats = ""
        m_city = re.search(r"\b\d{4}\s*[A-Z]{2}\s+([A-Za-zÀ-ÿ' -]+)", clean_desc)
        if m_city:
            plaats = m_city.group(1).strip()

        website = "https://www.scouting.nl" if "zeewolde" in slug else "https://www.scoutshop.nl/winkels"
        loc_id = f"ss-{st.get('id', slug)}"
        b = {
            "id": loc_id,
            "name": name,
            "ref": "",
            "housenumber": "",
            "street": "",
            "description": clean_desc,
            "opening_hours": clean_desc,
            "website": website,
            "lat": lat,
            "lon": lng,
            "poly": [],
        }
        loc_data = {
            "name": name,
            "slug": slug,
            "plaats": plaats,
            "type": "scoutshop",
            "opening_hours": clean_desc,
            "website": website,
            "poly": [],
            "gates": [],
            "buildings": [b],
            "roads": {"nodes": [], "edges": []},
        }
        with open(os.path.join(LOCATIES_DIR, f"{slug}.json"), "w", encoding="utf-8") as f:
            json.dump(loc_data, f, separators=(",", ":"), ensure_ascii=False)

        existing_items.append({
            "id": loc_id,
            "kazerne": name,
            "slug": slug,
            "plaats": plaats,
            "gebouw_naam": name,
            "ref": "",
            "huisnummer": "",
            "lat": lat,
            "lon": lng,
        })

    existing_items.sort(key=lambda x: x.get("gebouw_naam", ""))
    index_data["updated_at"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    index_data["total_sites"] = len(existing_items)
    index_data["total_buildings"] = len(existing_items)
    index_data["items"] = existing_items

    with open(INDEX_FILE, "w", encoding="utf-8") as f:
        json.dump(index_data, f, separators=(",", ":"), ensure_ascii=False)

    print(f"Klaar! Totaal nu {len(existing_items)} locaties in {INDEX_FILE}.")


if __name__ == "__main__":
    main()
