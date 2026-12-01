"""Build the bundled Saudi Exchange history from the pinned Kaggle v5 download."""

import argparse
import csv
import hashlib
import io
import json
import math
import zipfile
from datetime import date
from pathlib import Path

ARCHIVE_SHA256 = "997858bd381288959c4995651f8f433c375e525f295eb6521ad79c1205e76463"
DATASET = "https://www.kaggle.com/datasets/salwaalzahrani/saudi-stock-exchange-tadawul"
SYMBOLS = ("1010", "1120", "1150", "1180", "1211", "2010", "2050", "2080", "2222",
           "2280", "2380", "4001", "4002", "4190", "4200", "5110", "7010", "7030")


def write_json(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")


def build(source, output):
    digest = hashlib.sha256()
    with source.open("rb") as file:
        for chunk in iter(lambda: file.read(1024 * 1024), b""):
            digest.update(chunk)
    if digest.hexdigest() != ARCHIVE_SHA256:
        raise ValueError("Expected the pinned Saudi Stock Exchange Kaggle v5 archive.")

    prices = {symbol: {} for symbol in SYMBOLS}
    skipped = {symbol: set() for symbol in SYMBOLS}
    with zipfile.ZipFile(source) as archive:
        for filename in ("Tadawul_stcks.csv", "Tadawul_stcks_23_4.csv"):
            with io.TextIOWrapper(archive.open(filename), encoding="utf-8-sig") as file:
                for row in csv.DictReader(file):
                    symbol = row["symbol"]
                    if symbol not in prices or row["date"] < "2010-01-01":
                        continue
                    day = date.fromisoformat(row["date"]).isoformat()
                    close, volume = float(row["close"]), float(row["volume_traded "])
                    if not math.isfinite(close) or close <= 0 or not math.isfinite(volume) or volume < 0:
                        skipped[symbol].add(day)
                        continue
                    previous = prices[symbol].get(day)
                    if previous and previous[:2] != (close, volume):
                        raise ValueError(f"Conflicting price for {symbol} on {day}.")
                    prices[symbol][day] = (close, volume, row["name"].strip(), row["sectoer"].strip())

    output.mkdir(parents=True, exist_ok=True)
    catalog = {"source": DATASET, "version": 5, "license": "CC0 1.0 (as published)",
               "adjustment": "Unspecified", "instruments": []}
    for symbol in SYMBOLS:
        days = sorted(prices[symbol])
        rows = [[day, prices[symbol][day][0], int(prices[symbol][day][1])] for day in days]
        name, sector = prices[symbol][days[-1]][2:]
        catalog["instruments"].append({"symbol": symbol, "name": name, "sector": sector,
                                       "first": days[0], "last": days[-1], "count": len(days),
                                       "excluded": len(skipped[symbol] - prices[symbol].keys())})
        write_json(output / f"sa-{symbol}.json", rows)
    write_json(output / "catalog.json", catalog)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    args = parser.parse_args()
    build(args.archive, Path(__file__).resolve().parents[1] / "public" / "market-history")
