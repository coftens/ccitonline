/** Campus story progress on the server: a list of conversation flags per account (see @cziu/shared/story). */
import type { DatabaseSync } from 'node:sqlite';
import { isStoryFlag, type StoryFlag } from '@cziu/shared';

export class StoryFlags {
  constructor(private readonly db: DatabaseSync) {
    db.exec('create table if not exists story_flags (acct integer not null, id text not null, at integer not null, primary key (acct, id))');
  }

  of(acct: number): StoryFlag[] {
    return (this.db.prepare('select id from story_flags where acct = ? order by at').all(acct) as { id: string }[]).map(r => r.id).filter(isStoryFlag);
  }

  /** True when the flag is new; an unknown id or a repeat changes nothing. */
  mark(acct: number, id: unknown, now = Date.now()): boolean {
    if (!isStoryFlag(id)) return false;
    return Number(this.db.prepare('insert or ignore into story_flags (acct, id, at) values (?, ?, ?)').run(acct, id, now).changes) > 0;
  }
}
