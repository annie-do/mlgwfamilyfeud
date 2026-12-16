import { DurableObject } from 'cloudflare:workers';

const roomPattern = /^[a-f0-9]{24}$/;
const playerPattern = /^[a-f0-9]{32}$/;
const duration = 8 * 60 * 60 * 1000;
const error = (message, status) => Response.json({ error: message }, { status });

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin');
    const headers = {
      'Access-Control-Allow-Origin': env.PAGES_ORIGIN,
      'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type',
      'Cache-Control': 'no-store',
    };
    if (origin !== env.PAGES_ORIGIN) return error('Open check-in from the GitHub Pages game.', 403);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });

    const [, room, action = '', player = '', extra] = new URL(request.url).pathname.split('/');
    let result;
    if (!roomPattern.test(room) || extra !== undefined || !['', 'players', 'teams'].includes(action)) {
      result = error('Check-in link not found.', 404);
    } else if (request.method === 'POST' && !action && (
      !env.HOST_PASSWORD || request.headers.get('Authorization') !== `Bearer ${env.HOST_PASSWORD}`
    )) {
      result = error('The host password is incorrect or has not been configured.', 403);
    } else if (player && !playerPattern.test(player)) {
      result = error('Check-in link not found.', 404);
    } else {
      result = await env.ROOMS.getByName(room).fetch(request);
    }
    return new Response(result.body, { status: result.status, headers: { ...Object.fromEntries(result.headers), ...headers } });
  },
};

export class CheckInRoom extends DurableObject {
  async fetch(request) {
    const [, , action = '', player = ''] = new URL(request.url).pathname.split('/');
    const method = request.method;
    const authorization = request.headers.get('Authorization');
    const storage = this.ctx.storage;
    const sql = storage.sql;
    if (method === 'POST' && !action) {
      let data;
      try { data = await request.json(); } catch { return error('Invalid check-in request.', 400); }
      if (!/^[a-f0-9]{64}$/.test(data?.hostToken)) return error('Invalid host token.', 400);
      const existing = await storage.get('hostToken');
      if (existing) return existing === data.hostToken ? Response.json({ open: true }) : error('Check-in already exists.', 409);
      sql.exec('CREATE TABLE IF NOT EXISTS players (id TEXT PRIMARY KEY, name TEXT NOT NULL, team TEXT, processed INTEGER NOT NULL DEFAULT 0)');
      await storage.put('hostToken', data.hostToken);
      await storage.setAlarm(Date.now() + duration);
      return Response.json({ open: true }, { status: 201 });
    }

    const hostToken = await storage.get('hostToken');
    if (!hostToken) return error('This check-in is closed. Ask the host for the current QR code.', 404);
    const isHost = authorization === `Bearer ${hostToken}`;
    if (method === 'GET' && !action) return Response.json({ open: true });
    if (method === 'GET' && action === 'players' && player) {
      const record = sql.exec('SELECT team, processed FROM players WHERE id = ?', player).toArray()[0];
      return record ? Response.json({ ...record, processed: Boolean(record.processed) }) : error('Player not found.', 404);
    }
    if (method === 'POST' && action === 'players' && player) {
      let data;
      try { data = await request.json(); } catch { return error('Invalid check-in request.', 400); }
      const name = typeof data?.name === 'string' ? data.name.trim() : '';
      if (!name || name.length > 60) return error('Enter a name between 1 and 60 characters.', 400);
      const existing = sql.exec('SELECT id FROM players WHERE id = ?', player).toArray()[0];
      if (!existing && sql.exec('SELECT COUNT(*) AS count FROM players').one().count >= 500) {
        return error('Check-in is full. Ask the host to add you.', 409);
      }
      sql.exec('INSERT OR IGNORE INTO players (id, name) VALUES (?, ?)', player, name);
      return Response.json({ checkedIn: true });
    }

    if (!isHost) return error('Host authorization is required.', 403);
    if (method === 'GET' && action === 'players' && !player) {
      return Response.json(sql.exec('SELECT id, name, 1 - processed AS pending FROM players ORDER BY rowid').toArray());
    }
    if (method === 'POST' && action === 'teams' && !player) {
      let data;
      try { data = await request.json(); } catch { return error('Invalid check-in request.', 400); }
      if (!Array.isArray(data) || data.length > 500) return error('Invalid assignments.', 400);
      storage.transactionSync(() => {
        for (const entry of data) {
          if (playerPattern.test(entry?.id) && (entry.team === null || typeof entry.team === 'string' && entry.team.length <= 24)) {
            sql.exec('UPDATE players SET team = ?, processed = 1 WHERE id = ? AND (processed = 0 OR team IS NOT ?)', entry.team, entry.id, entry.team);
          }
        }
      });
      return Response.json({ updated: true });
    }
    if (method === 'DELETE' && !action) {
      await this.alarm();
      await storage.deleteAlarm();
      return Response.json({ closed: true });
    }
    return error('Check-in link not found.', 404);
  }

  async alarm() {
    this.ctx.storage.sql.exec('DROP TABLE IF EXISTS players');
    await this.ctx.storage.deleteAll();
  }
}
