const defaultOrder = ['bible', 'main', 'cameras', 'guide'];
const previousOrder = ['main', 'bible', 'cameras', 'guide'];

export function resolveNavigationOrder(saved, migrated) {
  if (!Array.isArray(saved)) return [...defaultOrder];
  const valid = [...new Set(saved.filter(id => defaultOrder.includes(id)))];
  if (!migrated && valid.length === previousOrder.length && valid.every((id, index) => id === previousOrder[index])) return [...defaultOrder];
  return [...valid, ...defaultOrder.filter(id => !valid.includes(id))];
}
