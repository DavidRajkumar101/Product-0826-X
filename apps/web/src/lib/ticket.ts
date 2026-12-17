export function ticketReference(id: string): string {
  const normalized = id.replaceAll("-", "");
  if (!/^[0-9a-fA-F]{32}$/.test(normalized)) return "SUP-UNKNOWN";
  return `SUP-${normalized.slice(0, 8).toUpperCase()}`;
}
