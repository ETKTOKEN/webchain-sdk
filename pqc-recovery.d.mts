export interface ValidatorBackupIdentity {
  wallet: string;
  keySha256: string;
}
export interface ValidatorBrowserBackupSigner extends ValidatorBackupIdentity {
  sign(envelope: Uint8Array): Uint8Array;
  close(): void;
}
export function restoreValidatorBrowserBackup(text: string, passphrase: string,
  expected: ValidatorBackupIdentity): Promise<Readonly<ValidatorBrowserBackupSigner>>;
