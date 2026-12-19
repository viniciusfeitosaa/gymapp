#!/usr/bin/env bash
# Restaura um aluno (e treinos/exercícios/logs) do Neon para o Postgres local.
# Uso: NEON_DATABASE_URL='...' ./scripts/recover-student-from-neon.sh <studentId> [--replace <localStudentId>]
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

STUDENT_ID="${1:-}"
REPLACE_ID=""

if [[ -z "$STUDENT_ID" ]]; then
  echo "Uso: NEON_DATABASE_URL='...' $0 <studentIdNeon> [--replace <idLocalParaRemover>]"
  exit 1
fi

if [[ "${2:-}" == "--replace" ]]; then
  REPLACE_ID="${3:-}"
  if [[ -z "$REPLACE_ID" ]]; then
    echo "❌ Informe o id local após --replace"
    exit 1
  fi
fi

NEON_DATABASE_URL="${NEON_DATABASE_URL:-}"
if [[ -z "$NEON_DATABASE_URL" ]]; then
  echo "❌ Defina NEON_DATABASE_URL"
  exit 1
fi

source .env 2>/dev/null || true
POSTGRES_USER="${POSTGRES_USER:-gymapp}"
POSTGRES_DB="${POSTGRES_DB:-gymapp}"

TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

echo "📦 Backup local antes da recuperação..."
chmod +x scripts/backup-db.sh
./scripts/backup-db.sh >/dev/null

echo "📤 Exportando aluno $STUDENT_ID do Neon..."
docker run --rm postgres:17-alpine psql "$NEON_DATABASE_URL" -c \
  "COPY (SELECT * FROM students WHERE id = '$STUDENT_ID') TO STDOUT WITH (FORMAT csv, HEADER true)" \
  > "$TMP/students.csv"

docker run --rm postgres:17-alpine psql "$NEON_DATABASE_URL" -c \
  "COPY (SELECT * FROM workouts WHERE \"studentId\" = '$STUDENT_ID') TO STDOUT WITH (FORMAT csv, HEADER true)" \
  > "$TMP/workouts.csv"

docker run --rm postgres:17-alpine psql "$NEON_DATABASE_URL" -c \
  "COPY (SELECT * FROM exercises WHERE \"workoutId\" IN (SELECT id FROM workouts WHERE \"studentId\" = '$STUDENT_ID')) TO STDOUT WITH (FORMAT csv, HEADER true)" \
  > "$TMP/exercises.csv"

docker run --rm postgres:17-alpine psql "$NEON_DATABASE_URL" -c \
  "COPY (SELECT * FROM workout_logs WHERE \"studentId\" = '$STUDENT_ID') TO STDOUT WITH (FORMAT csv, HEADER true)" \
  > "$TMP/workout_logs.csv"

if [[ ! -s "$TMP/students.csv" ]]; then
  echo "❌ Aluno não encontrado no Neon: $STUDENT_ID"
  exit 1
fi

echo "🔄 Aplicando no Postgres local..."
docker compose -f docker-compose.prod.yml stop backend >/dev/null 2>&1 || true

if [[ -n "$REPLACE_ID" ]]; then
  docker exec gymapp-postgres psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c \
    "DELETE FROM students WHERE id = '$REPLACE_ID';"
fi

tail -n +2 "$TMP/students.csv" | docker exec -i gymapp-postgres psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1 -c \
  "COPY students FROM STDIN WITH (FORMAT csv)"

if [[ -s "$TMP/workouts.csv" ]]; then
  tail -n +2 "$TMP/workouts.csv" | docker exec -i gymapp-postgres psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1 -c \
    "COPY workouts FROM STDIN WITH (FORMAT csv)"
fi

if [[ -s "$TMP/exercises.csv" ]]; then
  tail -n +2 "$TMP/exercises.csv" | docker exec -i gymapp-postgres psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1 -c \
    "COPY exercises FROM STDIN WITH (FORMAT csv)"
fi

if [[ -s "$TMP/workout_logs.csv" ]]; then
  tail -n +2 "$TMP/workout_logs.csv" | docker exec -i gymapp-postgres psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1 -c \
    "COPY workout_logs FROM STDIN WITH (FORMAT csv)"
fi

docker compose -f docker-compose.prod.yml start backend >/dev/null 2>&1 || true

echo "✅ Recuperação concluída"
docker exec gymapp-postgres psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c \
  "SELECT s.name, s.\"accessCode\", COUNT(w.id) AS treinos FROM students s LEFT JOIN workouts w ON w.\"studentId\" = s.id WHERE s.id = '$STUDENT_ID' GROUP BY s.id, s.name, s.\"accessCode\";"
