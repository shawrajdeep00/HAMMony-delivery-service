# Hamm address index

The lookup file contains 43,307 distinct building addresses across 1,708 streets and all eight Hamm delivery postcodes. It was generated on 28 December 2026 from the [GeoBasis NRW INSPIRE address service](https://www.wfs.nrw.de/geobasis/wfs_nw_inspire-adressen_gebref?SERVICE=WFS&REQUEST=GetCapabilities) for municipality 05915000. Its source records report a version timestamp of 10 December 2026 at 23:00 UTC. The service lists [Datenlizenz Deutschland – Zero 2.0](https://www.govdata.de/dl-de/zero-2-0) in its capabilities. The building data requires no attribution. Map tiles remain subject to their own attribution requirements.

## Format and limits

The UTF-8 JSON object maps postcode → official street name → house number → [latitude, longitude] in WGS84. Use the postcode and number as strings. House numbers have an optional lowercase letter with no spaces. Coordinates are rounded to six decimal places. They represent locations in the cadastral dataset and may differ from doorways or entrances. No names of occupants or parcel details are included.

## Address lookup

The browser sends the street and house number, postcode and city to HAMMony through an authenticated same-origin `POST /geocode` request. It sends these fields for the Hamm recipient and, when requested, the local pickup address. A sender using a carrier drop-off may be elsewhere in Germany. The browser does not send address text to an external geocoder. It loads the relevant map tiles from OpenStreetMap.

On the server, `geocode.mjs` reads `dist/data/hamm.json` through the static asset binding and caches a successful index in the current Worker isolate. The development server and tests load the same JSON into `env.HAMM_DATA`. A unique exact match returns a canonical address and coordinates. Common German spelling and formatting variants are accepted. Suggestions for similar addresses require selection before the service accepts them. When saving a shipment, the API resolves addresses again and ignores client-supplied coordinates.

The source returned 43,308 address features. One record with postcode 59199 lies outside the eight supported postcodes. It was excluded. There were no duplicate keys with different coordinates. The service can return more street references than distinct streets when duplicate features use links. Check addresses against their exact postcode because some streets extend across postcode boundaries. Make no delivery guarantees for addresses missing from the index. A new building or renamed street can require a refresh.

## Refreshing the snapshot

Copy `fetch-hamm.ps1` and `compile-hamm.py` into an empty working directory outside the public files. The temporary XML downloads require about 130 MB of space. Use PowerShell 7 and Python 3.10 or later. No extra packages or API keys are needed. From the working directory run

```powershell
./fetch-hamm.ps1
python compile-hamm.py
Get-FileHash addresses.json
```

The downloader selects Hamm through its official municipal ID, requests WGS84 coordinates and checks the address count against the service. The compiler joins official street IDs, house numbers and postcodes. It validates counts and coordinate bounds and stops on new anomalies requiring review. Inspect the printed coverage, source dates, suffixes and skipped entries before copying the generated `addresses.json` to `dist/data/hamm.json` in the project. Keep the temporary XML files outside the public build.

From the project directory, run `node checks/geocode.mjs` and `node test.mjs`. Inspect any changes to the example addresses or coordinates against the official dataset before updating the tests. Restart the preview, rebuild and deploy the refreshed asset together with the lookup code.

The 28 December snapshot is 1,145,501 bytes or approximately 355 kB gzipped. Its SHA-256 digest is `0D952DB9DBA3FC069028166D9CB1690550396C561D0EA79F201B14BB2E74A51C`. New source revisions will produce different digests.
