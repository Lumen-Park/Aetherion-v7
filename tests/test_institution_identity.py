import asyncio

import pytest
from fastapi.testclient import TestClient
from test_live_workspace import client

from institution.registry import CATALOG, run_specialist, select


def test_catalog_and_routing():
    assert len(CATALOG) == 74
    assert len({a.college for a in CATALOG.values()}) == 14
    assert "PhysicistAgent" in [a.id for a in select("physics")]
    assert len(select("physics chemistry biology")) <= 3


def test_public_catalog_shape():
    from api.routers.institution import _public_agent

    item = _public_agent(CATALOG["PhysicistAgent"])
    assert item["id"] == "PhysicistAgent"
    assert item["college"] == "Natural Sciences"
    assert item["version"] == "1.0.0"
    assert item["advisory_only"] is True


@pytest.mark.parametrize("agent_id", list(CATALOG))
def test_every_specialist_uses_its_own_prompt(agent_id):
    async def provider(messages):
        assert messages[0]["content"].startswith(
            CATALOG[agent_id].system_prompt
        )
        yield "Advisory result"

    assert (
        asyncio.run(
            run_specialist(
                agent_id, [{"role": "user", "content": "Review"}], provider
            )
        )
        == "Advisory result"
    )
