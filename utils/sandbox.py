"""
Hardened Sandbox – Execute untrusted code in a secure container.
Supports Docker (default), gVisor (runsc), and fine‑grained egress controls.
"""

import os
import subprocess
import tempfile
from typing import Dict, List, Optional

from utils.egress_proxy import EgressController


class SandboxExecutor:
    def __init__(
        self,
        image: str = "python:3.11-slim",
        timeout: int = 10,
        memory: str = "256m",
        cpus: float = 0.5,
        pids_limit: int = 50,
        network_mode: str = "none",  # "none", "allow_list", "host"
        allowed_domains: Optional[List[str]] = None,
        allowed_cidrs: Optional[List[str]] = None,
        read_only_root: bool = True,
        user_namespace: bool = True,
        runtime: str = "auto",  # "auto", "runc" or "runsc"
    ):
        self.image = image
        self.timeout = timeout
        self.memory = memory
        self.cpus = cpus
        self.pids_limit = pids_limit
        self.network_mode = network_mode
        self.allowed_domains = allowed_domains or []
        self.allowed_cidrs = allowed_cidrs or []
        self.read_only_root = read_only_root
        self.user_namespace = user_namespace
        self.runtime = runtime

        self._egress_controller = None
        self._proxy_ip = None

    @staticmethod
    def _docker_info(template: str) -> Optional[str]:
        """Ask the Docker daemon something. None means it isn't running."""
        try:
            result = subprocess.run(
                ["docker", "info", "--format", template],
                capture_output=True,
                text=True,
                timeout=5,
            )
        except (OSError, subprocess.TimeoutExpired):
            return None
        return result.stdout if result.returncode == 0 else None

    def available(self) -> bool:
        return self._docker_info("{{.ServerVersion}}") is not None

    def _pick_runtime(self) -> str:
        """gVisor when it's installed, otherwise normal (hardened) Docker."""
        if self.runtime != "auto":
            return self.runtime
        runtimes = self._docker_info("{{json .Runtimes}}") or ""
        return "runsc" if '"runsc"' in runtimes else "runc"

    def run(self, code: str, stdin_data: Optional[str] = None) -> Dict:
        """Execute Python code in a hardened disposable container."""
        with tempfile.NamedTemporaryFile(
            mode="w", suffix=".py", delete=False
        ) as f:
            f.write(code)
            temp_path = f.name
        # the container user has no special rights, so let it read the file
        os.chmod(temp_path, 0o644)
        runtime = self._pick_runtime()

        try:
            cmd = [
                "docker",
                "run",
                "--rm",
                "--runtime",
                runtime,
                "--memory",
                self.memory,
                "--memory-swap",
                self.memory,
                "--cpus",
                str(self.cpus),
                "--pids-limit",
                str(self.pids_limit),
                "--security-opt",
                "no-new-privileges:true",
                "--cap-drop",
                "ALL",
            ]

            # Network configuration
            if self.network_mode == "allow_list":
                # Start egress proxy sidecar
                self._egress_controller = EgressController(
                    allowed_domains=self.allowed_domains,
                    allowed_cidrs=self.allowed_cidrs,
                )
                self._proxy_ip = self._egress_controller.start_proxy()
                # This network has no internet, the proxy is the only way out
                cmd.extend(
                    ["--network", self._egress_controller.network_name]
                )
                cmd.extend(["-e", f"HTTP_PROXY=http://{self._proxy_ip}:3128"])
                cmd.extend(["-e", f"HTTPS_PROXY=http://{self._proxy_ip}:3128"])
            elif self.network_mode == "none":
                cmd.append("--network")
                cmd.append("none")
            elif self.network_mode == "host":
                # Insecure: full host network access
                cmd.append("--network")
                cmd.append("host")
            else:
                raise ValueError(f"Invalid network_mode: {self.network_mode}")

            if self.read_only_root:
                cmd.append("--read-only")
                cmd.append("--tmpfs")
                cmd.append("/tmp:rw,noexec,nosuid,size=100M")

            if self.user_namespace:
                # run as "nobody" instead of root inside the container
                cmd.extend(["--user", "65534:65534"])

            # No custom seccomp here on purpose: Docker's default profile is
            # kept up to date, our old one was blocking Docker itself.

            cmd.extend(["-v", f"{temp_path}:/app/script.py:ro"])
            cmd.append(self.image)
            cmd.extend(["python", "-I", "/app/script.py"])

            result = subprocess.run(
                cmd,
                capture_output=True,
                text=True,
                timeout=self.timeout,
                input=stdin_data,
            )
            return {
                "stdout": result.stdout,
                "stderr": result.stderr,
                "returncode": result.returncode,
                "passed": result.returncode == 0,
            }
        except subprocess.TimeoutExpired:
            return {
                "stdout": "",
                "stderr": "Execution timed out",
                "returncode": -1,
                "passed": False,
            }
        except Exception as e:
            return {
                "stdout": "",
                "stderr": str(e),
                "returncode": -1,
                "passed": False,
            }
        finally:
            if self._egress_controller:
                self._egress_controller.stop_proxy()
            os.unlink(temp_path)
