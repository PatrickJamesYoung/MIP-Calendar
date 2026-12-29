"""Only public feed metadata, dates and opaque classification keys are cached."""
import json
import os
from datetime import datetime
from pathlib import Path
from dc_timezone import ET

ROOT = Path(os.environ.get("INGEST_CACHE", ".ingest-cache"))


def today():
    return datetime.now(ET).date()


def load(name):
    try:
        return json.loads((ROOT / f"{name}.json").read_text())
    except (OSError, ValueError):
        return {}


def save(name, data):
    ROOT.mkdir(exist_ok=True, parents=True)
    (ROOT / f"{name}.json").write_text(json.dumps(data))
