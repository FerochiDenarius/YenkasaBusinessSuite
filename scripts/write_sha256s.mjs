import { createHash } from 'node:crypto';
import { createReadStream, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const directory = process.argv[2];
if (!directory) throw new Error('Pass the artifact directory.');
const files = readdirSync(directory).filter(name => name !== 'SHA256SUMS.txt' && statSync(join(directory, name)).isFile()).sort();
if (!files.length) throw new Error('No artifacts to checksum.');
const lines = [];
for (const name of files) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(join(directory, name))) hash.update(chunk);
  lines.push(`${hash.digest('hex')}  ${name}`);
}
writeFileSync(join(directory, 'SHA256SUMS.txt'), `${lines.join('\n')}\n`);
console.log(`Checksummed ${files.length} artifacts in ${directory}`);
