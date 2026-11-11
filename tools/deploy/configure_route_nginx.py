"""Add public r52 asset locations and a WebSocket handshake fallback without changing other services."""
import argparse
from pathlib import Path
import shutil
import subprocess


def update(role: str) -> None:
    source = role == "source"
    config = Path("/etc/nginx/sites-enabled/czcit.conf" if source else "/etc/nginx/sites-enabled/czcit-accel").resolve(strict=True)
    backup = config.with_name(config.name + ".before-routes-r52")
    include = "/etc/nginx/czcit-source-routes.conf" if source else "/etc/nginx/czcit-domestic-routes.conf"
    previous = config.read_text()
    if include in previous:
        raise SystemExit("The r52 configuration is already installed")
    if backup.exists():
        raise SystemExit("Refusing to overwrite a previous configuration backup")
    root = "    root /srv/czcit/current/apps/client/dist;" if source else "    root /srv/czcit-accel/current;"
    if previous.count(root) != 1:
        raise SystemExit("Unexpected game server configuration")
    updated = previous.replace(root, root + f"\n    include {include};", 1)
    if not source:
        marker = "    location = /campus/ws {\n"
        if updated.count(marker) != 1:
            raise SystemExit("Unexpected WebSocket location")
        updated = updated.replace(marker, marker + "        proxy_connect_timeout 3s;\n        proxy_intercept_errors on;\n        error_page 502 503 504 = @czcit_ws_origin;\n", 1)
    shutil.copy2(config, backup)
    try:
        config.write_text(updated)
        subprocess.run(["nginx", "-t"], check=True)
        subprocess.run(["systemctl", "reload", "nginx"], check=True)
    except BaseException:
        shutil.copy2(backup, config)
        subprocess.run(["nginx", "-t"], check=True)
        subprocess.run(["systemctl", "reload", "nginx"], check=True)
        raise
    print(f"{role}: public release locations installed; previous configuration backed up")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("role", choices=("source", "domestic"))
    update(parser.parse_args().role)
