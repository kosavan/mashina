import pytest

from backend.container import configured_port


def test_image_port(monkeypatch):
    monkeypatch.delenv("MASHINA_PORT", raising=False)
    assert configured_port() == 8000
    for port in (1024, 31009, 65535):
        monkeypatch.setenv("MASHINA_PORT", str(port))
        assert configured_port() == port


@pytest.mark.parametrize(
    "value", ["", "0", "1023", "65536", " 8000", "８０００", "+8000", "80_00", "8000;exit", "9" * 5000]
)
def test_image_rejects_invalid_port(monkeypatch, value):
    monkeypatch.setenv("MASHINA_PORT", value)
    with pytest.raises(SystemExit, match="MASHINA_PORT"):
        configured_port()
