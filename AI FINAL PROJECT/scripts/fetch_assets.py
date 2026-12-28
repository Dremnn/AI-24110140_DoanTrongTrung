"""
Download verified CC0 / CC-BY / MIT photorealistic assets for the 6x6 urban street prototype
into d:\\UTE\\AI\\AI FINAL PROJECT\\web3d\\assets\\ and web3d\\vendor\\.

Idempotent: skips files that already exist and are non-empty.
Run:
    python "AI FINAL PROJECT/scripts/fetch_assets.py"
"""
from __future__ import annotations

import concurrent.futures
import io
import json
import sys
import urllib.request
import zipfile
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
WEB_DIR = BASE_DIR / "web3d"
ASSETS_DIR = WEB_DIR / "assets"
VENDOR_DIR = WEB_DIR / "vendor"

UA = {"User-Agent": "EcoBot3D-AssetFetcher/1.0"}

POLYHAVEN_HDRI = ("kloofendal_48d_partly_cloudy_puresky", "2k", ASSETS_DIR / "hdri" / "daytime_sky_2k.hdr")

POLYHAVEN_TEXTURES = {
    "asphalt_patch": "asphalt_04",
    "concrete_curb": "brushed_concrete",
    "roof_tiles": "clay_roof_tiles_02",
    "ground_context": "aerial_grass_rock",
}

AMBIENTCG_TEXTURES = {
    "asphalt_cracked": "https://ambientcg.com/get?file=Asphalt031_1K-JPG.zip",
    "sidewalk_paving": "https://ambientcg.com/get?file=PavingStones146_1K-JPG.zip",
    "sign_01": "https://ambientcg.com/get?file=Sign031A_1K-JPG.zip",
    "sign_02": "https://ambientcg.com/get?file=Sign032A_1K-JPG.zip",
}

POLYHAVEN_MODELS = [
    "modular_urban_apartments_facade",
    "modular_factory_facade",
    "rollershutter_door",
    "modular_fire_escape",
    "exterior_aircon_unit",
    "modular_electricity_poles",
    "street_lamp_01",
    "water_manhole_cover",
    "metal_trash_can",
    "trashbag",
    "fire_hydrant",
    "utility_box_01",
    "concrete_road_barrier",
    "modular_street_seating",
    "standing_chalkboard_01",
    "covered_car",
    "shrub_02",
]

CAR_GLBS = {
    "honda-fit.glb": "https://raw.githubusercontent.com/pedrosoandre/carros/main/assets/honda-fit.glb",
    "toyota-yaris.glb": "https://raw.githubusercontent.com/pedrosoandre/carros/main/assets/toyota-yaris.glb",
    "toyota-prius.glb": "https://raw.githubusercontent.com/pedrosoandre/carros/main/assets/toyota-prius.glb",
}

ENTITY_GLBS = {
    "sidewalk-delivery-robot.glb": "https://cdn.mint.gg/owned-artifacts/fd5e4b6b833dba1ce4aca583455f4c455258edbb60535f43ee0b0cc0d5a55099",
    "green-metal-dumpster.glb": "https://cdn.mint.gg/owned-artifacts/ff1b25abc37cfe440878de4a4a06695f2f9c311c59664eb63d0ebc66a59f9b96",
    "walking-pedestrian-man.glb": "https://cdn.mint.gg/owned-artifacts/2c43441b5f006e9135f6d543a525de9a526974ab46730abe3f29d250473092ed",
    "walking-pedestrian-woman.glb": "https://cdn.mint.gg/owned-artifacts/a3feb85281c00c422ec063e03556708ad5c68b558be514005316b6f8568d4cff",
}

EZ_TREE_URL = "https://cdn.jsdelivr.net/npm/@dgreenheck/ez-tree@1.1.0/build/ez-tree.es.js"


def fetch_bytes(url: str, retries: int = 3, timeout: int = 60) -> bytes:
    last_err = None
    for attempt in range(1, retries + 1):
        try:
            req = urllib.request.Request(url, headers=UA)
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.read()
        except Exception as exc:
            last_err = exc
            if attempt == retries:
                raise
    raise RuntimeError(f"Failed to download {url}: {last_err}")


def download_file(url: str, dest: Path) -> str:
    if dest.exists() and dest.stat().st_size > 0:
        return f"SKIP {dest.relative_to(WEB_DIR)}"
    dest.parent.mkdir(parents=True, exist_ok=True)
    data = fetch_bytes(url)
    dest.write_bytes(data)
    return f"OK   {dest.relative_to(WEB_DIR)} ({len(data)/1024:.1f} KB)"


def fetch_json(url: str) -> dict:
    return json.loads(fetch_bytes(url, timeout=30).decode("utf-8"))


def fetch_polyhaven_hdri() -> list[str]:
    aid, res, dest = POLYHAVEN_HDRI
    if dest.exists() and dest.stat().st_size > 0:
        return [f"SKIP {dest.relative_to(WEB_DIR)}"]
    files = fetch_json(f"https://api.polyhaven.com/files/{aid}")
    url = files["hdri"][res]["hdr"]["url"]
    return [download_file(url, dest)]


def fetch_polyhaven_texture(folder_name: str, aid: str) -> list[str]:
    out_dir = ASSETS_DIR / "textures" / folder_name
    out_dir.mkdir(parents=True, exist_ok=True)
    files = fetch_json(f"https://api.polyhaven.com/files/{aid}")
    results: list[str] = []
    map_names = {"Diffuse": "color.jpg", "nor_gl": "normal.jpg", "Rough": "roughness.jpg"}
    for key, out_name in map_names.items():
        if key not in files:
            continue
        entry = files[key].get("1k", {})
        fmt = entry.get("jpg") or entry.get("png")
        if not fmt:
            continue
        ext = ".jpg" if "jpg" in entry else ".png"
        target = out_dir / (Path(out_name).stem + ext)
        results.append(download_file(fmt["url"], target))
    return results


def fetch_ambientcg_texture(folder_name: str, url: str) -> list[str]:
    out_dir = ASSETS_DIR / "textures" / folder_name
    if (out_dir / "color.jpg").exists() and (out_dir / "normal.jpg").exists():
        return [f"SKIP textures/{folder_name}/*"]
    out_dir.mkdir(parents=True, exist_ok=True)
    raw_zip = fetch_bytes(url, timeout=90)
    saved: list[str] = []
    with zipfile.ZipFile(io.BytesIO(raw_zip)) as zf:
        for name in zf.namelist():
            low = name.lower()
            out_name = None
            if low.endswith("_color.jpg"):
                out_name = "color.jpg"
            elif low.endswith("_normalgl.jpg"):
                out_name = "normal.jpg"
            elif low.endswith("_roughness.jpg"):
                out_name = "roughness.jpg"
            elif low.endswith("_opacity.jpg"):
                out_name = "opacity.jpg"
            elif low.endswith("_metalness.jpg"):
                out_name = "metalness.jpg"
            if out_name:
                target = out_dir / out_name
                data = zf.read(name)
                target.write_bytes(data)
                saved.append(f"OK   {target.relative_to(WEB_DIR)} ({len(data)/1024:.1f} KB)")
    if not saved:
        raise RuntimeError(f"No JPG maps found in {url}")
    return saved


def fetch_polyhaven_model(aid: str) -> list[str]:
    out_dir = ASSETS_DIR / "models" / "polyhaven" / aid
    main_gltf = out_dir / f"{aid}_1k.gltf"
    files = fetch_json(f"https://api.polyhaven.com/files/{aid}")
    gltf_entry = files["gltf"]["1k"]["gltf"]
    tasks: list[tuple[str, Path]] = [(gltf_entry["url"], main_gltf)]
    for rel_path, meta in gltf_entry.get("include", {}).items():
        tasks.append((meta["url"], out_dir / rel_path))

    results: list[str] = []
    for url, dest in tasks:
        results.append(download_file(url, dest))
    return results


def main() -> None:
    failures: list[str] = []
    print("=== Fetching EZ-Tree ESM & HDRI ===")
    for fn in [
        lambda: [download_file(EZ_TREE_URL, VENDOR_DIR / "ez-tree.es.js")],
        fetch_polyhaven_hdri,
    ]:
        try:
            for line in fn():
                print(" ", line)
        except Exception as exc:
            msg = f"FAIL: {exc}"
            print(" ", msg)
            failures.append(msg)

    print("\n=== Fetching PBR Textures (ambientCG & Poly Haven) ===")
    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
        futs = {}
        for folder, url in AMBIENTCG_TEXTURES.items():
            futs[pool.submit(fetch_ambientcg_texture, folder, url)] = f"ambientCG:{folder}"
        for folder, aid in POLYHAVEN_TEXTURES.items():
            futs[pool.submit(fetch_polyhaven_texture, folder, aid)] = f"polyhaven:{aid}"
        for fut, label in futs.items():
            try:
                for line in fut.result():
                    print(" ", line)
            except Exception as exc:
                msg = f"FAIL {label}: {exc}"
                print(" ", msg)
                failures.append(msg)

    print("\n=== Fetching Cars & Entities GLBs ===")
    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
        futs = {}
        for fname, url in CAR_GLBS.items():
            futs[pool.submit(download_file, url, ASSETS_DIR / "models" / "cars" / fname)] = fname
        for fname, url in ENTITY_GLBS.items():
            futs[pool.submit(download_file, url, ASSETS_DIR / "models" / "entities" / fname)] = fname
        for fut, label in futs.items():
            try:
                print(" ", fut.result())
            except Exception as exc:
                msg = f"FAIL {label}: {exc}"
                print(" ", msg)
                failures.append(msg)

    print("\n=== Fetching Poly Haven 1k glTF Models ===")
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        futs = {pool.submit(fetch_polyhaven_model, aid): aid for aid in POLYHAVEN_MODELS}
        for fut, aid in futs.items():
            try:
                lines = fut.result()
                ok_count = sum(1 for ln in lines if ln.startswith("OK"))
                skip_count = sum(1 for ln in lines if ln.startswith("SKIP"))
                print(f"  {aid:34s} | ok={ok_count:2d} skip={skip_count:2d}")
            except Exception as exc:
                msg = f"FAIL model {aid}: {exc}"
                print(" ", msg)
                failures.append(msg)

    if failures:
        print(f"\nCompleted with {len(failures)} error(s):")
        for f in failures:
            print(" -", f)
        sys.exit(1)
    print("\nALL ASSETS DOWNLOADED SUCCESSFULLY.")


if __name__ == "__main__":
    main()
