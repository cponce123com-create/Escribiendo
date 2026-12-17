import { expect, it } from "vitest";
import { ean13Modules, isbn13Digits } from "./ean13";

it("acepta un ISBN-13 válido con o sin guiones y rechaza los demás", () => {
  expect(isbn13Digits("978-84-376-0494-7")).toBe("9788437604947");
  expect(isbn13Digits("9788437604947")).toBe("9788437604947");
  expect(isbn13Digits("84-376-0494-X")).toBe("9788437604947");
  for (const value of ["978-84-376-0494-8", "84-376-0494-1", "", null, "4006381333931"])
    expect(isbn13Digits(value)).toBeNull();
});

it("codifica los 95 módulos con sus guardas", () => {
  // Vector de referencia de la norma: 4006381333931.
  expect(ean13Modules("4006381333931")).toBe(
    "10100011010100111010111101111010001001011001101010100001010000101000010111010010000101100110101",
  );
});
