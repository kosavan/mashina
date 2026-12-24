#!/usr/bin/env bash
set -euo pipefail

image=${1:?Provide a built image reference}
source_dir=${2:-.}
volume=$(docker volume create)
nas_volume=
container=
cleanup() {
  if [[ -n "$container" ]]; then
    docker rm -f "$container" >/dev/null
  fi
  if [[ -n "$nas_volume" ]]; then
    docker volume rm "$nas_volume" >/dev/null
  fi
  docker volume rm "$volume" >/dev/null
}
trap cleanup EXIT

container=$(docker run -d --init --read-only --tmpfs /tmp:rw,size=128m,mode=1777 \
  --cap-drop ALL --security-opt no-new-privileges \
  --mount "type=volume,source=$volume,target=/app/data" -p 127.0.0.1::8000 "$image")
address=$(docker port "$container" 8000/tcp)
for attempt in $(seq 1 30); do
  if curl -fsS --max-time 3 "http://$address/api/v1/health"; then
    break
  fi
  if [[ "$attempt" == 30 ]]; then
    docker logs "$container"
    exit 1
  fi
  sleep 2
done
test "$(docker exec "$container" id -u)" = 10001
docker exec -i "$container" /app/.venv/bin/python < "$source_dir/tools/check_container_restore.py"

docker exec -i "$container" /app/.venv/bin/python - <<'PY'
import io

from PIL import Image, ImageDraw, ImageFont

from backend.ocr import recognize

image = Image.new("RGB", (1400, 500), "white")
font = ImageFont.truetype("backend/assets/fonts/Manrope-Regular.ttf", 40)
ImageDraw.Draw(image).text((60, 40), "TOTAL 1234.56", fill="black", font=font)
for format in ("PNG", "PDF"):
    buffer = io.BytesIO()
    image.save(buffer, format=format, resolution=150)
    result = recognize(buffer.getvalue(), "receipt", 1)
    assert result["engine"] == "tesseract-local"
    assert "1234.56" in result["candidates"].get("amount", []), result
    assert result["fields"].get("amount") in (None, "1234.56"), result
print("Production container: actual image and PDF OCR passed")
PY

# Simulate a NAS provisioning an empty private dataset. Only this one-shot
# ownership change needs CHOWN. The app itself always runs unprivileged.
docker rm -f "$container" >/dev/null
container=
nas_volume=$(docker volume create)
# Keep the provisioned owner even if the dataset is still empty on first mount.
# Docker's default copy-up can reapply the image directory ownership.
mount="type=volume,source=$nas_volume,target=/app/data,volume-nocopy"
docker run --rm --network none --read-only --user 0:0 --cap-drop ALL --cap-add CHOWN \
  --security-opt no-new-privileges --mount "$mount" "$image" chown 568:569 /app/data

docker run --rm --network none --read-only --user 568:569 --cap-drop ALL \
  --security-opt no-new-privileges --mount "$mount" "$image" \
  sh -ec 'test "$(stat -c %u:%g /app/data)" = 568:569 && test -w /app/data'

# Use the actual listener directly, without Docker port translation or exposing
# this test server to the runner's LAN. Pass fresh credentials by environment.
MASHINA_BOOTSTRAP_TOKEN=$(python3 -c 'import secrets; print(secrets.token_urlsafe(32))')
export MASHINA_BOOTSTRAP_TOKEN
container=$(docker run -d --init --network none --read-only --tmpfs /tmp:rw,size=128m,mode=1777 \
  --user 568:569 --cap-drop ALL --security-opt no-new-privileges --mount "$mount" \
  --health-interval=2s -e MASHINA_PORT=31009 -e MASHINA_BOOTSTRAP_TOKEN "$image")
unset MASHINA_BOOTSTRAP_TOKEN

check_nas() {
  for attempt in $(seq 1 30); do
    if [[ "$(docker inspect --format '{{.State.Health.Status}}' "$container")" == healthy ]]; then
      break
    fi
    if [[ "$attempt" == 30 ]]; then
      docker logs "$container"
      exit 1
    fi
    sleep 2
  done
  test "$(docker exec "$container" id -u)" = 568
  test "$(docker exec "$container" id -g)" = 569
  docker exec -i -e NAS_TEST_PASSWORD "$container" /app/.venv/bin/python - "$1" \
    < "$source_dir/tools/check_container_setup.py"
}

NAS_TEST_PASSWORD=$(python3 -c 'import secrets; print(secrets.token_urlsafe(32))')
export NAS_TEST_PASSWORD
check_nas first
docker restart "$container" >/dev/null
check_nas restarted
unset NAS_TEST_PASSWORD
docker exec -i "$container" /app/.venv/bin/python < "$source_dir/tools/check_container_restore.py"
