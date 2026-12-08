"""Reprocess one archived RSS input using the configured VietNews database."""
import argparse

from backend.src.db.neon import NeonDBClient
from backend.src.etl.bronze import BronzeStore


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("snapshot_id")
    identifier = parser.parse_args().snapshot_id
    print("New articles:", BronzeStore(NeonDBClient()).replay_feed(identifier))
