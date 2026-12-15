"""Records the five Pricing Oracle feeds on the MagicBlock ER at ~1 Hz.

    python3 sample_er.py [minutes] [file]   -> data/<file> (default er_samples.csv)

Stdlib only. Same decode as app/src/lib/prices.ts: 8-byte discriminator,
32-byte write authority, VerificationLevel (1 byte if Full, 2 if Partial),
then feed_id (32), price i64, conf u64, exponent i32, publish_time i64.
"""

import base64
import csv
import json
import struct
import sys
import time
import urllib.request
from pathlib import Path

ER_RPC = "https://devnet-as.magicblock.app/"
FEEDS = [
    "ENYwebBThHzmzwPLAQvCucUTsjyfBSZdD9ViXksS4jPu",  # SOL
    "71wtTRDY8Gxgw56bXFt2oc6qeAbTxzStdNiC425Z51sr",  # BTC
    "5vaYr1hpv8yrSpu8w3K95x22byYxUJCCNCSYJtqVWPvG",  # ETH
    "4WWpu2fva3uZjmZS95fezYFfoydmYi3PU7ApnqG9cYss",  # BONK
    "4vNPKfsD743Qixa993s4woso36m69H3uuqcnj6GMdH7x",  # PEPE
]
ASSETS = ["SOL", "BTC", "ETH", "BONK", "PEPE"]


def fetch():
    body = json.dumps({
        "jsonrpc": "2.0", "id": 1, "method": "getMultipleAccounts",
        "params": [FEEDS, {"encoding": "base64", "commitment": "confirmed"}],
    }).encode()
    req = urllib.request.Request(ER_RPC, body, {"content-type": "application/json"})
    with urllib.request.urlopen(req, timeout=5) as r:
        values = json.load(r)["result"]["value"]
    out = []
    for v in values:
        data = base64.b64decode(v["data"][0])
        msg = 40 + (2 if data[40] == 0 else 1)
        price = struct.unpack_from("<q", data, msg + 32)[0]
        publish = struct.unpack_from("<q", data, msg + 32 + 8 + 8 + 4)[0]
        out.append((price, publish))
    return out


def main():
    minutes = float(sys.argv[1]) if len(sys.argv) > 1 else 20
    name = sys.argv[2] if len(sys.argv) > 2 else "er_samples.csv"
    path = Path(__file__).parent / "data" / name
    end = time.time() + minutes * 60
    n = errors = 0
    with path.open("w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["t"] + [f"{a}_raw" for a in ASSETS] + [f"{a}_publish" for a in ASSETS])
        while time.time() < end:
            t = time.time()
            try:
                feeds = fetch()
                w.writerow([f"{t:.3f}"] + [p for p, _ in feeds] + [pt for _, pt in feeds])
                n += 1
                if n % 60 == 0:
                    f.flush()
            except Exception as e:  # keep sampling through transient RPC errors
                errors += 1
                print("error:", e, file=sys.stderr)
            time.sleep(max(0.0, 1.0 - (time.time() - t)))
    print(f"{n} samples, {errors} errors -> {path}")


if __name__ == "__main__":
    main()
