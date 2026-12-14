// The landing page's facts, read once from the sources when the site builds; a source that no longer gives one
// fails the build here, naming the file.
import installationDoc from '../../../docs/installation.md?raw';
import setupDoc from '../../../docs/setup.md?raw';
import agentsDoc from '../../../docs/agents.md?raw';
import faqDoc from '../../../docs/faq.md?raw';
import cliPackage from '../../../packages/cli/package.json?raw';
import { checkInstallPackage, initCommand, installCommand, installedPackage, FEATURED_AGENTS, featuredAgents, packageFacts, supportedAgents } from './facts.js';
import { readFaq } from './faq.js';
import { SIDEBAR_ORDER, docUrl } from './sidebar.js';
import { readSource } from './source.js';

export const pkg = packageFacts(cliPackage);
export const install = installCommand(installationDoc);
checkInstallPackage(install, pkg);
export const init = initCommand(setupDoc);
export const faq = readFaq(faqDoc);
export const agents = featuredAgents(supportedAgents(agentsDoc), FEATURED_AGENTS);
/** The package as the install command names it, which the check above holds equal to package.json. */
export const npmPackage = installedPackage(install);

const docs = import.meta.glob<string>('../../../docs/*.md', { query: '?raw', import: 'default', eager: true });

/** Every doc page, titled from its first heading, in sidebar order. */
export const docLinks = SIDEBAR_ORDER.map(name => {
  const md = docs[`../../../docs/${name}.md`];
  if (md === undefined) throw new Error(`docs/${name}.md is in SIDEBAR_ORDER but does not exist`);
  const { title } = readSource(md, `docs/${name}.md`);
  return { title, href: docUrl(name) };
});
