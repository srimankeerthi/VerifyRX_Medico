export async function shortHash(input: string): Promise<string> {
  const data = new TextEncoder().encode(input.slice(0, 8000));
  const buf = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
    .slice(0, 32);
}

export async function medicineHash(
  medicineId: string,
  manufacturer: string,
  batchNumber: string,
  expiryDate: string,
): Promise<string> {
  const canonical = [medicineId, manufacturer, batchNumber, expiryDate]
    .map((value) => value.trim())
    .join("|");
  const data = new TextEncoder().encode(canonical);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}
