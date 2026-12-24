// Small key-value store for the leaderboard. Uses Postgres when DATABASE_URL
// is set (the `pg` package is optional); otherwise keeps data in memory, so
// the board resets when the free server sleeps.
export class Store {
  constructor(url) {
    this.mem = new Map();
    this.ready = url ? this.connect(url) : Promise.resolve(false);
  }

  async connect(url) {
    try {
      const { default: pg } = await import('pg');
      this.pool = new pg.Pool({ connectionString: url, ssl: { rejectUnauthorized: false }, max: 2 });
      await this.pool.query('create table if not exists mc_kv (k text primary key, v jsonb not null, updated timestamptz default now())');
      console.log('store: postgres ready');
      return true;
    } catch (e) {
      console.log('store: memory only (' + e.message + ')');
      this.pool = null;
      return false;
    }
  }

  async load(k) {
    await this.ready;
    if (this.pool) {
      try {
        const r = await this.pool.query('select v from mc_kv where k = $1', [k]);
        return r.rows[0] ? r.rows[0].v : null;
      } catch {
        return null;
      }
    }
    return this.mem.get(k) || null;
  }

  async save(k, v) {
    await this.ready;
    if (this.pool) {
      try {
        await this.pool.query('insert into mc_kv (k, v) values ($1, $2) on conflict (k) do update set v = $2, updated = now()', [k, JSON.stringify(v)]);
      } catch {
        /* keep playing */
      }
      return;
    }
    this.mem.set(k, v);
  }
}
