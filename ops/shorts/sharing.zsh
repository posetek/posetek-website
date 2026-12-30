#!/bin/zsh
# Install under either command name from the Shorts operations guide.
set -eu
domain="gui/$(/usr/bin/id -u)"
label="net.posetek.shorts.tunnel"
service="$domain/$label"
agent="$HOME/Library/LaunchAgents/$label.plist"
private="$HOME/Library/Application Support/PoseTek Shorts"

case "${0:t}" in
  'Start Sharing PoseTek Shorts.command')
    [[ -r "$agent" && -s "$private/cloudflared.token" ]] || {
      echo "Set up the Shorts connector and its login agent first." >&2
      exit 1
    }
    /bin/launchctl enable "$service"
    if ! /bin/launchctl print "$service" >/dev/null 2>&1; then
      /bin/launchctl bootstrap "$domain" "$agent"
    fi
    /bin/launchctl kickstart "$service"
    echo "Connector started. Open the current private team link to confirm access."
    ;;
  'Stop Sharing PoseTek Shorts.command')
    /bin/launchctl disable "$service"
    if /bin/launchctl print "$service" >/dev/null 2>&1; then
      /bin/launchctl bootout "$service"
    fi
    echo "Sharing paused on this Mac. The link and approved posts are unchanged."
    ;;
  *)
    echo "Use the installed Start Sharing or Stop Sharing command." >&2
    exit 2
    ;;
esac
