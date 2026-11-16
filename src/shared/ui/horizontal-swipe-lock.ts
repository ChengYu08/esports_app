export function createHorizontalSwipeLock() {
  const owners = new Set<symbol>();
  return {
    acquire(owner: symbol) {
      const wasUnlocked = owners.size === 0;
      owners.add(owner);
      return wasUnlocked;
    },
    release(owner: symbol) {
      return owners.delete(owner) && owners.size === 0;
    },
  };
}
