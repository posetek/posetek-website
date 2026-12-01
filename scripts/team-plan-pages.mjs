// Team plan pages: a deterministic privacy export of locally generated team plans, and the unlisted static page
// tree built from it. This repository is public, so nothing generated is written inside it: the build config
// (random path segment and id key), the exported data and the built pages all live in folders outside Git.
//
//   node scripts/team-plan-pages.mjs init-config <config.json>
//   node scripts/team-plan-pages.mjs build --config <config.json> --local <plan-data-dir> --out <dir> [--full-names]
//
// <plan-data-dir> holds the generator's varsity.json, jv.json and catalog.json. See app/team-plans/README.md.
import { readFile, writeFile, mkdir, lstat, rm, readdir } from 'node:fs/promises';
import { createHash, createHmac, randomBytes, randomInt } from 'node:crypto';
import { resolve, join, relative, isAbsolute, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const repository = fileURLToPath(new URL('../', import.meta.url));
export const SCHEMA = 'posetek-team-plan/1';
export const NAMESPACE = 'plans';
export const TEAMS = ['varsity', 'jv'];
export const SEGMENT = /^[A-Za-z0-9]{16,64}$/;
export const PUBLIC_ID = /^p[a-z2-7]{10}$/;
// A focus note handed to fewer players than this is personal (it follows one player's own answers).
export const NOTE_MIN_PLAYERS = 3;
export const VIDEO_PREFIX = 'https://firebasestorage.googleapis.com/v0/b/kickai-69dd0.firebasestorage.app/o/drillCatalogMedia%2F';
export const BUILD_MARKER = '.team-plan-build';
const KINDS = ['bm', 'strength', 'recovery'];
const DAY_KINDS = ['train', 'game', 'off'];
const VIDEO_TYPES = ['video/mp4', 'video/quicktime'];
const DRILL_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
const DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const SHORT_NAME = /^\S+( \p{Lu}\p{Ll}{0,2}\.)?$/u;
const PERSONAL = /\b(listed out|injur\w*|ill|sick|absent|excused|family|medical|doctor|concussion|suspend\w*)\b/i;
const FORBIDDEN_KEYS = ['grade', 'inputs', 'playerSays', 'email', 'phone', 'guardian', 'parent', 'birthday', 'dob',
  'address', 'hasVideo', 'downloadUrl', 'storagePath', 'otherClips', 'serverMinutes', 'trimmed', 'intent', 'part'];
const SHAPE = {
  top: ['schema', 'team', 'month', 'calendar', 'players', 'videos'],
  day: ['date', 'kind', 'label', 'posetek', 'soft'],
  player: ['id', 'name', 'pos', 'role', 'coach', 'focus', 'sessions'],
  session: ['date', 'type', 'title', 'minutes', 'context', 'equipment', 'blocks'],
  block: ['name', 'items'],
  item: ['drillId', 'name', 'dose', 'note', 'draft'],
  video: ['url', 'type'],
};
const BASE32 = 'abcdefghijklmnopqrstuvwxyz234567';
const BASE62 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

const fail = message => { throw new Error(message); };
const isObj = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const str = value => (typeof value === 'string' ? value : '');
const list = value => (Array.isArray(value) ? value : []);
// Lower case without accents, so "Ramírez" and "ramirez" compare equal.
export const fold = value => String(value ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const escapeRegExp = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const wordIn = (haystack, word) => new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(word)}(?![\\p{L}\\p{N}])`, 'u').test(haystack);
const lettersOf = value => Array.from(value.normalize('NFC')).filter(ch => /\p{L}/u.test(ch));
const inside = (parent, child) => {
  const rel = relative(parent, child);
  return !rel || (!rel.startsWith('..') && !isAbsolute(rel));
};
// Drop undefined fields so the files carry only what the page shows, in a fixed key order.
const clean = object => Object.fromEntries(Object.entries(object).filter(([, value]) => value !== undefined));

export function nameParts(full) {
  const tokens = str(full).normalize('NFC').trim().split(/\s+/).filter(Boolean);
  if (!tokens.length) fail('A player has no name');
  return { first: tokens[0], last: tokens.slice(1).join(' ') };
}

// "Sam Lindqvist" -> "Sam L.". Where two players on a team would read the same, both get one more letter of
// the last name ("Sam Li.", "Sam Lo."), up to three letters and never the whole last name.
export function shortNames(fullNames) {
  const parts = fullNames.map(nameParts);
  const width = parts.map(() => 1);
  const label = i => {
    const letters = lettersOf(parts[i].last);
    if (!letters.length) return parts[i].first;
    const shown = letters.slice(0, width[i]);
    return `${parts[i].first} ${shown[0].toUpperCase()}${shown.slice(1).join('').toLowerCase()}.`;
  };
  for (;;) {
    const groups = new Map();
    parts.forEach((_, i) => {
      const key = fold(label(i));
      groups.set(key, [...(groups.get(key) || []), i]);
    });
    const clashes = [...groups.values()].filter(group => group.length > 1);
    if (!clashes.length) return parts.map((_, i) => label(i));
    for (const group of clashes) {
      for (const i of group) {
        if (width[i] >= 3 || width[i] + 1 >= lettersOf(parts[i].last).length) {
          fail(`Two players on one team cannot be told apart by first name and last initials (row ${i + 1}, ${parts[i].first})`);
        }
        width[i] += 1;
      }
    }
  }
}

// A stable public id: keyed hash of team and local id. Without the key nobody can test a guessed name against it.
export function opaqueId(idKey, team, localId) {
  if (!/^[0-9a-f]{64}$/.test(str(idKey))) fail('The id key must be 64 hex characters');
  if (!str(localId)) fail('A player has no local id');
  const digest = createHmac('sha256', Buffer.from(idKey, 'hex')).update(`${team}\n${localId}`).digest();
  const bits = [...digest.subarray(0, 7)].map(byte => byte.toString(2).padStart(8, '0')).join('');
  let out = 'p';
  for (let i = 0; i < 10; i++) out += BASE32[parseInt(bits.slice(i * 5, i * 5 + 5), 2)];
  return out;
}

// The coach's position line ("CM · alternate DM · Practice player", "No position listed") is the only source of
// a published position: the generator's position fields can carry positions from the player's own form.
export function coachPosition(line) {
  const parts = str(line).split(' · ').map(part => part.trim()).filter(Boolean);
  const role = parts.includes('Practice player') ? 'Practice player' : null;
  if (!parts.length || parts[0] === 'No position listed' || parts[0] === 'Practice player') return { pos: '', role };
  const alternate = parts.find(part => part.startsWith('alternate '));
  return { pos: alternate ? `${parts[0]}/${alternate.slice('alternate '.length).trim()}` : parts[0], role };
}

export function videoUrlOk(url) {
  if (typeof url !== 'string' || !url.startsWith(VIDEO_PREFIX) || /[\s"'<>\\]/.test(url)) return false;
  let parsed;
  try { parsed = new URL(url); } catch { return false; }
  return parsed.protocol === 'https:' && parsed.hostname === 'firebasestorage.googleapis.com' && !parsed.hash &&
    parsed.searchParams.get('alt') === 'media' && /^[0-9a-f-]{36}$/.test(parsed.searchParams.get('token') || '') &&
    [...parsed.searchParams.keys()].every(key => key === 'alt' || key === 'token');
}

const playerSaid = player => list(player.inputs).some(input => isObj(input) && input.from === 'Player');

// Chips given to players who answered nothing come from the coach's listing alone. For a player who did answer,
// only such chips stay; the rest follow his own answers.
function coachOnlyChips(localByTeam) {
  const chips = new Set();
  for (const data of Object.values(localByTeam)) {
    for (const player of list(data.players)) {
      if (!playerSaid(player)) for (const chip of list(player.focus)) chips.add(fold(chip).trim());
    }
  }
  return chips;
}

// Drill notes the team shares (form cues such as "no bouncing"); a note for one or two players is personal.
function teamNotes(data) {
  const who = new Map();
  for (const player of list(data.players)) {
    for (const session of list(player.sessions)) {
      for (const block of list(session.blocks)) {
        for (const item of list(block.items)) {
          const note = str(item?.note).trim();
          if (!note) continue;
          if (!who.has(note)) who.set(note, new Set());
          who.get(note).add(str(player.id));
        }
      }
    }
  }
  return new Set([...who].filter(([note, ids]) => ids.size >= NOTE_MIN_PLAYERS && !PERSONAL.test(note)).map(([note]) => note));
}

// A session context is kept only when it is the team's context for that day and kind (held by more than half
// of those sessions); a context that belongs to one player ("Listed out · no goal needed") is dropped.
function teamContexts(data) {
  const groups = new Map();
  for (const player of list(data.players)) {
    for (const session of list(player.sessions)) {
      const key = `${str(session.date)}|${str(session.type)}`;
      if (!groups.has(key)) groups.set(key, { total: 0, counts: new Map() });
      const group = groups.get(key), context = str(session.context).trim();
      group.total += 1;
      if (context) group.counts.set(context, (group.counts.get(context) || 0) + 1);
    }
  }
  const keep = new Set();
  for (const [key, group] of groups) {
    for (const [context, count] of group.counts) {
      if (count * 2 > group.total && !PERSONAL.test(context)) keep.add(`${key}|${context}`);
    }
  }
  return keep;
}

const tally = (map, key) => map.set(key, (map.get(key) || 0) + 1);
const positiveInt = value => (Number.isInteger(value) && value > 0 && value < 1000 ? value : undefined);

function exportTeam(team, local, catalog, { idKey, fullNames, chips }) {
  if (!isObj(local) || !Array.isArray(local.players) || !Array.isArray(local.calendar)) fail(`${team}: not a team plan file`);
  const notes = teamNotes(local), contexts = teamContexts(local);
  const report = {
    team, players: local.players.length, playerLinesDropped: 0, focusDropped: [], notesDropped: new Map(),
    contextsDropped: new Map(), positionFieldsIgnored: 0, videoless: new Map(),
  };
  const names = fullNames
    ? local.players.map(player => { nameParts(player.name); return str(player.name).normalize('NFC').trim().replace(/\s+/g, ' '); })
    : shortNames(local.players.map(player => player.name));
  const videos = {};
  const players = local.players.map((player, index) => {
    const inputs = list(player.inputs).filter(isObj);
    const coach = inputs.filter(input => input.from === 'Coach').map(input => str(input.text).trim()).filter(Boolean);
    report.playerLinesDropped += inputs.filter(input => input.from === 'Player').length;
    const { pos, role } = coachPosition(coach[1]);
    if ((player.position || player.altPosition) && pos !== [player.position, player.altPosition].filter(Boolean).join('/')) {
      report.positionFieldsIgnored += 1;
    }
    const said = playerSaid(player), focus = [];
    for (const raw of list(player.focus)) {
      const chip = str(raw).trim();
      if (!chip) continue;
      if (!said || chips.has(fold(chip))) focus.push(chip);
      else report.focusDropped.push(chip);
    }
    const sessions = list(player.sessions).filter(isObj).map(session => {
      const context = str(session.context).trim();
      const keepContext = context && contexts.has(`${str(session.date)}|${str(session.type)}|${context}`);
      if (context && !keepContext) tally(report.contextsDropped, context);
      return clean({
        date: session.date,
        type: session.type,
        title: str(session.title).trim() || undefined,
        minutes: positiveInt(session.minutes),
        context: keepContext ? context : undefined,
        equipment: str(session.equipment).trim() || undefined,
        blocks: list(session.blocks).filter(isObj).map(block => ({
          name: str(block.name).trim(),
          items: list(block.items).filter(isObj).map(item => {
            const note = str(item.note).trim(), keepNote = note && notes.has(note);
            if (note && !keepNote) tally(report.notesDropped, note);
            const out = clean({
              drillId: item.drillId, name: str(item.name).trim(), dose: str(item.dose).trim(),
              note: keepNote ? note : undefined, draft: item.draft === true ? true : undefined,
            });
            if (item.hasVideo === true && item.draft !== true) {
              const media = isObj(catalog[item.drillId]) ? catalog[item.drillId] : null;
              if (media && videoUrlOk(media.downloadUrl)) {
                videos[item.drillId] = { url: media.downloadUrl, type: VIDEO_TYPES.includes(media.contentType) ? media.contentType : 'video/mp4' };
              } else {
                report.videoless.set(item.drillId, out.name);
              }
            }
            return out;
          }),
        })),
      });
    });
    return clean({
      id: opaqueId(idKey, team, player.id), name: names[index], pos: pos || undefined, role: role || undefined,
      coach, focus, sessions,
    });
  });
  const calendar = local.calendar.filter(isObj).map(day => {
    const posetek = (Array.isArray(day.posetek) ? day.posetek : [day.posetek]).filter(kind => KINDS.includes(kind));
    return clean({
      date: day.date, kind: day.kind, label: str(day.label).trim() || undefined,
      posetek: posetek.length ? posetek : undefined,
      soft: day.assumed === true || day.unknown === true ? true : undefined,
    });
  });
  const sortedVideos = Object.fromEntries(Object.keys(videos).sort().map(id => [id, videos[id]]));
  const data = { schema: SCHEMA, team: str(local.team).trim(), month: local.month, calendar, players, videos: sortedVideos };
  return { data, report };
}

// Both teams at once: which focus chips are the coach's is learnt from every player who answered nothing.
export function exportPlans(localByTeam, catalog, { idKey, fullNames = false } = {}) {
  if (!isObj(catalog)) fail('The drill catalog is missing');
  const chips = coachOnlyChips(localByTeam);
  const plans = {}, reports = {};
  for (const team of Object.keys(localByTeam)) {
    const { data, report } = exportTeam(team, localByTeam[team], catalog, { idKey, fullNames, chips });
    plans[team] = data;
    reports[team] = {
      ...report,
      notesDropped: Object.fromEntries(report.notesDropped),
      contextsDropped: Object.fromEntries(report.contextsDropped),
      videoless: Object.fromEntries([...report.videoless].sort()),
    };
  }
  return { plans, reports };
}

function walkKeys(value, visit, path = '$') {
  if (Array.isArray(value)) value.forEach((item, i) => walkKeys(item, visit, `${path}[${i}]`));
  else if (isObj(value)) {
    for (const [key, child] of Object.entries(value)) {
      visit(key, `${path}.${key}`);
      walkKeys(child, visit, `${path}.${key}`);
    }
  }
}

function keysWithin(object, allowed, where) {
  if (!isObj(object)) fail(`${where}: expected an object`);
  for (const key of Object.keys(object)) if (!allowed.includes(key)) fail(`${where}: field "${key}" is not published`);
}

const shortText = (value, max, where, optional = true) => {
  if (value === undefined && optional) return;
  if (typeof value !== 'string' || !value.trim() || value.length > max || /[\u0000-\u001f]/.test(value)) fail(`${where}: bad text`);
};

// The published shape, exactly: an unknown field anywhere fails, so a new generator field cannot leak.
export function validatePublicPlan(data, { fullNames = false } = {}) {
  walkKeys(data, (key, path) => {
    if (FORBIDDEN_KEYS.some(forbidden => fold(key) === fold(forbidden))) fail(`${path}: forbidden field`);
  });
  keysWithin(data, SHAPE.top, 'plan');
  for (const key of SHAPE.top) if (!(key in data)) fail(`plan: missing ${key}`);
  if (data.schema !== SCHEMA) fail('plan: unknown schema');
  shortText(data.team, 40, 'plan.team', false);
  if (!MONTH.test(str(data.month))) fail('plan.month: bad month');
  if (!Array.isArray(data.calendar) || data.calendar.length > 31) fail('plan.calendar: bad list');
  data.calendar.forEach((day, i) => {
    const where = `calendar[${i}]`;
    keysWithin(day, SHAPE.day, where);
    if (!DATE.test(str(day.date)) || !DAY_KINDS.includes(day.kind)) fail(`${where}: bad day`);
    shortText(day.label, 80, `${where}.label`);
    if (day.posetek !== undefined && (!Array.isArray(day.posetek) || !day.posetek.length || day.posetek.some(kind => !KINDS.includes(kind)))) fail(`${where}: bad sessions`);
    if (day.soft !== undefined && day.soft !== true) fail(`${where}: bad soft`);
  });
  if (!Array.isArray(data.players)) fail('plan.players: bad list');
  const ids = new Set(), names = new Set(), referenced = new Set();
  data.players.forEach((player, i) => {
    const where = `players[${i}]`;
    keysWithin(player, SHAPE.player, where);
    if (!PUBLIC_ID.test(str(player.id)) || ids.has(player.id)) fail(`${where}: bad or repeated id`);
    ids.add(player.id);
    shortText(player.name, 60, `${where}.name`, false);
    if (!fullNames && !SHORT_NAME.test(player.name)) fail(`${where}: name is not first name and last initial`);
    if (names.has(fold(player.name))) fail(`${where}: repeated name`);
    names.add(fold(player.name));
    shortText(player.pos, 32, `${where}.pos`);
    shortText(player.role, 40, `${where}.role`);
    if (!Array.isArray(player.coach) || !Array.isArray(player.focus) || player.focus.length > 3 || !Array.isArray(player.sessions)) fail(`${where}: bad lists`);
    player.coach.forEach((line, k) => shortText(line, 120, `${where}.coach[${k}]`, false));
    player.focus.forEach((chip, k) => shortText(chip, 40, `${where}.focus[${k}]`, false));
    player.sessions.forEach((session, s) => {
      const at = `${where}.sessions[${s}]`;
      keysWithin(session, SHAPE.session, at);
      if (!DATE.test(str(session.date)) || !KINDS.includes(session.type) || !Array.isArray(session.blocks)) fail(`${at}: bad session`);
      if (session.minutes !== undefined && positiveInt(session.minutes) === undefined) fail(`${at}: bad minutes`);
      for (const key of ['title', 'context', 'equipment']) shortText(session[key], 80, `${at}.${key}`);
      session.blocks.forEach((block, b) => {
        keysWithin(block, SHAPE.block, `${at}.blocks[${b}]`);
        if (typeof block.name !== 'string' || !Array.isArray(block.items)) fail(`${at}.blocks[${b}]: bad block`);
        block.items.forEach((item, k) => {
          const it = `${at}.blocks[${b}].items[${k}]`;
          keysWithin(item, SHAPE.item, it);
          if (!DRILL_ID.test(str(item.drillId))) fail(`${it}: bad drill id`);
          shortText(item.name, 80, `${it}.name`, false);
          shortText(item.dose, 40, `${it}.dose`);
          shortText(item.note, 80, `${it}.note`);
          if (item.draft !== undefined && item.draft !== true) fail(`${it}: bad draft`);
          if (item.draft !== true) referenced.add(item.drillId);
        });
      });
    });
  });
  if (!isObj(data.videos)) fail('plan.videos: bad map');
  for (const [id, video] of Object.entries(data.videos)) {
    keysWithin(video, SHAPE.video, `videos.${id}`);
    if (!DRILL_ID.test(id) || !referenced.has(id)) fail(`videos.${id}: not a drill in this plan`);
    if (!videoUrlOk(video.url) || !VIDEO_TYPES.includes(video.type)) fail(`videos.${id}: bad video`);
  }
  return true;
}

// Fails when anything private survived: a local id, a last name, a player's own line, a forbidden term, or a
// video that is not the catalog's chosen clip for that drill.
export function assertPublicSafe(data, local, catalog, { fullNames = false, forbiddenTerms = [] } = {}) {
  validatePublicPlan(data, { fullNames });
  const published = fold(JSON.stringify(data));
  list(local.players).forEach((player, i) => {
    const id = fold(player.id).trim();
    if (id && published.includes(id)) fail(`A local player id survived (row ${i + 1})`);
    if (!fullNames) {
      const last = fold(nameParts(player.name).last).trim();
      const pieces = new Set([last, ...last.split(/[^\p{L}]+/u).filter(piece => piece.length >= 3)].filter(Boolean));
      for (const piece of pieces) if (wordIn(published, piece)) fail(`A last name survived (row ${i + 1})`);
    }
    for (const input of list(player.inputs)) {
      if (!isObj(input) || input.from !== 'Player') continue;
      const said = fold(input.text).trim();
      for (const piece of [said, ...said.split(' · ').map(part => part.trim())]) {
        if (piece.length >= 8 && published.includes(piece)) fail(`A player's own line survived (row ${i + 1})`);
      }
    }
  });
  for (const term of list(forbiddenTerms)) {
    if (str(term).trim() && wordIn(published, fold(term).trim())) fail('A forbidden term survived');
  }
  for (const [id, video] of Object.entries(data.videos)) {
    if (!isObj(catalog[id]) || catalog[id].downloadUrl !== video.url) fail(`videos.${id}: not the catalog's clip`);
  }
  return true;
}

export async function readConfig(configPath, root = repository) {
  const path = resolve(configPath);
  if (inside(resolve(root), path)) fail('Keep the build config outside the repository');
  const config = JSON.parse(await readFile(path, 'utf8'));
  if (!isObj(config) || config.version !== 1) fail('Unknown build config');
  if (!SEGMENT.test(str(config.segment))) fail('The build config needs a random path segment of 16 or more letters and digits');
  if (!/^[0-9a-f]{64}$/.test(str(config.idKey))) fail('The build config needs a 64-hex id key');
  if (config.forbiddenTerms !== undefined && (!Array.isArray(config.forbiddenTerms) || config.forbiddenTerms.some(term => typeof term !== 'string'))) {
    fail('forbiddenTerms must be a list of words');
  }
  return { segment: config.segment, idKey: config.idKey, forbiddenTerms: config.forbiddenTerms || [] };
}

// Generated once: a 16-character path segment (about 95 bits) and the id key. Never overwritten.
export async function initConfig(configPath, root = repository) {
  const path = resolve(configPath);
  if (inside(resolve(root), path)) fail('Keep the build config outside the repository');
  let segment = '';
  for (let i = 0; i < 16; i++) segment += BASE62[randomInt(BASE62.length)];
  const config = { version: 1, segment, idKey: randomBytes(32).toString('hex'), forbiddenTerms: [] };
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  await writeFile(path, JSON.stringify(config, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  return path;
}

async function prepareOutput(out) {
  let entries;
  try { entries = await readdir(out); } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    await mkdir(out, { recursive: true, mode: 0o700 });
    return;
  }
  if (!entries.length) return;
  if (!entries.includes(BUILD_MARKER)) fail('The output folder is not empty and holds no earlier plan build');
  const info = await lstat(join(out, 'site')).catch(() => null);
  if (info && info.isSymbolicLink()) fail('The output site folder is a link');
  for (const name of ['site', 'export-report.json', 'links.txt']) await rm(join(out, name), { recursive: true, force: true });
}

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

export async function buildPages({ configPath, localDir, outDir, fullNames = false, root = repository, origin = 'https://posetek.net' }) {
  if (typeof fullNames !== 'boolean') fail('fullNames must be true or false');
  const config = await readConfig(configPath, root);
  const out = resolve(outDir);
  if (inside(resolve(root), out) || inside(out, resolve(root))) fail('Write the built pages outside the repository');
  const source = join(root, 'app/team-plans');
  const local = {}, inputs = {};
  for (const team of TEAMS) {
    const bytes = await readFile(join(localDir, `${team}.json`));
    inputs[`${team}.json`] = sha256(bytes);
    local[team] = JSON.parse(bytes);
  }
  const catalogBytes = await readFile(join(localDir, 'catalog.json'));
  inputs['catalog.json'] = sha256(catalogBytes);
  const catalog = JSON.parse(catalogBytes);
  const { plans, reports } = exportPlans(local, catalog, { idKey: config.idKey, fullNames });
  for (const team of TEAMS) assertPublicSafe(plans[team], local[team], catalog, { fullNames, forbiddenTerms: config.forbiddenTerms });

  const template = await readFile(join(source, 'index.html'), 'utf8');
  if (!template.includes('{{BASE}}')) fail('The page template lost its base placeholder');
  const base = `/${NAMESPACE}/${config.segment}/`;
  const html = template.split('{{BASE}}').join(base);
  await prepareOutput(out);
  const pages = join(out, 'site', NAMESPACE, config.segment);
  const files = new Map([
    ['varsity/index.html', Buffer.from(html)],
    ['jv/index.html', Buffer.from(html)],
    ['plan.css', await readFile(join(source, 'plan.css'))],
    ['plan.js', await readFile(join(source, 'plan.js'))],
    ...TEAMS.map(team => [`data/${team}.json`, Buffer.from(JSON.stringify(plans[team]) + '\n')]),
  ]);
  for (const [name, bytes] of files) {
    const target = join(pages, name);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, bytes, { flag: 'wx' });
  }
  const manifest = [...files].map(([name, bytes]) => ({ path: name, sha256: sha256(bytes), size: bytes.length }));
  const report = { schema: SCHEMA, fullNames, inputs, files: manifest, teams: reports };
  await writeFile(join(out, 'export-report.json'), JSON.stringify(report, null, 2) + '\n', { mode: 0o600 });
  await writeFile(join(out, 'links.txt'), TEAMS.map(team => `${origin}${base}${team}/`).join('\n') + '\n', { mode: 0o600 });
  await writeFile(join(out, BUILD_MARKER), 'team plan pages build output\n', { mode: 0o600 });
  return { site: join(out, 'site'), files: manifest, reports };
}

function parseArgs(args) {
  const options = {};
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--full-names') options.fullNames = true;
    else if (['--config', '--local', '--out'].includes(arg) && args[i + 1]) options[arg.slice(2)] = args[++i];
    else fail(`Unknown argument: ${arg}`);
  }
  return options;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [command, ...rest] = process.argv.slice(2);
  if (command === 'init-config' && rest.length === 1) {
    const path = await initConfig(rest[0]);
    console.log(`[team-plans] Wrote a new build config (mode 600): ${path}`);
  } else if (command === 'build') {
    const options = parseArgs(rest);
    if (!options.config || !options.local || !options.out) fail('Use: build --config <config.json> --local <plan-data-dir> --out <dir> [--full-names]');
    const result = await buildPages({ configPath: options.config, localDir: options.local, outDir: options.out, fullNames: options.fullNames === true });
    for (const [team, report] of Object.entries(result.reports)) {
      console.log(`[team-plans] ${team}: ${report.players} players; dropped ${report.playerLinesDropped} player lines, ` +
        `${report.focusDropped.length} focus chips, ${Object.values(report.notesDropped).reduce((a, b) => a + b, 0)} personal notes, ` +
        `${Object.values(report.contextsDropped).reduce((a, b) => a + b, 0)} personal contexts; no video for ${Object.keys(report.videoless).join(', ') || 'none'}`);
    }
    console.log(`[team-plans] Built ${result.files.length} files under ${result.site}. Links and the export report are beside it (mode 600).`);
  } else {
    fail('Use: init-config <config.json> | build --config <config.json> --local <plan-data-dir> --out <dir> [--full-names]');
  }
}
