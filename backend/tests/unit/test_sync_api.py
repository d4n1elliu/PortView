import json
import subprocess
import sys
from importlib import metadata
from unittest.mock import Mock

import pytest

from scripts import sync_api


@pytest.fixture
def toolchain(tmp_path, monkeypatch):
    monkeypatch.setattr(sync_api, "ROOT", tmp_path)
    (tmp_path / ".python-version").write_text("3.12\n")
    (tmp_path / ".nvmrc").write_text("24\n")
    (tmp_path / "backend").mkdir()
    (tmp_path / "backend/requirements.txt").write_text("# Runtime\n\nExample_lib==1.2.3\n")
    contracts = tmp_path / "contracts"
    package = {"devDependencies": {"typescript": "5.9.3"}}
    modules = contracts / "node_modules/typescript"
    modules.mkdir(parents=True)
    (modules / "package.json").write_text(json.dumps({"version": "5.9.3"}))
    (contracts / "package.json").write_text(json.dumps(package))
    lock = {"packages": {"": package, "node_modules/typescript": {"version": "5.9.3"}}}
    (contracts / "package-lock.json").write_text(json.dumps(lock))
    monkeypatch.setattr(sync_api.platform, "python_version", lambda: "3.12.12")
    monkeypatch.setattr(metadata, "version", lambda name: "1.2.3")
    monkeypatch.setattr(subprocess, "check_output", lambda *args, **kwargs: "v24.12.0\n")
    run = Mock()
    monkeypatch.setattr(subprocess, "run", run)
    return run


@pytest.mark.parametrize("args", [[], ["--check"]])
def test_uses_the_checked_interpreter_and_same_mode_for_both_files(
    toolchain, monkeypatch, capsys, args
):
    monkeypatch.setattr(sys, "argv", ["sync_api", *args])
    sync_api.main()
    assert sys.executable in capsys.readouterr().out
    assert [call.args[0] for call in toolchain.call_args_list] == [
        [sys.executable, "-m", "scripts.export_openapi", *args],
        ["npm", "run", "generate", "--", *args],
    ]


@pytest.mark.parametrize("args", [[], ["--check"]])
def test_reports_every_environment_difference_before_touching_either_file(
    toolchain, tmp_path, monkeypatch, capsys, args
):
    monkeypatch.setattr(sys, "argv", ["sync_api", *args])
    (tmp_path / ".python-version").write_text("3.13")
    (tmp_path / ".nvmrc").write_text("25")
    (tmp_path / "backend/requirements.txt").write_text("Example_lib==1.2.4\nother==1.0\n")

    def installed(name):
        if name == "other":
            raise metadata.PackageNotFoundError(name)
        return "1.2.3"

    monkeypatch.setattr(metadata, "version", installed)
    (tmp_path / "contracts/node_modules/typescript/package.json").unlink()
    with pytest.raises(SystemExit, match="Stopped before generation"):
        sync_api.main()
    err = capsys.readouterr().err
    assert "Python: expected 3.13, found 3.12.12" in err
    assert "Node: expected 25, found v24.12.0" in err
    assert "Example_lib: expected 1.2.4, found 1.2.3" in err
    assert "other: expected 1.0, found missing" in err
    assert "typescript: expected 5.9.3, found missing" in err
    toolchain.assert_not_called()


def test_rejects_manifest_and_lock_disagreement(toolchain, tmp_path, monkeypatch):
    monkeypatch.setattr(sys, "argv", ["sync_api", "--check"])
    (tmp_path / "contracts/package-lock.json").write_text(
        '{"packages":{"":{"devDependencies":{}}}}'
    )
    with pytest.raises(SystemExit, match="Stopped before generation"):
        sync_api.main()
    toolchain.assert_not_called()


def test_rejects_unpinned_lines_without_printing_them(toolchain, tmp_path, monkeypatch):
    monkeypatch.setattr(sys, "argv", ["sync_api", "--check"])
    (tmp_path / "backend/requirements.txt").write_text("-r other-requirements.txt")
    with pytest.raises(SystemExit, match=r"backend/requirements.txt:1$"):
        sync_api.main()
    toolchain.assert_not_called()


def test_diagnostic_override_cannot_write_or_hide_a_failed_comparison(
    toolchain, tmp_path, monkeypatch, capsys
):
    (tmp_path / ".python-version").write_text("3.13")
    monkeypatch.setattr(sys, "argv", ["sync_api", "--allow-drift"])
    with pytest.raises(SystemExit, match="2"):
        sync_api.main()
    toolchain.assert_not_called()

    monkeypatch.setattr(sys, "argv", ["sync_api", "--check", "--allow-drift"])
    toolchain.side_effect = subprocess.CalledProcessError(1, "export")
    with pytest.raises(SystemExit, match="1"):
        sync_api.main()
    assert "Diagnostic comparison only" in capsys.readouterr().err
    assert toolchain.call_count == 1
    assert toolchain.call_args.args[0][-1] == "--check"
