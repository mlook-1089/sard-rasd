export type LevelGroup = {
  name: string;
  levels: string[];
};

function cleanText(value: unknown): string {
  return typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
}

/**
 * Keeps the persisted level-group setting predictable: empty rows are removed,
 * a detailed level can only belong to one group, and duplicates are ignored.
 */
export function normalizeLevelGroups(value: unknown): LevelGroup[] {
  if (!Array.isArray(value)) return [];

  const usedNames = new Set<string>();
  const usedLevels = new Set<string>();
  const groups: LevelGroup[] = [];

  for (const raw of value) {
    if (!raw || typeof raw !== 'object') continue;
    const name = cleanText((raw as any).name);
    const nameKey = name.toLocaleLowerCase('ar');
    if (!name || usedNames.has(nameKey)) continue;

    const levels: string[] = [];
    const rawLevels = Array.isArray((raw as any).levels) ? (raw as any).levels : [];
    for (const rawLevel of rawLevels) {
      const level = cleanText(rawLevel);
      const levelKey = level.toLocaleLowerCase('ar');
      if (!level || usedLevels.has(levelKey)) continue;
      usedLevels.add(levelKey);
      levels.push(level);
    }

    if (levels.length === 0) continue;
    usedNames.add(nameKey);
    groups.push({ name, levels });
  }

  return groups;
}

/** Returns the configured aggregate group, otherwise preserves the original level. */
export function groupedLevelName(level: string | null | undefined, value: unknown): string | null {
  const cleanLevel = cleanText(level);
  if (!cleanLevel) return null;
  const levelKey = cleanLevel.toLocaleLowerCase('ar');
  for (const group of normalizeLevelGroups(value)) {
    if (group.levels.some((item) => item.toLocaleLowerCase('ar') === levelKey)) return group.name;
  }
  return cleanLevel;
}
