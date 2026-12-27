'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {PGlite} = require('@electric-sql/pglite');
const dir = path.resolve(__dirname, '../../supabase/migrations');
async function migrate(db) {
  for(const file of fs.readdirSync(dir).filter(f=>f.endsWith('.sql')).sort()) {
    try { await db.exec(fs.readFileSync(path.join(dir,file),'utf8')); }
    catch(error) { throw new Error(file+' at '+error.position+': '+error.message+' '+(error.where||''),{cause:error}); }
  }
}
async function database() {
  const db = new PGlite();
  // Only model the roles, request identity and Storage tables provided by Supabase.
  await db.exec(`
    create role authenticated; create role anon; create schema auth; create schema storage;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    grant usage on schema auth,storage,public to authenticated,anon;
    create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects(bucket_id text, name text); alter table storage.objects enable row level security;
    grant select,insert,delete on storage.objects to authenticated;
  `);
  await migrate(db);
  return db;
}
module.exports = {database,migrate};
