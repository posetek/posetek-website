"""Stage launch agents for an existing Shorts desk and a remotely managed Cloudflare tunnel."""
import argparse
import os
from pathlib import Path
import plistlib
import stat
import tempfile


def check(path, *, directory=False, executable=False):
    try:
        info = path.lstat()
    except FileNotFoundError:
        raise ValueError(f"Missing {path.name}") from None
    valid_type = stat.S_ISDIR if directory else stat.S_ISREG
    if (not valid_type(info.st_mode) or info.st_uid != os.getuid()
            or info.st_mode & 0o077 or (executable and not info.st_mode & stat.S_IXUSR)):
        raise ValueError(f"Expected an owner-only {'directory' if directory else 'file'}: {path.name}")


def prepare(private):
    root = private.expanduser().absolute()
    check(root, directory=True)
    root = root.resolve()
    check(root / "bin", directory=True)
    desk = root / "Start PoseTek Shorts.command"
    tunnel = root / "bin" / "cloudflared"
    token = root / "cloudflared.token"
    check(desk, executable=True)
    check(tunnel, executable=True)
    if token.exists() or token.is_symlink():
        check(token)

    # No network, service activation, link rotation or credential reads during staging.
    output = Path(tempfile.mkdtemp(prefix="launchagents-", dir=root))
    commands = {
        "desk": [str(desk)],
        "tunnel": [str(tunnel), "tunnel", "--no-autoupdate", "run", "--token-file", str(token)],
    }
    for service, args in commands.items():
        label = "net.posetek.shorts." + service
        job = dict(Label=label, ProgramArguments=args, WorkingDirectory=str(root),
                   EnvironmentVariables={"HOME": str(Path.home()), "PATH": "/usr/bin:/bin:/usr/sbin:/sbin"},
                   KeepAlive=True, RunAtLoad=True, ThrottleInterval=30, Umask=0o077)
        dest = output / (label + ".plist")
        with os.fdopen(os.open(dest, os.O_CREAT | os.O_WRONLY | os.O_EXCL, 0o600), "wb") as stream:
            plistlib.dump(job, stream)
    return output


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("private", type=Path, help="Private host directory outside the checkout")
    try:
        print(prepare(parser.parse_args().private))
    except (OSError, ValueError) as exc:
        parser.error(str(exc))
