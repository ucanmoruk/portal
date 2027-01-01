#!/usr/bin/env bash
# Mac'ten elle cPanel yüklemesi: GitHub Actions FTP'ye ulaşamadığında kullanılır.
# GitHub'da derlenmiş deploy.tar.gz'yi, deploy.yml ile aynı şekilde
# _incoming/deploy.tar.gz.uploading olarak yükler, boyutu doğrular, deploy.tar.gz
# adına çevirir; sunucudaki cron paketi açıp yeniden başlatır. Ardından paketin
# açıldığını FTP'deki sürüm dosyasından doğrular (sitenin bot koruması HTTP
# isteklerini engellediği için site üzerinden kontrol edilmez).
#
# Kullanım: deploy/manual-ftp-upload.sh <deploy.tar.gz> <beklenen-commit-sha>
# Şifre gizli sorulur; dosyaya, komut geçmişine veya komut satırına yazılmaz.
set -euo pipefail

BUNDLE="${1:?deploy.tar.gz yolu gerekli}"
EXPECTED="${2:?beklenen commit SHA gerekli}"
[[ -f "$BUNDLE" ]] || { echo "Paket bulunamadı: $BUNDLE"; exit 1; }
tar -tzf "$BUNDLE" > /dev/null || { echo "Paket bozuk: $BUNDLE"; exit 1; }
LOCAL_SIZE=$(stat -f %z "$BUNDLE" 2>/dev/null || stat -c %s "$BUNDLE")

read -r -p "FTP sunucusu [lab.uniqueanalyse.com]: " FTP_HOST; FTP_HOST=${FTP_HOST:-lab.uniqueanalyse.com}
read -r -p "FTP kullanıcı adı: " FTP_USER
read -r -s -p "FTP şifresi: " FTP_PASS; echo
read -r -p "Yükleme klasörü (FTP_SERVER_DIR + /_incoming) [portal/_incoming]: " FTP_DIR; FTP_DIR=${FTP_DIR:-portal/_incoming}
FTP_DIR="${FTP_DIR#/}"; FTP_DIR="${FTP_DIR%/}"

# Kimlik bilgisi curl'e stdin üzerinden config olarak verilir (ps/geçmişte görünmez).
ftp() {
  local u=${FTP_USER//\\/\\\\} p=${FTP_PASS//\\/\\\\}
  u=${u//\"/\\\"}; p=${p//\"/\\\"}
  printf 'user = "%s:%s"\n' "$u" "$p" | curl --silent --show-error --fail --connect-timeout 20 -K - "$@"
}
BASE="ftp://$FTP_HOST/$FTP_DIR"

echo "1/4 Klasör kontrol ediliyor: $FTP_DIR"
ftp --list-only "$BASE/" | sed 's/^/    /' || { echo "Klasöre erişilemedi. Kullanıcı adı/şifre veya klasör yolunu kontrol edin."; exit 1; }

echo "2/4 Yükleniyor ($((LOCAL_SIZE / 1024 / 1024)) MB) → deploy.tar.gz.uploading"
ftp --progress-bar -T "$BUNDLE" "$BASE/deploy.tar.gz.uploading"

REMOTE_SIZE=$(ftp -I "$BASE/deploy.tar.gz.uploading" | tr -d '\r' | awk -F': ' 'tolower($1)=="content-length"{print $2}')
[[ "$REMOTE_SIZE" == "$LOCAL_SIZE" ]] || { echo "Boyut uyuşmuyor (yerel $LOCAL_SIZE, sunucu ${REMOTE_SIZE:-?}). Yeniden adlandırılmadı."; exit 1; }
echo "3/4 Boyut doğrulandı ($REMOTE_SIZE bayt). deploy.tar.gz adına çevriliyor."
ftp -Q "-RNFR deploy.tar.gz.uploading" -Q "-RNTO deploy.tar.gz" --list-only "$BASE/" > /dev/null

APP_DIR="${FTP_DIR%_incoming}"
echo "4/4 Sunucudaki cron'un paketi açması bekleniyor (cron aralığına göre 1-15 dk, en fazla 25 dk)."
for attempt in $(seq 1 50); do
  # Tarball en son silinir: tarball yok + restart.txt beklenen commit = paket tamamen açıldı.
  if files=$(ftp --max-time 30 --list-only "$BASE/") \
    && ! tr -d '\r' <<< "$files" | grep -qx 'deploy.tar.gz' \
    && marker=$(ftp --max-time 30 "ftp://$FTP_HOST/${APP_DIR}tmp/restart.txt") \
    && [[ "$marker" == *"build:$EXPECTED"* ]]; then
    echo "Paket açıldı ve yeniden başlatma sinyali verildi: $EXPECTED. Siteyi tarayıcıda açıp kontrol edin."; exit 0
  fi
  sleep 30
done
echo "Yükleme tamam, ancak sunucu henüz $EXPECTED paketini açmadı. cPanel'de _incoming/extract-deploy.log dosyasına bakın."
exit 1
