#!/bin/zsh
set -eu
cd "$(dirname "$0")"
echo 'Applying the AI settings from this folder’s .env file to Couponly on DietPi.'
echo 'If prompted, enter your Pi SSH password here.'
host=${COUPONLY_HOST:-$(cat data/host)}
ssh -S ~/.ssh/coupon-deploy.sock "root@$host" '
set -eu
cd /opt/couponly
umask 077
file=$(mktemp .env.sync.XXXXXX)
cat > "$file"
chown root:couponly "$file"
chmod 640 "$file"
mv "$file" .env
' < .env
echo 'Done. Refresh Couponly to use the new settings.'
