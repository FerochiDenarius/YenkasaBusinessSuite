import type { BeverageCredential, BeverageLicenseStore } from './beverage-license-store';
const product = 'beverage-water-manufacturing';
export class BeverageLicenseClient {
  private readonly base: URL;
  constructor(base: string, private readonly store: Pick<BeverageLicenseStore,'load'|'save'>,
              private readonly transport: typeof fetch = fetch) {
    this.base = new URL(base);
    if (this.base.protocol !== 'https:' || this.base.username || this.base.password ||
        this.base.search || this.base.hash || this.base.pathname !== '/') throw new Error('Invalid licensing endpoint');
  }
  private async request(path: string, headers: Record<string,string>, method = 'GET') {
    const response = await this.transport(new URL(path,this.base),{
      method, headers, redirect:'error', cache:'no-store', signal:AbortSignal.timeout(10000)
    });
    if (!response.ok) throw new Error('Licensing request rejected: '+response.status);
    return await response.json();
  }
  async enroll(installationId: string, enrollmentCredential: string): Promise<void> {
    if (!/^[a-zA-Z0-9-]{1,128}$/.test(installationId) || !/^[a-f0-9-]{73}$/.test(enrollmentCredential))
      throw new Error('Invalid installation identity');
    if (await this.store.load()) throw new Error('Licensing credential already exists');
    const value = await this.request('/api/v1/licensing/exchange',{
      Authorization:'Bearer '+enrollmentCredential,'X-Installation-Id':installationId
    },'POST');
    if (value?.productCode !== product || typeof value.deviceId !== 'string' ||
        !/^[a-zA-Z0-9-]{1,128}$/.test(value.deviceId) || typeof value.credential !== 'string' ||
        !/^[a-f0-9]{64}$/.test(value.credential)) throw new Error('Invalid licensing response');
    await this.store.save({deviceId:value.deviceId,credential:value.credential});
  }
  async entitlement(): Promise<{valid:boolean;status:string;expiresAt:string}> {
    const credential: BeverageCredential | null = await this.store.load();
    if (!credential) throw new Error('Licensing credential unavailable');
    const value = await this.request('/api/v1/entitlements/'+product,{
      Authorization:'Bearer '+credential.credential,'X-Device-Id':credential.deviceId
    });
    if (value?.deviceId !== credential.deviceId || value.productCode !== product ||
        typeof value.valid !== 'boolean' || typeof value.status !== 'string' ||
        typeof value.expiresAt !== 'string' || !Number.isFinite(Date.parse(value.expiresAt)))
      throw new Error('Invalid entitlement response');
    return {valid:value.valid && ['TRIAL','ACTIVE','GRACE_PERIOD','COMPLIMENTARY'].includes(value.status) &&
      Date.parse(value.expiresAt)>Date.now(),status:value.status,expiresAt:value.expiresAt};
  }
}
