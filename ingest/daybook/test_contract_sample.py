"""Guards the committed Python -> TypeScript contract sample.

See contract_sample.py for what this protects against.
"""

from __future__ import annotations

import os
import sys
from pathlib import Path

for _k, _v in {
    "RUN_ID": "00000000-0000-0000-0000-000000000000",
    "INGEST_API_BASE": "https://example.invalid",
    "DAYBOOK_BEARER_TOKEN": "test-token",
    "PUBLICATION_DATE": "2026-12-28",
    "EDITION": "daybook",
}.items():
    os.environ.setdefault(_k, _v)

sys.path.insert(0, str(Path(__file__).parent))

import contract_sample  # noqa: E402


def test_committed_sample_matches_what_the_parsers_emit():
    expected = contract_sample.dumps(contract_sample.build_sample())
    committed = contract_sample.SAMPLE_PATH.read_text(encoding="utf-8")
    assert committed == expected, (
        "Parser output changed. Regenerate tests/fixtures/daybook-source-payloads.json "
        "(see contract_sample.py), then run `npm test` to confirm the TypeScript "
        "side still accepts every item."
    )


def test_every_source_in_the_sample_has_items():
    sample = contract_sample.build_sample()
    assert set(sample) == set(contract_sample.fds.FETCHERS)
    for key, payload in sample.items():
        assert payload["items"], f"{key} sample is empty, so it would prove nothing"
