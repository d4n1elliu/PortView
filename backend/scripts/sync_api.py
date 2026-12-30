"""Check both toolchains before generating either tracked file."""

import argparse
import json
import platform
import re
import subprocess
import sys
from importlib import metadata
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def python_drift() -> list[str]:
    expected = (ROOT / ".python-version").read_text().strip()
    current = platform.python_version()
    print(f"Python {current} ({sys.executable})", flush=True)
    issues = []
    if ".".join(current.split(".")[:2]) != expected:
        issues.append(f"Python: expected {expected}, found {current}")
    for number, line in enumerate((ROOT / "backend/requirements.txt").read_text().splitlines(), 1):
        pin = line.partition("#")[0].strip()
        if not pin:
            continue
        match = re.fullmatch(r"([\w.-]+)==([\w.+!-]+)", pin)
        if not match:
            raise SystemExit(f"Expected an exact package pin at backend/requirements.txt:{number}")
        name, version = match.groups()
        try:
            installed = metadata.version(name)
        except metadata.PackageNotFoundError:
            installed = "missing"
        if version != installed:
            issues.append(f"{name}: expected {version}, found {installed}")
    return issues


def generator_drift() -> list[str]:
    contracts = ROOT / "contracts"
    expected = (ROOT / ".nvmrc").read_text().strip()
    current = subprocess.check_output(["node", "--version"], text=True).strip()
    print(f"Node {current}", flush=True)
    issues = []
    if current.removeprefix("v").split(".")[0] != expected:
        issues.append(f"Node: expected {expected}, found {current}")
    pins = json.loads((contracts / "package.json").read_text())["devDependencies"]
    lock = json.loads((contracts / "package-lock.json").read_text())["packages"]
    if pins != lock[""]["devDependencies"]:
        issues.append("contracts/package.json and package-lock.json disagree")
    for name, pin in pins.items():
        path = f"node_modules/{name}"
        if lock.get(path, {}).get("version") != pin:
            issues.append(f"{name}: lockfile does not resolve to {pin}")
        manifest = contracts / path / "package.json"
        version = json.loads(manifest.read_text())["version"] if manifest.is_file() else "missing"
        if version != pin:
            issues.append(f"{name}: expected {pin}, found {version}")
    return issues


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Compare files without writing.")
    parser.add_argument("--allow-drift", action="store_true", help="Compare only, despite drift.")
    args = parser.parse_args()
    if args.allow_drift and not args.check:
        parser.error("--allow-drift requires --check")

    try:
        issues = python_drift() + generator_drift()
        if issues:
            print(f"Contract environment differs ({len(issues)}):", file=sys.stderr)
            for issue in issues:
                print(f"  {issue}", file=sys.stderr)
            if not args.allow_drift:
                raise SystemExit("Stopped before generation. See docs/development.md#api-contract.")
            print("Diagnostic comparison only. The environment is unverified.", file=sys.stderr)

        flags = ["--check"] if args.check else []
        # The exporter clears its process environment before importing the app.
        subprocess.run(
            [sys.executable, "-m", "scripts.export_openapi", *flags],
            cwd=ROOT / "backend",
            check=True,
        )
        subprocess.run(["npm", "run", "generate", "--", *flags], cwd=ROOT / "contracts", check=True)
    except FileNotFoundError as error:
        raise SystemExit(
            f"Missing {error.filename}. See docs/development.md#api-contract."
        ) from None
    except subprocess.CalledProcessError as error:
        raise SystemExit(error.returncode) from None


if __name__ == "__main__":
    main()
