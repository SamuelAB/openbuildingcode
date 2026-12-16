# Zoning from an address

Type an address on [Find your code](../find.html) or [Check a house](../check.html) and the site shows the zone at that spot, with the height limit, setbacks, lot coverage and allowed buildings where the city publishes them. Each value names its source and date. Anything we couldn't find is listed as missing, never guessed.

## How it works

1. **Address to a point.** The Government of Canada's free [geolocation service](https://geogratis.gc.ca/site/eng/geoloc) (Natural Resources Canada, Open Government Licence) turns the address into a latitude and longitude.
2. **Point to a town.** The address's town is matched to our list of 1,494 Canadian cities and towns.
3. **Point to a zone.** For cities that publish their zoning map as open data, the site asks the city's own map which zone covers the point, at the moment you ask. Some maps also carry the height limit or floor area for that spot.
4. **Zone to rules.** For zones whose by-law text we have read, we add the setbacks, height, coverage and allowed uses, each with the section number and the date we read it.

## Cities connected

| City | Zone from the city's map | Numbers on the map | Rules we have read |
|---|---|---|---|
| Toronto | Zoning By-law 569-2013 | height and storeys (height overlay), floor area, lot coverage, lot frontage and area; link to the zone's section | none yet |
| Ottawa | Zoning By-law 2026-50 | link to each zone's rules | none yet |
| Calgary | Land Use Bylaw 1P2007 | height, floor area and homes per hectare where the district sets them | none yet |
| Edmonton | Zoning Bylaw 20001 | height and floor area written in the zone label; link to each zone's rules | RS, RSF, RSM residential zones |
| Vancouver | Zoning and Development By-law | none | R1-1 Residential Inclusive |
| Regina | The Regina Zoning Bylaw, 2019 | none | none yet |

Another 20 cities have links to their official zoning map or by-law: see [data/zoning/sources.json](../data/zoning/sources.json).

### Montréal: the zone is typed

Montréal publishes no zoning data: each of its 19 boroughs has its own zoning or urbanism by-law, and the City's map ([Spectrum](https://spectrum.montreal.ca/)) shows the zone number at an address without offering it as data. So for Montréal the zoning card asks for the borough and the zone number. It then gives the borough's by-law, links the zone sheet where the borough publishes one per zone (Le Plateau-Mont-Royal, Mercier–Hochelaga-Maisonneuve), and fills in the rules we have read for that zone. The table is [data/zoning/zones/QC-montreal.json](../data/zoning/zones/QC-montreal.json): each borough's by-law, where its zone rules are, the housing categories (H.1 is one home, H.4 is 4 to 8 homes, so a zone sheet's "H.2-4" allows 2 to 8), and the zones read so far (Plateau 0390 and 0443).

To add a zone: copy an entry under `zones`, keyed `borough:zone`, with the numbers from its sheet and the date you read it. `node tools/test_zoning.js` checks that the home counts match the housing categories.

## Zoning rules

[data/code/zoning.json](../data/code/zoning.json) checks a model against its zone: homes allowed, storeys, height, lot coverage and setbacks. It holds no numbers of its own: every limit comes from the model's OpenBEP project parameters (`OB_Zoning_StoreysMax`, `OB_Zoning_HeightMax`, `OB_Zoning_DwellingUnitsMax`...), which [Start a project](../project.html) fills from the zone. Setbacks need lot lines, which models rarely carry, so they go to the site plan check instead of blocking the decision.

## For software

`GET /api/zoning?place=AB-edmonton&lat=53.5461&lon=-113.4938` (for Montréal add `&borough=plateau&zone=0390`; without them the answer is `status: "pick-zone"` with the list of boroughs) returns the zone and every fact found, each with its source:

- `facts.<name>.value`, and `facts.<name>.from` with the publisher, link, the date the city last changed the data (when it says) and when it was read.
- `missing`: the facts no source gave.
- `layers`: what each city map answered, including every field it holds for the point.

Place ids are the ones in [data/municipalities.json](../data/municipalities.json). `GET /api/geocode?q=...` returns address suggestions. Both answers are cached for a day.

## Nearest fire station

The same address also gives the nearest fire station and the driving time to it. Small buildings and houses (9.10.14.3 and 9.10.15.3) and large buildings (3.2.3.1) must count only half the distance to the property line when the fire department can't arrive within 10 minutes on at least 9 calls in 10, unless the building is sprinklered.

- Stations come from OpenStreetMap (every place tagged as a fire station within 30 km, widening to 200 km), under the Open Database Licence.
- When no OpenStreetMap server answers, our copy of 1,651 Canadian fire stations from Overture Maps (Community Data License Agreement Permissive 2.0, built by tools/build_fire_stations.py) is used instead. It misses some stations, and the answer says so.
- Road distance and driving time come from OSRM, routing on OpenStreetMap roads at road speeds. Traffic, lights and sirens are not counted.
- The time from the call to arrival adds about 1.1 minutes to take the call and 1.3 minutes for a full-time crew to get rolling (the targets in NFPA 1710, the United States standard for career fire departments). Volunteer crews first drive to the station, which adds several minutes.
- More than 10 minutes of driving: the rule applies. More than 10 minutes with the call and turnout added: it probably applies. Otherwise the department's own response records for the area decide it.

`GET /api/fire?lat=45.4215&lon=-75.6972` returns the six nearest stations with straight-line distance, road distance, minutes, and the verdict.

## Adding a city

Add the city to `data/zoning/sources.json`: its official map and by-law links, and for each open map layer its address, type (`arcgis` or `ods`) and which fields hold the zone and the numbers. Add a file in `data/zoning/zones/` for the rules of its common zones, with the section and the date you read it.
