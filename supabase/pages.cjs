'use strict';
// Regenerate the three public assets when the project or SDK changes.
// Pages publishes main directly, without running npm or reading .env.local.
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');

function pagesConfig(env) {
  const url = (env.NEXT_PUBLIC_SUPABASE_URL || '').trim().replace(/\/$/, '');
  const publishable = (env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || '').trim();
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url) || !/^sb_publishable_[\w-]+$/.test(publishable)) {
    throw new Error('Expected a Supabase project URL and sb_publishable_ browser key. No public files were changed.');
  }
  return {site: 'https://vpnofficial.github.io/laputa/', url, publishable};
}

if (require.main === module) {
  for (const name of ['.env.local','.env']) {
    const file = path.join(root, name);
    if (fs.existsSync(file)) process.loadEnvFile(file);
  }
  const config = pagesConfig(process.env);
  const sdk = path.join(root, 'node_modules/@supabase/supabase-js');
  const vendor = path.join(root, 'vendor');
  fs.mkdirSync(vendor, {recursive:true});
  fs.copyFileSync(path.join(sdk, 'dist/umd/supabase.js'), path.join(vendor, 'supabase.js'));
  fs.copyFileSync(path.join(sdk, 'LICENSE'), path.join(vendor, 'supabase-LICENSE.txt'));
  fs.writeFileSync(path.join(__dirname, 'public.json'), JSON.stringify(config, null, 2)+'\n');
  console.log('Prepared supabase/public.json and vendor/supabase assets for', config.site);
}

module.exports = pagesConfig;
