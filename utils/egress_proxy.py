"""
Egress Proxy – Sidecar forward proxy with domain/IP allow‑list enforcement.
Runs in a Docker container and exposes an HTTP proxy for the sandbox.
"""

import json
import os
import subprocess
import tempfile
import time
import uuid
from typing import List, Optional


class EgressController:
    """
    Manages an egress proxy sidecar that enforces network allow‑lists.
    """

    def __init__(
        self,
        allowed_domains: Optional[List[str]] = None,
        allowed_cidrs: Optional[List[str]] = None,
    ):
        self.allowed_domains = allowed_domains or []
        self.allowed_cidrs = allowed_cidrs or []
        self.proxy_container_name = None
        self.network_name = None

    def _generate_squid_config(self) -> str:
        """
        Generate a Squid configuration with the specified allow‑lists.
        """
        config_lines = [
            "http_port 3128",
            "acl allowed_domains dstdomain .localhost",
            "acl allowed_ips dst 127.0.0.1",
            "cache deny all",
        ]

        # Add domain allow‑list
        for domain in self.allowed_domains:
            # the leading dot means "this domain and its subdomains"
            config_lines.append(
                f"acl allowed_domains dstdomain .{domain.lstrip('.')}"
            )

        # Add CIDR allow‑list
        for cidr in self.allowed_cidrs:
            config_lines.append(f"acl allowed_ips dst {cidr}")

        # Default deny and allow rules
        config_lines.extend(
            [
                "http_access allow allowed_domains",
                "http_access allow allowed_ips",
                "http_access deny all",
            ]
        )

        return "\n".join(config_lines)

    def start_proxy(self) -> str:
        """
        Start a Squid proxy container with the configured allow‑lists.
        Returns the proxy IP on the sandbox's private network.
        """
        config_content = self._generate_squid_config()

        with tempfile.NamedTemporaryFile(
            mode="w", suffix=".conf", delete=False
        ) as f:
            f.write(config_content)
            config_path = f.name
        os.chmod(config_path, 0o644)

        run_id = uuid.uuid4().hex[:12]
        self.proxy_container_name = f"aetherion-egress-{run_id}"
        self.network_name = f"aetherion-sandbox-{run_id}"

        cmd = [
            "docker",
            "run",
            "-d",
            "--rm",
            "--name",
            self.proxy_container_name,
            "-v",
            f"{config_path}:/etc/squid/squid.conf:ro",
            "--network",
            "bridge",  # the proxy itself can reach the internet
            "sameersbn/squid:3.5.27-2",
        ]

        # --internal = no route to the internet. Only the proxy is on both
        # networks, so sandboxed code can't just skip it.
        for command in (
            ["docker", "network", "create", "--internal", self.network_name],
            cmd,
            [
                "docker",
                "network",
                "connect",
                self.network_name,
                self.proxy_container_name,
            ],
        ):
            subprocess.run(command, check=True, capture_output=True)
        # Give Squid a moment to start
        time.sleep(2)

        # Get the container's IP address on the bridge network
        inspect_cmd = [
            "docker",
            "inspect",
            "-f",
            '{{(index .NetworkSettings.Networks "%s").IPAddress}}'
            % self.network_name,
            self.proxy_container_name,
        ]
        result = subprocess.run(
            inspect_cmd, capture_output=True, text=True, check=True
        )
        proxy_ip = result.stdout.strip()

        # Clean up temp file
        os.unlink(config_path)

        return proxy_ip

    def stop_proxy(self):
        """Stop and remove the proxy container."""
        if self.proxy_container_name:
            subprocess.run(
                ["docker", "stop", self.proxy_container_name],
                capture_output=True,
            )
            self.proxy_container_name = None
        if self.network_name:
            subprocess.run(
                ["docker", "network", "rm", self.network_name],
                capture_output=True,
            )
            self.network_name = None
