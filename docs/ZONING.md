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
| Kelowna | Zoning Bylaw 12375 | none | none yet |

Another 19 cities have links to their official zoning map or by-law: see [data/zoning/sources.json](../data/zoning/sources.json).

## For software

`GET /api/zoning?place=AB-edmonton&lat=53.5461&lon=-113.4938` returns the zone and every fact found, each with its source:

- `facts.<name>.value`, and `facts.<name>.from` with the publisher, link, the date the city last changed the data (when it says) and when it was read.
- `missing`: the facts no source gave.
- `layers`: what each city map answered, including every field it holds for the point.

Place ids are the ones in [data/municipalities.json](../data/municipalities.json). `GET /api/geocode?q=...` returns address suggestions. Both answers are cached for a day.

## Adding a city

Add the city to `data/zoning/sources.json`: its official map and by-law links, and for each open map layer its address, type (`arcgis` or `ods`) and which fields hold the zone and the numbers. Add a file in `data/zoning/zones/` for the rules of its common zones, with the section and the date you read it.
