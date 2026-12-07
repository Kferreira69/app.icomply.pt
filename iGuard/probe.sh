#!/usr/bin/env bash
# iGuard network probe: lists the equipment of a private network and sends the list to iComply.
#
#   curl -fsSL https://app.icomply.pt/downloads/probe.sh | bash -s -- --api URL --subnet 192.168.1.0/24
#
# It pings the addresses of the subnet, reads the ARP table and tries a few TCP ports on what answered.
# It installs nothing, changes nothing and does not need root. Linux and macOS (bash 3.2 or newer).
#
# The probe token is asked on the terminal, or read from IGUARD_PROBE_TOKEN. It is never printed and
# never put on the command line of another program.

PORTS="22 23 80 139 443 445 515 631 3389 8080 8443 9100"
PARALLEL=64

die() {
  echo "iGuard probe: $*" >&2
  exit 1
}

usage() {
  cat <<'EOF'
Usage: probe.sh --api URL --subnet CIDR [--dry-run]

  --api URL      iComply API address, for example https://api.icomply.pt/api/v1
  --subnet CIDR  private IPv4 network to list, from /22 to /32
  --dry-run      show what would be sent, send nothing (no token needed)

The token of the probe is asked on the terminal (or set IGUARD_PROBE_TOKEN).
EOF
}

# a.b.c.d -> number
ip_to_int() {
  local a b c d
  IFS=. read -r a b c d <<<"$1"
  echo $(((10#$a << 24) + (10#$b << 16) + (10#$c << 8) + 10#$d))
}

int_to_ip() {
  echo "$((($1 >> 24) & 255)).$((($1 >> 16) & 255)).$((($1 >> 8) & 255)).$(($1 & 255))"
}

# Sets FIRST and LAST (host addresses as numbers). Refuses what is not a private network of a sane size.
parse_subnet() {
  local re='^([0-9]{1,3})\.([0-9]{1,3})\.([0-9]{1,3})\.([0-9]{1,3})/([0-9]{1,2})$'
  [[ "$1" =~ $re ]] || die "'$1' is not an IPv4 network such as 192.168.1.0/24"
  local o1=$((10#${BASH_REMATCH[1]})) o2=$((10#${BASH_REMATCH[2]}))
  local o3=$((10#${BASH_REMATCH[3]})) o4=$((10#${BASH_REMATCH[4]}))
  local prefix=$((10#${BASH_REMATCH[5]}))
  ((o1 <= 255 && o2 <= 255 && o3 <= 255 && o4 <= 255)) || die "'$1' is not a valid address"
  ((prefix >= 22 && prefix <= 32)) || die "the network must be between /22 and /32 (got /$prefix)"
  ((o1 == 10 || (o1 == 172 && o2 >= 16 && o2 <= 31) || (o1 == 192 && o2 == 168))) ||
    die "only private networks (10.x, 172.16-31.x, 192.168.x) can be listed"

  local size=$((1 << (32 - prefix)))
  local base=$(((o1 << 24) + (o2 << 16) + (o3 << 8) + o4))
  base=$((base - base % size))
  if ((prefix >= 31)); then
    FIRST=$base
    LAST=$((base + size - 1))
  else
    FIRST=$((base + 1))
    LAST=$((base + size - 2))
  fi
}

check_api() {
  local re='^https://[A-Za-z0-9.-]+(:[0-9]+)?(/[A-Za-z0-9._/-]*)?$'
  local local_re='^http://(localhost|127\.0\.0\.1|host\.docker\.internal)(:[0-9]+)?(/[A-Za-z0-9._/-]*)?$'
  [[ "$1" =~ $re || "$1" =~ $local_re ]] || die "--api must be an https:// address (got '$1')"
}

ping_one() {
  if [ "$SYSTEM" = Darwin ]; then
    ping -c 1 -t 1 "$1" >/dev/null 2>&1
  else
    ping -c 1 -W 1 "$1" >/dev/null 2>&1
  fi
}

port_open() {
  if command -v timeout >/dev/null 2>&1; then
    timeout 1 bash -c 'exec 3<>"/dev/tcp/$0/$1"' "$1" "$2" >/dev/null 2>&1
  elif command -v nc >/dev/null 2>&1; then
    if [ "$SYSTEM" = Darwin ]; then
      nc -z -G 1 -w 1 "$1" "$2" >/dev/null 2>&1
    else
      nc -z -w 1 "$1" "$2" >/dev/null 2>&1
    fi
  else
    return 1
  fi
}

# Writes "address mac" lines of the neighbours the system already knows.
neighbours() {
  if command -v ip >/dev/null 2>&1; then
    ip neigh show 2>/dev/null | awk '{ for (i = 2; i < NF; i++) if ($i == "lladdr") print $1, $(i + 1) }'
  elif [ -r /proc/net/arp ]; then
    awk 'NR > 1 && $4 != "00:00:00:00:00:00" { print $1, $4 }' /proc/net/arp
  elif command -v arp >/dev/null 2>&1; then
    arp -an 2>/dev/null | awk '$4 ~ /:/ { gsub(/[()]/, "", $2); print $2, $4 }'
  fi
}

# aa:b:c:d:e:f (macOS drops leading zeros) -> AA:0B:0C:0D:0E:0F
normalise_mac() {
  echo "$1" | awk -F: 'NF == 6 { out = ""; for (i = 1; i <= 6; i++) { p = toupper($i); if (length(p) == 1) p = "0" p; out = out (i > 1 ? ":" : "") p } print out }'
}

gateway() {
  if command -v ip >/dev/null 2>&1; then
    ip route show default 2>/dev/null | awk '{ print $3; exit }'
  else
    route -n get default 2>/dev/null | awk '/gateway:/ { print $2; exit }'
  fi
}

host_name() {
  command -v getent >/dev/null 2>&1 || return 0
  local name
  # only characters that need no escaping in JSON
  name=$(getent hosts "$1" 2>/dev/null | awk '{ print $2; exit }' | tr -cd 'A-Za-z0-9._-' | cut -c1-255)
  # some systems answer with the address itself when it has no name
  [ "$name" = "$1" ] || printf '%s' "$name"
}

# One JSON object for a device that answered. Written to its own file: the calls run in parallel.
describe() {
  local ip=$1 mac name port ports="" category=unknown
  mac=$(awk -v ip="$ip" '$1 == ip { print $2; exit }' "$WORK/neighbours")
  mac=$(normalise_mac "$mac")
  name=$(host_name "$ip")
  for port in $PORTS; do
    if port_open "$ip" "$port"; then
      ports="${ports:+$ports,}$port"
    fi
  done
  case ",$ports," in *,515,* | *,9100,*) category=printer ;; esac
  [ "$ip" = "$GATEWAY" ] && category=router

  {
    printf '{"ipAddress":"%s","deviceCategory":"%s","openPorts":[%s]' "$ip" "$category" "$ports"
    [ -n "$name" ] && printf ',"hostname":"%s"' "$name"
    [ -n "$mac" ] && printf ',"macAddress":"%s"' "$mac"
    printf '}'
  } >"$WORK/device.$ip"
}

scan() {
  local n ip running=0
  for ((n = FIRST; n <= LAST; n++)); do
    ip=$(int_to_ip "$n")
    (ping_one "$ip" && : >"$WORK/alive.$ip") &
    running=$((running + 1))
    if ((running >= PARALLEL)); then
      wait
      running=0
    fi
  done
  wait

  # equipment that ignores pings still shows in the ARP table
  neighbours >"$WORK/neighbours"
  local found=()
  for ((n = FIRST; n <= LAST; n++)); do
    ip=$(int_to_ip "$n")
    if [ -e "$WORK/alive.$ip" ] || awk -v ip="$ip" '$1 == ip { found = 1 } END { exit !found }' "$WORK/neighbours"; then
      found[${#found[@]}]=$ip
    fi
  done

  GATEWAY=$(gateway)
  running=0
  for ip in ${found[@]+"${found[@]}"}; do
    describe "$ip" &
    running=$((running + 1))
    if ((running >= PARALLEL)); then
      wait
      running=0
    fi
  done
  wait

  local separator="" total=0
  {
    printf '{"devices":['
    for ip in ${found[@]+"${found[@]}"}; do
      printf '%s' "$separator"
      cat "$WORK/device.$ip"
      separator=,
      total=$((total + 1))
    done
    printf ']}'
  } >"$WORK/body.json"
  # the braces above run in this shell, so the count is kept
  FOUND=$total
}

read_token() {
  TOKEN=${TOKEN:-${IGUARD_PROBE_TOKEN:-}}
  if [ -z "$TOKEN" ]; then
    # the script itself may be arriving on standard input: ask the terminal
    { printf 'Probe token (it will not be shown): ' >/dev/tty && IFS= read -rs TOKEN </dev/tty && echo >/dev/tty; } 2>/dev/null ||
      die "no terminal to ask for the token: set IGUARD_PROBE_TOKEN"
  fi
  [[ "$TOKEN" =~ ^[A-Za-z0-9_-]{16,200}$ ]] || die "that is not a probe token: copy it again from iGuard > Network"
}

send() {
  local status
  # printf is built into the shell: the token never appears in the list of processes
  status=$(printf 'header = "Authorization: Bearer %s"\n' "$TOKEN" |
    curl -sS -K - -H 'Content-Type: application/json' --data-binary "@$WORK/body.json" \
      --max-time 60 -o "$WORK/answer" -w '%{http_code}' "$API/iguard/probe-report") ||
    die "could not reach $API"
  case "$status" in
    200 | 201) echo "Sent. See the equipment in iComply: iGuard > Network." ;;
    401) die "the API refused the token (deleted probe, or token copied incompletely)" ;;
    429) die "too many reports from this address: wait a minute and run it again" ;;
    *) die "the API answered $status: $(head -c 300 "$WORK/answer")" ;;
  esac
}

main() {
  local subnet="" dry_run=0
  API=""
  TOKEN=""
  while [ $# -gt 0 ]; do
    case "$1" in
      --api) API=${2:-}; shift 2 || die "--api needs a value" ;;
      --subnet) subnet=${2:-}; shift 2 || die "--subnet needs a value" ;;
      --token) TOKEN=${2:-}; shift 2 || die "--token needs a value" ;;
      --dry-run) dry_run=1; shift ;;
      -h | --help) usage; return 0 ;;
      *) usage >&2; die "unknown option '$1'" ;;
    esac
  done

  [ -n "$subnet" ] || { usage >&2; die "--subnet is required"; }
  parse_subnet "$subnet"
  if [ "$dry_run" = 0 ]; then
    [ -n "$API" ] || { usage >&2; die "--api is required"; }
    API=${API%/}
    check_api "$API"
    command -v curl >/dev/null 2>&1 || die "curl is required"
    read_token
  fi
  command -v ping >/dev/null 2>&1 || die "ping is required"

  SYSTEM=$(uname -s)
  WORK=$(mktemp -d) || die "cannot create a temporary folder"
  trap 'rm -rf "$WORK"' EXIT

  echo "Listing $subnet ($((LAST - FIRST + 1)) addresses)..."
  scan
  echo "$FOUND device(s) answered."

  if [ "$dry_run" = 1 ]; then
    cat "$WORK/body.json"
    echo
    return 0
  fi
  send
}

# called at the end: a script cut short by the download runs nothing
main "$@"
