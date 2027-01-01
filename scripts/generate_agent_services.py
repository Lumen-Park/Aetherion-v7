#!/usr/bin/env python3
"""
Makes a compose file where every agent is its own container.

    python scripts/generate_agent_services.py > docker-compose.agents.yml
    docker compose -f docker-compose.yml -f docker-compose.agents.yml up -d
"""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from agents.colleges.all_colleges import AGENT_REGISTRY

print("# Made by scripts/generate_agent_services.py, don't edit by hand")
print("services:")

for agent_name in sorted(AGENT_REGISTRY.keys()):
    service_name = agent_name.lower()
    print(f"  {service_name}:")
    print("    build:")
    print("      context: .")
    print("      dockerfile: agents/services/Dockerfile.agent")
    print(f"    container_name: aetherion-{service_name}")
    print("    environment:")
    print(f"      - AETHERION_AGENT={agent_name}")
    print("      - OLLAMA_HOST=http://ollama:11434")
    print("    restart: unless-stopped")
    print()
