#!/usr/bin/env bash
# Assemble CloudDesk.html from source parts and run a syntax check on the JS bundle.
set -e
cd "$(dirname "$0")"
OUT=/home/z/my-project/download/CloudDesk.html
mkdir -p /home/z/my-project/download

# Production OAuth configuration: export CD_GOOGLE_CLIENT_ID to bake the public
# Web-application Client ID into the bundle at build time (no secret — public ID only).
# Example: CD_GOOGLE_CLIENT_ID=1234-abc.apps.googleusercontent.com bash build.sh
DRIVE_SRC=p08c_drive.js
if [ -n "$CD_GOOGLE_CLIENT_ID" ]; then
  sed "s|const GOOGLE_CLIENT_ID = '';|const GOOGLE_CLIENT_ID = '$CD_GOOGLE_CLIENT_ID';|" p08c_drive.js > /tmp/p08c_baked.js
  DRIVE_SRC=/tmp/p08c_baked.js
  echo "Baking Client ID ${CD_GOOGLE_CLIENT_ID%%.*}… into the bundle"
fi

{
  cat p01_head.html
  cat p02_shellcss.html
  cat p03_appscss.html
  cat p04_body.html
  echo '<script>'
  cat p05_core.js
  cat p06_db.js
  cat p07_fszip.js
  cat p08_auth.js
  cat p08b_cloud.js
  cat "$DRIVE_SRC"
  cat p09_wm.js
  cat p10_shell.js
  cat p11b_store.js
  cat p11c_store.js
  cat p11_explorer.js
  cat p12_apps1.js
  cat p13_office.js
  cat p13b_editors.js
  cat p14_apps2.js
  cat p14b_apps3.js
  cat p15_store.js
  cat p16_boot.js p17_peripherals.js
  cat p18_power.js
  cat p19_wmplus.js
  cat p20_responsive.js
  cat p21_dnd.js
  cat p22_chat.js
  cat p23_fullscreen.js
  cat p24_shortcuts.js
  cat p25_lockui.js
  cat p26_account.js
  cat p27_startui.js
  cat p28_extra.js
  cat p29_lockredesign.js
  cat p30_store_catalog.js
  cat p31_admin_login.js
  cat p32_chat_plus.js
  cat p33_extras.js
  echo '</script>'
  echo '</body>'
  echo '</html>'
} > "$OUT"

cat p05_core.js p06_db.js p07_fszip.js p08_auth.js p08b_cloud.js "$DRIVE_SRC" p09_wm.js p10_shell.js \
    p11b_store.js p11c_store.js p11_explorer.js p12_apps1.js p13_office.js p13b_editors.js p14_apps2.js p14b_apps3.js p15_store.js p16_boot.js p17_peripherals.js p18_power.js p19_wmplus.js p20_responsive.js p21_dnd.js \
    > /tmp/cd_check.js
node --check /tmp/cd_check.js
echo "BUILD OK -> $OUT ($(wc -c < "$OUT") bytes)"
