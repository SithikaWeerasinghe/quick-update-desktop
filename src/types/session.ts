export interface Update {
  id: string;
  screenshot: string | null;
  note: string;
}

export interface SessionState {
  updates: Update[];
  summary: string;
}
