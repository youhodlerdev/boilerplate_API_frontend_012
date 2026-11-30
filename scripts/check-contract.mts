import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { legalAcceptances, legalDocument, legalRequirements } from '../backend/schemas.js';
import { conversionPreview, network, page, readiness } from '../backend/wallet-schemas.js';

// An explicit network check, separate from builds and deterministic unit tests.
const args = process.argv.slice(2);
if (args.length && (args.length !== 2 || args[0] !== '--file')) {
  throw new Error('Usage: npm run contract:check [-- --file /path/to/export.json]');
}
const source = args[0] === '--file'
  ? args[1]
  : 'https://business-api-docs.youhodler.com/openapi.json';
let bytes: Buffer;
if (args[0] === '--file') {
  bytes = await readFile(source);
} else {
  const response = await fetch(source, { signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`Contract download failed: HTTP ${response.status}`);
  bytes = Buffer.from(await response.arrayBuffer());
}
const contract = JSON.parse(bytes.toString('utf8'));
if (!contract.openapi?.startsWith('3.') || !contract.paths || !contract.info?.version) {
  throw new Error('Expected an OpenAPI 3 document with paths and version');
}
let count = 0;
function walk(value: unknown): void {
  if (!value || typeof value !== 'object') return;
  if ('$ref' in value && typeof value.$ref === 'string') {
    if (!value.$ref.startsWith('#/')) throw new Error('External reference requires a bundled export');
    let target = contract;
    for (const key of value.$ref.slice(2).split('/').map(x => decodeURIComponent(x).replaceAll('~1', '/').replaceAll('~0', '~'))) {
      if (!target || typeof target !== 'object' || !Object.hasOwn(target, key)) {
        throw new Error(`Unresolved reference: ${value.$ref}`);
      }
      target = target[key];
    }
    count++;
  }
  for (const child of Object.values(value)) walk(child);
}
walk(contract);
function responseExample(path: string, method: 'get' | 'post', status = '200') {
  const content = contract.paths[path]?.[method]?.responses?.[status]?.content?.['application/json'];
  const example = content?.example ?? content?.schema?.examples?.[0];
  if (!example) throw new Error(`Published example missing: ${method.toUpperCase()} ${path}`);
  return example;
}
conversionPreview.parse(responseExample('/conversions/preview', 'post'));
const networkPage = page(network);
networkPage.parse(responseExample('/available-crypto-networks', 'get'));
networkPage.parse(responseExample('/eligible-crypto-networks', 'get'));
readiness.parse(responseExample('/funding-routes/readiness', 'get'));
legalRequirements.parse(responseExample('/legal/requirements', 'get'));
legalDocument.parse(responseExample('/legal/documents/{code}', 'get'));
legalAcceptances.parse(responseExample('/legal/acceptances', 'post', '201'));
const signupOperations = {
  '/clients': ['get', 'post'],
  '/users': ['get', 'post'],
  '/users/{user_id}': ['get'],
  '/roles/{role_id}': ['get'],
  '/role-assignments': ['get', 'post'],
  '/users/{user_id}/federation-binding': ['post'],
};
for (const [path, methods] of Object.entries(signupOperations)) {
  for (const method of methods) {
    const operation = contract.paths[path]?.[method];
    if (!operation) throw new Error(`Wallet signup requires ${method.toUpperCase()} ${path}`);
    if (method === 'post') {
      const parameters = operation.parameters.map((parameter: { $ref?: string; name?: string }) =>
        parameter.$ref ? contract.components.parameters[parameter.$ref.split('/').at(-1)!] : parameter
      );
      if (!parameters.some((parameter: { in: string; name: string }) =>
        parameter.in === 'header' && parameter.name.toLowerCase() === 'idempotency-key'
      )) throw new Error(`Wallet signup requires Idempotency-Key on POST ${path}`);
    }
  }
}
console.log(JSON.stringify({
  source,
  checkedAt: new Date().toISOString(),
  version: contract.info.version,
  paths: Object.keys(contract.paths).length,
  resolvedReferences: count,
  sha256: createHash('sha256').update(bytes).digest('hex'),
  conversionPreview: 'compatible',
  depositDiscovery: 'compatible',
  legalAgreements: 'compatible',
  walletSignup: 'operations and idempotency headers present',
}, null, 2));
