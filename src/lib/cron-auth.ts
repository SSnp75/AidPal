// Checks the bearer secret that protects cron-only routes. The loop visits every character of both
// strings, so a wrong token takes as long to reject as a right one takes to accept.
export function isAuthorizedCron(authorization: string | null, secret: string | undefined): boolean {
  if (!secret || !authorization) return false;
  const expected = `Bearer ${secret}`;
  let diff = authorization.length ^ expected.length;
  const length = Math.max(authorization.length, expected.length);
  for (let i = 0; i < length; i++) {
    diff |= (authorization.charCodeAt(i) || 0) ^ (expected.charCodeAt(i) || 0);
  }
  return diff === 0;
}
