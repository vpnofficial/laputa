'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { createServer } = require('node:http');
const { once } = require('node:events');
const { createHandler } = require('../collaboration.cjs');

// Each scenario gets independent browser clients and an in-memory store.
async function createClients(t, verify) {
  const server = createServer(createHandler(null, verify));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => {
    server.close(resolve);
    server.closeIdleConnections?.();
  }));
  const base = `http://127.0.0.1:${server.address().port}/api/social/`;
  function client() {
    let cookie = '';
    return async function call(action = 'state', data = {}, expected = 200, bearer) {
      const response = await fetch(base + action, {
        redirect: 'error',
        headers: {
          'Content-Type': 'application/json',
          ...(cookie ? { Cookie: cookie } : {}),
          ...(bearer ? { Authorization: 'Bearer ' + bearer } : {})
        },
        ...(action === 'state' ? {} : { method: 'POST', body: JSON.stringify(data) })
      });
      const result = await response.json();
      assert.equal(response.status, expected, `${action} returned ${response.status}, expected ${expected}`);
      assert.ok(Number.isFinite(result.serverTime));
      if (expected >= 400) assert.ok(result.error);
      const issued = response.headers.get('set-cookie');
      if (issued) {
        assert.ok(issued.includes('HttpOnly') && issued.includes('SameSite=Strict'));
        cookie = issued.split(';', 1)[0];
      }
      return result;
    };
  }
  return client;
}

async function setup(t) {
  const client = await createClients(t);
  const host = client(), guest = client();
  const { user: owner } = await host('register', { name: 'مینا', username: 'mina', password: randomUUID() });
  const { user: friend } = await guest('register', { name: 'علی', username: 'ali', password: randomUUID() });
  assert.notEqual(owner.id, friend.id);
  async function connect() {
    const sent = await host('request', { id: friend.id });
    assert.deepEqual(sent.sent, [friend]);
    assert.deepEqual((await guest()).incoming, [owner]);
    const accepted = await guest('accept', { id: owner.id });
    assert.deepEqual(accepted.friends, [owner]);
    assert.deepEqual(accepted.incoming, []);
    const state = await host();
    assert.deepEqual(state.friends, [friend]);
    assert.deepEqual(state.sent, []);
  }
  return { host, guest, owner, friend, connect };
}

test('Friends can see and like posts, and only authors can delete them', async t => {
  const { host, guest, owner, friend, connect } = await setup(t);
  assert.deepEqual((await host('search', { username: '@Ali' })).found, friend);
  const message = 'امروز یک فصل خواندم.';
  const [post] = (await host('post', { message })).posts;
  assert.equal(post.author.id, owner.id);
  assert.deepEqual((await guest()).posts, []);
  await connect();
  assert.equal((await guest()).posts[0].message, message);
  const liked = await guest('like', { id: post.id });
  assert.equal(liked.posts[0].liked, true);
  const [visible] = (await host()).posts;
  assert.equal(visible.likes, 1);
  assert.equal(visible.liked, false);
  await guest('delete-post', { id: post.id }, 403);
  assert.equal((await host()).posts[0].id, post.id);
  await host('delete-post', { id: post.id });
  assert.deepEqual((await guest()).posts, []);
  await guest('logout');
  assert.equal((await guest()).user, null);
  await guest('post', { message }, 401);
});

test('Project invitations require acceptance before editing and preserve owner permissions', async t => {
  const { host, guest, owner, friend, connect } = await setup(t);
  await connect();
  const deadline = '2027-02-01';
  const invitation = await host('invite', {
    kind: 'project', title: 'جلسهٔ مطالعه', guests: [friend.id], deadline,
    tasks: [{ title: 'انتخاب فصل', due: '2027-01-20' }]
  });
  const room = invitation.roomId;
  assert.deepEqual(invitation.rooms[0].pending, [friend]);
  const waiting = await guest();
  assert.equal(waiting.invites[0].id, room);
  assert.equal(waiting.invites[0].tasks, undefined);
  assert.deepEqual(waiting.rooms, []);
  await guest('add-task', { room, task: { title: 'مرور' } }, 403);
  const joined = await guest('join', { room });
  assert.deepEqual(joined.invites, []);
  const [project] = joined.rooms;
  assert.deepEqual(project.members, [owner, friend]);
  assert.deepEqual(project.pending, []);
  assert.equal(project.tasks.length, 1);
  const id = project.tasks[0].id;
  await guest('change-task', { room, id, status: 'doing', assignee: friend.id });
  const [shared] = (await host()).rooms[0].tasks;
  assert.equal(shared.status, 'doing');
  assert.equal(shared.assignee, friend.id);
  await guest('delete-task', { room, id }, 403);
  await guest('deadline', { room, deadline: '2027-02-10' }, 403);
  const [unchanged] = (await host()).rooms;
  assert.equal(unchanged.deadline, deadline);
  assert.equal(unchanged.tasks.length, 1);
  await host('change-task', { room, id, status: 'done' });
  assert.equal((await guest()).rooms[0].tasks[0].status, 'done');
  await guest('leave', { room });
  const [remaining] = (await host()).rooms;
  assert.deepEqual(remaining.members, [owner]);
  assert.equal(remaining.tasks[0].assignee, '');
});

test('Both participants see the same focus clock, controlled by the host', async t => {
  const { host, guest, friend, connect } = await setup(t);
  await connect();
  const minutes = 25;
  const { roomId: room } = await host('invite', {
    kind: 'focus', title: 'تمرکز گروهی', guests: [friend.id], minutes
  });
  const control = (command, expected) => host('clock', { room, command }, expected);
  await control('start', 400);
  await guest('join', { room });
  await guest('clock', { room, command: 'start' }, 403);
  const started = await control('start');
  const [running] = started.rooms;
  assert.ok(running.started > 0 && running.started <= started.serverTime);
  assert.equal(running.remaining, minutes * 60000);
  assert.deepEqual((await guest()).rooms[0], running);
  await guest('clock', { room, command: 'pause' }, 403);
  const [paused] = (await control('pause')).rooms;
  assert.equal(paused.started, null);
  assert.ok(paused.remaining >= 0 && paused.remaining <= running.remaining);
  assert.deepEqual((await guest()).rooms[0], paused);
  const [resumed] = (await control('start')).rooms;
  assert.equal(resumed.remaining, paused.remaining);
  assert.ok(resumed.started >= running.started);
  await control('reset');
  const [reset] = (await guest()).rooms;
  assert.equal(reset.started, null);
  assert.equal(reset.remaining, minutes * 60000);
});

test('Supabase uses the verified identity, keeps profiles separate and supports logout', async t => {
  const subject = randomUUID();
  const otherSubject = randomUUID();
  const verify = async value => {
    if (value === 'accepted') return subject;
    if (value === 'second') return otherSubject;
    if (value === 'unverified') return null;
    throw new Error('Verifier diagnostic must stay private');
  };
  const client = await createClients(t, verify);
  const local = client(), cloud = client(), other = client();
  const profile = { username: 'ava', name: 'آوا' };
  const password = randomUUID();
  const { user: owner } = await local('register', { ...profile, password });
  await cloud('supabase', {}, 401);
  const denied = await cloud('supabase', {}, 401, 'invalid');
  assert.doesNotMatch(denied.error, /Verifier diagnostic/);
  await cloud('supabase', {}, 401, 'unverified');
  const first = await cloud('supabase', {}, 200, 'accepted');
  assert.equal(first.needsProfile, true);
  assert.equal((await cloud()).user, null);
  await cloud('supabase', profile, 409, 'accepted');
  assert.equal((await cloud()).user, null);
  assert.deepEqual((await local()).user, owner);
  const unique = { username: 'ava_cloud', name: 'آوا' };
  const registered = await cloud('supabase', unique, 200, 'accepted');
  const expected = { ...unique, id: registered.user.id };
  assert.notEqual(expected.id, owner.id);
  assert.deepEqual(registered.user, expected);
  assert.equal(JSON.stringify(registered).includes(subject), false);
  assert.deepEqual((await cloud()).user, expected);
  assert.deepEqual((await local('search', { username: unique.username })).found, expected);
  await other('supabase', unique, 409, 'second');
  await other('login', { username: unique.username, password }, 401);
  assert.equal((await other()).user, null);
  await cloud('logout');
  assert.equal((await cloud()).user, null);
  const returning = await cloud('supabase', {}, 200, 'accepted');
  assert.deepEqual(returning.user, expected);
  assert.deepEqual((await cloud()).user, expected);
  await local('logout');
  assert.deepEqual((await local('login', { username: profile.username, password })).user, owner);
});

test('Supabase is optional when no verification function is configured', async t => {
  const client = await createClients(t);
  const guest = client();
  await guest('supabase', {}, 503, 'example');
  assert.equal((await guest()).user, null);
});
