export type UpdateRelease = {
  version: string;
  notes: string;
  size: number;
};

export type UpdateState = {
  current: string;
  phase: 'checking' | 'current' | 'available' | 'downloading' | 'verifying' | 'installing' | 'error' | 'unavailable';
  release?: UpdateRelease;
  percent?: number;
  message?: string;
};
