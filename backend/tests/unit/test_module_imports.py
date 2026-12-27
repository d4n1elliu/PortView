import subprocess
import sys
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[2]


def loaded_modules(*patterns: str) -> set[str]:
    names = [
        ".".join(path.relative_to(BACKEND).with_suffix("").parts)
        for pattern in patterns
        for path in BACKEND.glob(pattern)
        if path.name != "__init__.py"
    ]
    assert names
    # Test collection already imports the application, so check in a fresh interpreter.
    script = """
import sys
from importlib import import_module

for name in sys.argv[1:]:
    import_module(name)
print(*sys.modules)
"""
    output = subprocess.check_output([sys.executable, "-c", script, *names], cwd=BACKEND, text=True)
    return set(output.split())


def test_domain_loads_without_other_application_packages():
    loaded = loaded_modules("app/domain/**/*.py")
    assert {name.split(".")[1] for name in loaded if name.startswith("app.")} == {"domain"}


def test_schemas_load_without_routes_or_services():
    loaded = loaded_modules("app/schemas/**/*.py", "app/modules/*/schemas.py")
    assert not loaded.intersection({"app.routes", "app.services"})
    assert not {
        name
        for name in loaded
        if name.startswith("app.modules.")
        and name.endswith((".router", ".service", ".analytics", ".repository"))
    }
