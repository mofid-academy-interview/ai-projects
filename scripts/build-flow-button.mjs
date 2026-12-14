import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { build } from 'esbuild';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { pathToFileURL } from 'node:url';

const temporary = await mkdtemp('.flow-build-');
try {
  const outfile = temporary + '/component.mjs';
  await build({ entryPoints: ['src/components/ui/flow-button.tsx'], bundle: true, packages: 'external',
    jsx: 'automatic', platform: 'node', format: 'esm', outfile });
  const { FlowButtonChrome } = await import(pathToFileURL(outfile).href);
  const chrome = renderToStaticMarkup(createElement(FlowButtonChrome));
  await writeFile('docs/flow-chrome.js', 'export const flowChrome = ' + JSON.stringify(chrome) + ';\n');
} finally {
  await rm(temporary, { recursive: true, force: true });
}
