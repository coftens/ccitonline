import { randomBytes } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { INVITATION_REQUIRED_SECONDS, REGISTRATION_GIFT, INVITED_REGISTRATION_BONUS, INVITER_REWARD,
  type InvitationState, type InvitationPreview, type RegistrationGift, type Gender } from '@cziu/shared';
import type { Game } from './game';
import type { Store, Account } from './store';
import { inventoryTransaction } from './inventoryData';

/** A registration has exactly one durable gift and at most one inviter. No claim endpoint awards items. */
export class Invitations {
  constructor(private readonly db: DatabaseSync, private readonly game: Game) {
    db.exec(`
      create table if not exists invitation_codes (acct integer primary key, code text not null unique, created integer not null);
      create table if not exists invitation_referrals (newcomer integer primary key, inviter integer not null, at integer not null);
      create index if not exists invitation_referrals_inviter on invitation_referrals(inviter);
      create table if not exists registration_gifts (acct integer primary key, items text not null, invited integer not null,
        inviter_name text, seen integer not null default 0, created integer not null);
    `);
  }

  private inviter(code: unknown): { id: number; name: string } | undefined {
    if (typeof code !== 'string' || !/^[A-Za-z0-9_-]{32}$/.test(code)) return;
    return this.db.prepare(`select a.id,a.name from invitation_codes i join accounts a on a.id=i.acct
      where i.code=? and a.banned_until<=? and a.lifetime_online_sec>?`).get(code, Date.now(), INVITATION_REQUIRED_SECONDS) as { id: number; name: string } | undefined;
  }

  preview(code: unknown): InvitationPreview {
    const inviter = this.inviter(code);
    return inviter ? { valid: true, inviterName: inviter.name } : { valid: false };
  }

  state(acct: number): InvitationState {
    const playedSeconds = this.game.playedSeconds(acct);
    const valid = !!this.db.prepare('select 1 from accounts where id=? and banned_until<=?').get(acct, Date.now());
    const eligible = valid && playedSeconds > INVITATION_REQUIRED_SECONDS;
    const code = eligible ? this.db.prepare('select code from invitation_codes where acct=?').get(acct)?.code as string | undefined : undefined;
    const invitedCount = Number(this.db.prepare('select count(*) n from invitation_referrals where inviter=?').get(acct)!.n);
    return { eligible, playedSeconds, requiredSeconds: INVITATION_REQUIRED_SECONDS, code: code ?? null, invitedCount, reward: { ...INVITER_REWARD } };
  }

  generate(acct: number): InvitationState {
    // Settle the online interval before the code transaction. A code-write failure must not
    // roll back the saved seconds after Game.active has advanced its in-memory cursor.
    const state = this.state(acct);
    if (!state.eligible || state.code) return state;
    return inventoryTransaction(this.db, () => {
      const code = randomBytes(24).toString('base64url');
      this.db.prepare('insert into invitation_codes(acct,code,created) values(?,?,?)').run(acct, code, Date.now());
      return { ...state, code };
    });
  }

  register(store: Store, user: string, pass: string, name: string, title: string, gender: Gender, code: unknown) {
    let welcome: RegistrationGift | null = null, inviterId: number | null = null;
    const result = store.register(user, pass, name, title, gender, account => {
      const inviter = this.inviter(code);
      welcome = this.award(account, inviter);
      inviterId = inviter?.id ?? null;
    });
    return typeof result === 'string' ? result : { ...result, welcome: welcome!, inviterId };
  }

  private award(account: Account, inviter: { id: number; name: string } | undefined): RegistrationGift {
    if (this.welcome(account.id)) throw Error('Registration gift already exists');
    const items = { ...REGISTRATION_GIFT };
    if (inviter && inviter.id !== account.id) {
      for (const [item, count] of Object.entries(INVITED_REGISTRATION_BONUS)) items[item] = (items[item] ?? 0) + count;
      this.db.prepare('insert into invitation_referrals(newcomer,inviter,at) values(?,?,?)').run(account.id, inviter.id, Date.now());
      // BagInventory expands exact stack storage when every existing slot is occupied.
      // This is the existing durable overflow policy; there is no dropped item or login requirement.
      for (const [item, count] of Object.entries(INVITER_REWARD)) this.grant(inviter.id, item, count);
    } else inviter = undefined;
    for (const [item, count] of Object.entries(items)) this.grant(account.id, item, count);
    this.db.prepare('insert into registration_gifts(acct,items,invited,inviter_name,created) values(?,?,?,?,?)')
      .run(account.id, JSON.stringify(items), inviter ? 1 : 0, inviter?.name ?? null, Date.now());
    return { items, invited: !!inviter, ...(inviter ? { inviterName: inviter.name } : {}), seen: false };
  }

  private grant(acct: number, item: string, count: number) {
    const before = this.game.count(acct, item);
    this.game.give(acct, item, count);
    if (this.game.count(acct, item) !== before + count) throw Error('Registration reward was not fully granted');
  }

  welcome(acct: number): RegistrationGift | null {
    const row = this.db.prepare('select items,invited,inviter_name,seen from registration_gifts where acct=?').get(acct) as
      { items: string; invited: number; inviter_name: string | null; seen: number } | undefined;
    return row ? { items: JSON.parse(row.items), invited: !!row.invited, ...(row.inviter_name ? { inviterName: row.inviter_name } : {}), seen: !!row.seen } : null;
  }

  seen(acct: number) { this.db.prepare('update registration_gifts set seen=1 where acct=? and seen=0').run(acct); }
}
