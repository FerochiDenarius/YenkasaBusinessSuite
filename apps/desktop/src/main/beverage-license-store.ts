import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export interface LicenseEncryption {
  isEncryptionAvailable(): boolean;
  encryptString(value: string): Buffer;
  decryptString(value: Buffer): string;
}
export interface BeverageCredential {
  deviceId: string;
  credential: string;
}
function validate(value: unknown): BeverageCredential {
  if (!value || typeof value !== 'object') throw new Error('Invalid licensing credential');
  const v = value as Partial<BeverageCredential>;
  if (typeof v.deviceId !== 'string' || !/^[a-zA-Z0-9-]{1,128}$/.test(v.deviceId) ||
      typeof v.credential !== 'string' || !/^[a-f0-9]{64}$/.test(v.credential)) {
    throw new Error('Invalid licensing credential');
  }
  return {deviceId:v.deviceId, credential:v.credential};
}
export class BeverageLicenseStore {
  private readonly path: string;
  constructor(private readonly directory: string, private readonly workspaceId: string,
              private readonly encryption: LicenseEncryption) {
    if (!workspaceId) throw new Error('Workspace identity required');
    this.path = join(directory, 'beverage-license.enc');
  }
  private requireEncryption() {
    if (!this.encryption.isEncryptionAvailable()) throw new Error('Secure credential storage unavailable');
  }
  async save(value: BeverageCredential): Promise<void> {
    this.requireEncryption();
    const credential = validate(value);
    const encrypted = this.encryption.encryptString(JSON.stringify({workspaceId:this.workspaceId,...credential}));
    await mkdir(this.directory,{recursive:true});
    const temporary = this.path + '.' + randomUUID() + '.tmp';
    try {
      await writeFile(temporary, encrypted, {mode:0o600,flag:'wx'});
      await rename(temporary,this.path);
    } finally { await rm(temporary,{force:true}); }
  }
  async load(): Promise<BeverageCredential | null> {
    this.requireEncryption();
    let encrypted: Buffer;
    try { encrypted = await readFile(this.path); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw error;
    }
    const value = JSON.parse(this.encryption.decryptString(encrypted));
    if (value?.workspaceId !== this.workspaceId) throw new Error('Licensing workspace mismatch');
    return validate(value);
  }
}
