"""The address in the QR code for the phone app."""

import pytest

from api.routers import phone


@pytest.fixture(autouse=True)
def wifi(monkeypatch):
    monkeypatch.setattr(phone, "wifi_address", lambda: "192.168.1.5")
    monkeypatch.delenv("ASCH_HOST", raising=False)
    monkeypatch.delenv("ASCH_PORT", raising=False)
    monkeypatch.delenv("ASCH_PUBLIC_URL", raising=False)


@pytest.mark.parametrize("host", [None, "127.0.0.1", "localhost", "::1"])
def test_no_address_while_only_this_computer_can_reach_it(monkeypatch, host):
    if host:
        monkeypatch.setenv("ASCH_HOST", host)
    assert phone.phone(user={}) == {"address": ""}


def test_wifi_address_and_port(monkeypatch):
    monkeypatch.setenv("ASCH_HOST", "0.0.0.0")
    monkeypatch.setenv("ASCH_PORT", "9000")
    assert phone.phone(user={}) == {"address": "http://192.168.1.5:9000"}


def test_no_wifi(monkeypatch):
    monkeypatch.setenv("ASCH_HOST", "0.0.0.0")
    monkeypatch.setattr(phone, "wifi_address", lambda: "")
    assert phone.phone(user={}) == {"address": ""}


def test_a_fixed_address_is_used_as_it_is(monkeypatch):
    monkeypatch.setenv("ASCH_HOST", "10.0.0.7")
    assert phone.phone(user={}) == {"address": "http://10.0.0.7:8000"}


def test_the_encrypted_address_wins(monkeypatch):
    monkeypatch.setenv("ASCH_HOST", "0.0.0.0")
    monkeypatch.setenv("ASCH_PUBLIC_URL", "https://pc.example.ts.net/")
    assert phone.phone(user={}) == {"address": "https://pc.example.ts.net"}
    # a mistake in .env must not turn encryption off without a word
    monkeypatch.setenv("ASCH_PUBLIC_URL", "http://pc.example.com")
    assert phone.phone(user={}) == {"address": "http://192.168.1.5:8000"}
