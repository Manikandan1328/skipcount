const KEY = "skipcount_sessions";

export function loadSessions() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) || [];
  } catch {
    return [];
  }
}

export function saveSession(session) {
  const all = loadSessions();
  all.unshift(session); // puthusu mela
  localStorage.setItem(KEY, JSON.stringify(all.slice(0, 20))); // last 20 mattum
}