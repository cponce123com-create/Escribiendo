-- Papeles que faltaban entre protagonista y secundario, y por debajo de este.
ALTER TYPE "CharacterRole" ADD VALUE IF NOT EXISTS 'MAIN' AFTER 'PROTAGONIST';
ALTER TYPE "CharacterRole" ADD VALUE IF NOT EXISTS 'INCIDENTAL' AFTER 'SECONDARY';
