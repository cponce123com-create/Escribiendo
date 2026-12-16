#!/usr/bin/env bash
#
# Copia de seguridad cifrada de la base de datos, comprobada al hacerla.
#
# Una copia que nunca se ha restaurado no es una copia. Por eso, después de
# cifrarla, este script la descifra, la restaura en una base vacía y comprueba
# que están todas las filas. Si algo falla, termina con error y no deja nada.
#
# Variables:
#   ORIGEN_URL        Base que se copia. Solo se lee.
#   VERIFICACION_URL  Base VACÍA y desechable donde se restaura la copia.
#   COPIA_CLAVE       Clave de cifrado, de 32 caracteres o más.
#   SALIDA            Archivo cifrado que se genera (termina en .dump.gpg).
#
# Para restaurarla a mano, ver «Copias de seguridad» en docs/DATABASE.md.
set -euo pipefail
umask 077

: "${ORIGEN_URL:?Falta ORIGEN_URL}"
: "${VERIFICACION_URL:?Falta VERIFICACION_URL}"
: "${COPIA_CLAVE:?Falta COPIA_CLAVE}"
: "${SALIDA:?Falta SALIDA}"

if [ "${#COPIA_CLAVE}" -lt 32 ]; then
  echo "COPIA_CLAVE debe tener al menos 32 caracteres." >&2
  exit 1
fi

# La comprobación escribe en VERIFICACION_URL: nunca puede ser una base en uso.
tablas=$(psql "$VERIFICACION_URL" -XAtc "select count(*) from pg_tables where schemaname = 'public'")
if [ "$tablas" != "0" ]; then
  echo "La base de verificación no está vacía: no se toca." >&2
  exit 1
fi

trabajo=$(mktemp -d)
terminada=no
limpiar() {
  rm -rf "$trabajo"
  if [ "$terminada" != "si" ]; then rm -f "$SALIDA"; fi
}
trap limpiar EXIT

# La clave viaja por un descriptor: no aparece en la lista de procesos.
cifrar() { gpg --batch --yes --quiet --pinentry-mode loopback --passphrase-fd 3 "$@" 3<<<"$COPIA_CLAVE"; }

echo "Copiando…"
pg_dump "$ORIGEN_URL" --format=custom --schema=public --no-owner --no-acl --file="$trabajo/original.dump"

echo "Cifrando…"
cifrar --symmetric --cipher-algo AES256 --s2k-mode 3 --s2k-digest-algo SHA512 \
  --s2k-count 65011712 --output "$SALIDA" "$trabajo/original.dump"
rm "$trabajo/original.dump"

echo "Comprobando la copia cifrada…"
cifrar --decrypt --output "$trabajo/copia.dump" "$SALIDA"
# La base vacía ya trae el esquema «public»; el resto se restaura tal cual.
pg_restore --list "$trabajo/copia.dump" | grep -v ' SCHEMA - public ' > "$trabajo/contenido"
pg_restore --exit-on-error --single-transaction --no-owner --no-acl \
  --use-list="$trabajo/contenido" --dbname="$VERIFICACION_URL" "$trabajo/copia.dump"

# Se compara con lo que contiene el archivo, no con el origen: entretanto
# alguien puede haber seguido escribiendo.
total=0
for tabla in $(psql "$VERIFICACION_URL" -XAtc \
  "select tablename from pg_tables where schemaname = 'public' order by 1"); do
  en_copia=$(pg_restore --data-only --table="$tabla" --file=- "$trabajo/copia.dump" |
    awk '/^COPY /{dentro=1; next} /^\\\.$/{dentro=0} dentro{filas++} END{print filas+0}')
  restauradas=$(psql "$VERIFICACION_URL" -XAtc "select count(*) from public.\"$tabla\"")

  if [ "$en_copia" != "$restauradas" ]; then
    echo "La tabla $tabla tiene $en_copia filas en la copia y $restauradas al restaurarla." >&2
    exit 1
  fi
  total=$((total + restauradas))
done

# Una base recién creada o equivocada también se copiaría «bien».
usuarios=$(psql "$VERIFICACION_URL" -XAtc "select count(*) from users")
if [ "$usuarios" = "0" ]; then
  echo "La copia no contiene ninguna cuenta: revisa que ORIGEN_URL sea la base correcta." >&2
  exit 1
fi

terminada=si
echo "Copia correcta: $total filas restauradas, $(du -h "$SALIDA" | cut -f1)."
