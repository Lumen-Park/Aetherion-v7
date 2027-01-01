"""Starting Asch so other devices can reach it."""

import json
import os
import stat
import sys
from argparse import Namespace

import pytest
from dotenv import dotenv_values

import run
from core import login_setup, tailscale
from core.auth import AuthManager


def options(**changes):
    values = {"host": "127.0.0.1", "anywhere": False, "without_login": False}
    return Namespace(**{**values, **changes})


@pytest.mark.parametrize(
    "changes, login, knock",
    [
        ({}, False, False),
        ({"host": "localhost"}, False, False),
        ({"host": "0.0.0.0"}, False, True),
        ({"host": "192.168.1.5"}, False, True),
        ({"host": "127.0.0.2"}, False, False),
        ({"host": "127.example.com"}, False, True),
        ({"host": "0.0.0.0"}, True, False),
        ({"host": "0.0.0.0", "without_login": True}, False, False),
        ({"anywhere": True}, False, True),
        ({"anywhere": True, "without_login": True}, False, True),
        ({"anywhere": True}, True, False),
    ],
)
def test_other_devices_have_to_knock(changes, login, knock):
    assert run.has_to_knock(options(**changes), login) is knock


@pytest.fixture
def clean_env(monkeypatch):
    for name in (
        "ASCH_REQUIRE_AUTH",
        "ASCH_JWT_SECRET",
        "ASCH_API_KEYS",
        "ASCH_OWNER_KEYS",
        "ASCH_KNOCK",
    ):
        monkeypatch.setenv(name, "")  # so it's put back afterwards


def test_login_gives_a_key_that_works(tmp_path, clean_env):
    env = tmp_path / ".env"
    env.write_text("OLLAMA_MODEL=llama3\nASCH_API_KEYS=old:viewer\n")
    key = login_setup.turn_login_on(env)
    auth = AuthManager()
    assert auth.auth_enabled and len(auth.jwt_secret) >= 32
    assert auth.verify_api_key(key)["role"] == "admin"
    assert auth.verify_api_key("old")["role"] == "viewer"
    assert "OLLAMA_MODEL=llama3" in env.read_text()
    if os.name == "posix":
        assert stat.S_IMODE(env.stat().st_mode) == 0o600

    # a second key doesn't sign everyone out
    secret, server = auth.jwt_secret, auth.server_key()
    login_setup.turn_login_on(env)
    assert AuthManager().jwt_secret == secret
    assert AuthManager().server_key() == server
    assert AuthManager().verify_api_key(key)


def test_settings_with_the_old_name_keep_working(tmp_path, clean_env):
    env = tmp_path / ".env"
    secret = "s" * 40
    env.write_text(
        f"AETHERION_API_KEYS=old:viewer\nAETHERION_JWT_SECRET={secret}\n"
    )
    login_setup.turn_login_on(env)
    assert AuthManager().verify_api_key("old")["role"] == "viewer"
    assert AuthManager().jwt_secret == secret


def test_devices_stay_in_after_a_restart(tmp_path, clean_env, monkeypatch):
    env = tmp_path / ".env"
    login_setup.let_devices_knock(env)
    first = AuthManager()
    assert first.auth_enabled and first.knocking and first.server_key()
    # only the secret is saved: without other devices nothing changes
    assert list(dotenv_values(env)) == ["ASCH_JWT_SECRET"]
    monkeypatch.setenv(
        "ASCH_JWT_SECRET", dotenv_values(env)["ASCH_JWT_SECRET"]
    )
    login_setup.let_devices_knock(env)
    assert AuthManager().server_key() == first.server_key()


def test_the_example_settings_fit_this_computer():
    """--login copies this file, and the last one of two lines wins."""
    settings = dotenv_values(login_setup.ROOT / ".env.example")
    assert settings["OLLAMA_HOST"] == "http://localhost:11434"


def test_you_keep_your_chats_when_login_goes_on(tmp_path, clean_env):
    env = tmp_path / ".env"
    env.write_text("ASCH_API_KEYS=friend:admin\n")
    first = login_setup.turn_login_on(env)
    second = login_setup.turn_login_on(env)
    auth = AuthManager()
    for key in (first, second):
        assert auth.verify_api_key(key)["sub"] == "local-admin"
    assert auth.verify_api_key("friend")["sub"].startswith("api-key:")


def test_a_new_key_is_a_new_person_if_login_was_on(tmp_path, clean_env):
    env = tmp_path / ".env"
    env.write_text("ASCH_REQUIRE_AUTH=true\nASCH_API_KEYS=old:admin\n")
    key = login_setup.turn_login_on(env)
    assert AuthManager().verify_api_key(key)["sub"].startswith("api-key:")


def test_the_server_key_belongs_to_the_secret(monkeypatch):
    monkeypatch.setenv("ASCH_REQUIRE_AUTH", "true")
    monkeypatch.setenv("ASCH_JWT_SECRET", "a" * 40)
    first = AuthManager().server_key()
    monkeypatch.setenv("ASCH_JWT_SECRET", "b" * 40)
    assert first and first != AuthManager().server_key()
    monkeypatch.setenv("ASCH_REQUIRE_AUTH", "false")
    assert AuthManager().server_key() == ""


NAME = "pc.tail1234.ts.net"


@pytest.fixture
def fake_tailscale(tmp_path, monkeypatch):
    """A program that answers like tailscale does and writes down the calls."""
    if os.name != "posix":
        pytest.skip("the fake is a shell script")

    def make(state="Running", shared=None, serve_code=0):
        answers = {
            "status --json": {
                "BackendState": state,
                "Self": {"DNSName": NAME + "."},
            },
            "serve status --json": shared or {},
        }
        script = tmp_path / "tailscale"
        script.write_text(
            f"#!{sys.executable}\nimport sys\n"
            f"call = ' '.join(sys.argv[1:])\n"
            f"open({str(tmp_path / 'calls')!r}, 'a').write(call + '\\n')\n"
            f"answers = {({k: json.dumps(v) for k, v in answers.items()})!r}\n"
            f"print(answers.get(call, ''))\n"
            f"sys.exit({serve_code} if '--bg' in call else 0)\n"
        )
        script.chmod(0o755)
        monkeypatch.setenv("PATH", str(tmp_path))
        return lambda: (tmp_path / "calls").read_text().splitlines()

    return make


def handler(port):
    web = {"Handlers": {"/": {"Proxy": f"http://127.0.0.1:{port}"}}}
    return {"Web": {f"{NAME}:443": web}}


def test_makes_an_address_and_removes_it(fake_tailscale):
    calls = fake_tailscale()
    assert tailscale.open_address(8000) == (f"https://{NAME}", True)
    tailscale.close_address()
    assert calls()[-2:] == ["serve --bg 8000", "serve --https=443 off"]


def test_uses_an_address_that_is_already_there(fake_tailscale):
    calls = fake_tailscale(shared=handler(8000))
    assert tailscale.open_address(8000) == (f"https://{NAME}", False)
    assert "serve --bg 8000" not in calls()


def test_leaves_other_things_you_share_alone(fake_tailscale):
    calls = fake_tailscale(shared=handler(3000))
    with pytest.raises(tailscale.NotReady, match="something else"):
        tailscale.open_address(8000)
    assert "serve --bg 8000" not in calls()


def test_says_what_is_missing(fake_tailscale, monkeypatch, tmp_path):
    fake_tailscale(state="NeedsLogin")
    with pytest.raises(tailscale.NotReady, match="sign in"):
        tailscale.open_address(8000)
    fake_tailscale(serve_code=1)
    with pytest.raises(tailscale.NotReady, match="operator"):
        tailscale.open_address(8000)
    monkeypatch.setenv("PATH", str(tmp_path / "empty"))
    monkeypatch.setattr(tailscale, "MAC_APP", str(tmp_path / "none"))
    with pytest.raises(tailscale.NotReady, match="isn't installed"):
        tailscale.open_address(8000)
