#!/bin/sh
set -eu

# On an existing mysql_data volume, mysql:8.0 skips /docker-entrypoint-initdb.d
# and env-based DB/user creation. Ensure MYSQL_DATABASE and MYSQL_USER exist
# with the configured credentials once mysqld starts accepting local connections.
if [ -d "/var/lib/mysql/mysql" ] && [ -n "${MYSQL_DATABASE:-}" ]; then
  (
    i=1
    while [ "$i" -le 60 ]; do
      if mysqladmin ping -h 127.0.0.1 -u root -p"${MYSQL_ROOT_PASSWORD:-}" --silent >/dev/null 2>&1; then
        DB_ESC=$(printf '%s' "${MYSQL_DATABASE}" | sed 's/`/``/g')
        SQL="CREATE DATABASE IF NOT EXISTS \`${DB_ESC}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
        if [ -n "${MYSQL_USER:-}" ] && [ "${MYSQL_USER}" != "root" ] && [ -n "${MYSQL_PASSWORD:-}" ]; then
          USER_ESC=$(printf '%s' "${MYSQL_USER}" | sed "s/\\\\/\\\\\\\\/g; s/'/''/g")
          PASS_ESC=$(printf '%s' "${MYSQL_PASSWORD}" | sed "s/\\\\/\\\\\\\\/g; s/'/''/g")
          SQL="${SQL} CREATE USER IF NOT EXISTS '${USER_ESC}'@'%' IDENTIFIED BY '${PASS_ESC}'; ALTER USER '${USER_ESC}'@'%' IDENTIFIED BY '${PASS_ESC}'; GRANT ALL PRIVILEGES ON \`${DB_ESC}\`.* TO '${USER_ESC}'@'%'; FLUSH PRIVILEGES;"
        fi
        mysql -h 127.0.0.1 -u root -p"${MYSQL_ROOT_PASSWORD:-}" -e "${SQL}" >/dev/null 2>&1 || true
        break
      fi
      i=$((i + 1))
      sleep 1
    done
  ) &
fi

exec /usr/local/bin/docker-entrypoint.sh "$@"
