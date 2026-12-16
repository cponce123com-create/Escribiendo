/**
 * Código de barras EAN-13 de un ISBN.
 *
 * Se dibuja como vectores: una imagen se emborrona al imprimir y los lectores
 * de caja la rechazan.
 */
const L_CODES = [
  "0001101",
  "0011001",
  "0010011",
  "0111101",
  "0100011",
  "0110001",
  "0101111",
  "0111011",
  "0110111",
  "0001011",
] as const;
const PARITY = [
  "LLLLLL",
  "LLGLGG",
  "LLGGLG",
  "LLGGGL",
  "LGLLGG",
  "LGGLLG",
  "LGGGLL",
  "LGLGLG",
  "LGLGGL",
  "LGGLGL",
] as const;

/** Devuelve los trece dígitos si el ISBN es válido; `null` en otro caso. */
export function isbn13Digits(value: string | null | undefined): string | null {
  const digits = (value ?? "").replace(/[\s-]/gu, "");

  if (!/^97[89]\d{10}$/u.test(digits)) return null;

  const sum = [...digits].reduce(
    (total, digit, index) => total + Number(digit) * (index % 2 === 0 ? 1 : 3),
    0,
  );

  return sum % 10 === 0 ? digits : null;
}

/** Módulos del código: 95 posiciones, `1` es barra y `0` es hueco. */
export function ean13Modules(digits: string): string {
  const parity = PARITY[Number(digits[0])]!;
  const right = (digit: string): string =>
    [...L_CODES[Number(digit)]!].map((bit) => (bit === "1" ? "0" : "1")).join("");
  const left = (digit: string, kind: string): string =>
    kind === "L" ? L_CODES[Number(digit)]! : [...right(digit)].reverse().join("");

  return (
    "101" +
    [...digits.slice(1, 7)].map((digit, index) => left(digit, parity[index]!)).join("") +
    "01010" +
    [...digits.slice(7)].map(right).join("") +
    "101"
  );
}
