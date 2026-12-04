export function canonicalJson(value: unknown): string;
export function version(value: unknown): { core: bigint[]; preview: string[] } | null;
export function compare(a: NonNullable<ReturnType<typeof version>>, b: NonNullable<ReturnType<typeof version>>): number;
export const sha256: RegExp;
