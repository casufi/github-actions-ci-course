// A tiny module for the 01.3 pipeline to test.
export function sum(...numbers) {
  return numbers.reduce((total, n) => total + n, 0);
}
