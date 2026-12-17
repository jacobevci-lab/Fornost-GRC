// Single-use loopback certificates. Only the test browser trusts this SPKI.
import { execFileSync } from 'node:child_process';
import { X509Certificate, createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export function createQaTls() {
  const dir = mkdtempSync(join(tmpdir(), 'fornost-tls-'));
  const key = join(dir, 'key.pem'), cert = join(dir, 'cert.pem');
  try {
    execFileSync('openssl', ['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:P-256',
      '-nodes', '-days', '1', '-subj', '/CN=127.0.0.1', '-addext', 'subjectAltName=IP:127.0.0.1',
      '-keyout', key, '-out', cert], {stdio: 'pipe'});
    return readQaTls(cert, key);
  } finally {
    rmSync(dir, {recursive: true, force: true});
  }
}

export function readQaTls(certPath, keyPath) {
  const cert = readFileSync(certPath), key = readFileSync(keyPath);
  const spki = new X509Certificate(cert).publicKey.export({type: 'spki', format: 'der'});
  const pin = createHash('sha256').update(spki).digest('base64');
  return {options: {cert, key, minVersion: 'TLSv1.2'}, args: ['--ignore-certificate-errors-spki-list=' + pin]};
}
