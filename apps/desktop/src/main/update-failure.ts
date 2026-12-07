export function classifyUpdateFailure(error: unknown, stage: string) {
  const direct = error && typeof error === 'object' && 'code' in error ? String(error.code) : '';
  const cause = error && typeof error === 'object' && 'cause' in error ? error.cause : undefined;
  const nested = cause && typeof cause === 'object' && 'code' in cause ? String(cause.code) : '';
  const code = direct || nested;
  if (code === 'INVALID_METADATA') return { code: 'INVALID_METADATA', message: 'The update service returned invalid metadata. Contact Yenkasa support.' };
  const message = error instanceof Error ? error.message : '';
  if (code === 'ERR_UPDATER_INVALID_SIGNATURE')
    return { code: 'SIGNATURE_INVALID', message: 'Windows could not verify the installer signature or expected publisher. Contact Yenkasa support; do not bypass Windows security.' };
  if (message === 'The release signature could not be verified.')
    return { code: 'SIGNATURE_INVALID', message: 'The signed update manifest could not be verified. Contact Yenkasa support.' };
  if (code === 'ERR_CHECKSUM_MISMATCH' || code === 'ERR_UPDATER_CHECKSUM_MISMATCH' ||
      message === 'The downloaded installer does not match the authenticated release hashes.' ||
      message === 'The downloaded installer size does not match the authenticated release.')
    return { code: 'HASH_MISMATCH', message: 'The downloaded installer failed integrity verification. Check again to retry.' };
  if (code === 'ENOSPC') return { code: 'DISK_SPACE', message: 'There is insufficient disk space for the update. Free some space and retry.' };
  if (code === 'EACCES' || code === 'EPERM') return { code: 'ACCESS_DENIED', message: 'Windows denied access during the update. Contact your administrator or Yenkasa support.' };
  if (stage === 'backend_shutdown' || stage === 'backend_recovery')
    return { code: 'BACKEND_FAILURE', message: 'The local service could not be prepared or recovered. Contact Yenkasa support if the application is unavailable.' };
  if (stage === 'installer_handoff')
    return { code: 'HANDOFF_FAILURE', message: 'The installer could not be started. Check again to retry.' };
  if (['ECONNRESET','ECONNREFUSED','ENOTFOUND','ETIMEDOUT','EAI_AGAIN','UND_ERR_CONNECT_TIMEOUT','UND_ERR_SOCKET','UND_ERR_HEADERS_TIMEOUT','UND_ERR_BODY_TIMEOUT'].includes(code) ||
      (error instanceof Error && ['TimeoutError','AbortError'].includes(error.name)))
    return { code: 'NETWORK', message: 'The update connection failed or timed out. Check your connection and retry.' };
  if (/^HTTP_ERROR_[45][0-9]{2}$/.test(code) || message === 'Could not reach the update service.')
    return { code: 'HTTP_ERROR', message: 'The update service returned an error. Check again later.' };
  return { code: 'UNKNOWN', message: 'The update could not be completed. Check again to retry or contact Yenkasa support.' };
}
