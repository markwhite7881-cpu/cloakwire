/** A stable identity hint only matters when two custom profiles share a name. */
export function duplicateHints(entries: readonly { id?: string | null; label: string }[]) {
  const groups = new Map<string,string[]>();
  for (const { id, label } of entries) {
    if (!id) continue;
    const peers = groups.get(label) ?? [];
    peers.push(id);
    groups.set(label, peers);
  }
  const hints = new Map<string,string>();
  for (const peers of groups.values()) {
    if (peers.length > 1) for (const id of peers) hints.set(id, manualProfileHint(id, peers));
  }
  return hints;
}

/** Local random record identity, never server credentials or a credential hash. */
export function manualProfileHint(id:string,peers:readonly string[]):string{
  let length=Math.min(8,id.length);
  while(length<id.length&&peers.some(other=>other!==id&&other.startsWith(id.slice(0,length))))length++;
  return "#"+id.slice(0,length);
}
