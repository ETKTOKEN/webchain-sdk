export interface PqcSigningContext {
  chainId: number;
  userId: number;
  wallet: string;
  credentialId: string;
  credentialVersion: number;
  policyVersion: number;
}

export interface PqcAuthorizationRequest {
  jsonrpc: '2.0';
  id: number;
  method: 'etk_pqcAuthorizeRawTransaction';
  params:
    | { version: 1; action: 'prepare'; rawTx: string }
    | { version: 1; action: 'submit'; rawTx: string; authorizationId: string; proof: string; otp?: string };
}

export interface PqcAuthorizationHandle {
  readonly authorizationId: string;
}

export type PqcAuthorizationResult =
  | { status: 'pending_otp'; authorizationId: string }
  | { status: 'confirmed'; authorizationId: string; txHash: string };

export interface PqcClientOptions {
  send(request: PqcAuthorizationRequest): unknown | Promise<unknown>;
  sign(envelope: Uint8Array): Uint8Array | Promise<Uint8Array>;
  expected: PqcSigningContext;
  now?(): number;
}

export interface PqcClient {
  prepare(rawTx: string): Promise<PqcAuthorizationHandle>;
  submit(handle: PqcAuthorizationHandle, otp?: string): Promise<PqcAuthorizationResult>;
}

export function createPqcClient(options: PqcClientOptions): Readonly<PqcClient>;
