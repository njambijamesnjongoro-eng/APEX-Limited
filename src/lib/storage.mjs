const STORAGE_KEY = "kenya-business-management-system-v1";

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

export function loadState(seedData) {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return clone(seedData);
    }

    const parsed = JSON.parse(raw);
    const base = clone(seedData);
    return {
      ...base,
      ...parsed,
      metadata: {
        ...base.metadata,
        ...parsed.metadata,
        company: {
          ...base.metadata.company,
          ...parsed?.metadata?.company,
        },
      },
      ui: {
        authenticated: false,
        activeModule: "dashboard",
        activeUserId: base.users[0]?.id || "",
        search: "",
        navOpen: false,
        dismissedAlerts: [],
        ...(parsed.ui || {}),
      },
    };
  } catch {
    return clone(seedData);
  }
}

export function saveState(state) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

export function resetState(seedData) {
  const nextState = clone(seedData);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(nextState));
  return nextState;
}
