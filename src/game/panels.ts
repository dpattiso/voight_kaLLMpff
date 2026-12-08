// The examiner's panels sit over the scene. Any of them can be folded down to
// its title bar to get it out of the way, and stays folded until it is opened
// again, across reloads.

export type PanelId = 'dossier' | 'cards' | 'talk';
export const PANELS: PanelId[] = ['dossier', 'cards', 'talk'];

const STORAGE_KEY = 'vk-panels';

/** Which panels were left folded down. Anything unreadable or unknown is ignored. */
export function loadMinimised(storage: Pick<Storage, 'getItem'> = localStorage): Set<PanelId> {
  try {
    const saved: unknown = JSON.parse(storage.getItem(STORAGE_KEY) ?? '[]');
    return new Set(Array.isArray(saved) ? PANELS.filter((id) => saved.includes(id)) : []);
  } catch {
    return new Set();
  }
}

export function saveMinimised(minimised: ReadonlySet<PanelId>, storage: Pick<Storage, 'setItem'> = localStorage): void {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(PANELS.filter((id) => minimised.has(id))));
  } catch {
    // storage unavailable (private mode): the panels simply open again next time
  }
}

/** Fold a panel down, or open it again. Returns whether it is now folded. */
export function toggleMinimised(minimised: Set<PanelId>, id: PanelId): boolean {
  if (minimised.delete(id)) return false;
  minimised.add(id);
  return true;
}
