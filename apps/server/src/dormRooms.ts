import type { DatabaseSync } from 'node:sqlite';
import { isRoomNumber, isStudentDorm, type DormRoomNumber, type DormRoomRequest, type Interiors } from '@cziu/shared';
import type { Pos } from './game';

export class DormRoomError extends Error {}
export class DormRooms {
  constructor(private readonly db: DatabaseSync, private readonly interiors: Interiors, private readonly clock = Date.now) {
    db.exec(`create table if not exists dorm_room_numbers (
      building text not null, floor integer not null, room integer not null, number text not null,
      revision integer not null, editor integer not null, updated_at integer not null,
      primary key(building,floor,room));
      create table if not exists dorm_room_number_history (
      id integer primary key, building text not null, floor integer not null, room integer not null,
      previous text, number text not null, editor integer not null, at integer not null);
      create index if not exists dorm_room_number_history_editor on dorm_room_number_history(editor,at);`);
  }
  list(b: string, f: number): DormRoomNumber[] {
    return this.db.prepare(`select n.room,n.number,n.revision,coalesce(a.name,'校园同学') editor,n.updated_at at
      from dorm_room_numbers n left join accounts a on a.id=n.editor where n.building=? and n.floor=? order by n.room`).all(b, f) as unknown as DormRoomNumber[];
  }
  save(acct: number | null, pos: Pos, body: DormRoomRequest): DormRoomNumber {
    const account = acct && this.db.prepare('select role from accounts where id=?').get(acct);
    if (!account || account.role !== 'student') throw new DormRoomError('通过校园认证后才能填写或修改房号');
    if (!isRoomNumber(body.number)) throw new DormRoomError('房号必须是 3 位数字（0–9）');
    if (typeof body.b !== 'string' || !Number.isSafeInteger(body.f) || !Number.isSafeInteger(body.room) || !Number.isSafeInteger(body.revision) || body.revision < 0) throw new DormRoomError('房间信息无效，请重新打开');
    const building = this.interiors.get(body.b);
    if (!building || body.f < 0 || body.f >= building.floors) throw new DormRoomError('房间不存在');
    const floor = building.at(body.f), room = floor.roomById.get(body.room);
    if (!room || !isStudentDorm(body.b, body.f, room)) throw new DormRoomError('只有学生宿舍可以填写房号');
    if (pos.b !== body.b || pos.f !== body.f || !Number.isFinite(pos.x) || !Number.isFinite(pos.y) || floor.roomAt(pos.x, pos.y)?.id !== room.id) throw new DormRoomError('请进入这间宿舍后再填写房号');
    const existing = this.list(body.b, body.f).find(r => r.room === body.room);
    if ((existing?.revision ?? 0) !== body.revision) throw new DormRoomError('房号刚被其他同学修改，请核对最新房号后再保存');
    if (existing?.number === body.number) return existing;
    const now = this.clock();
    const recent = this.db.prepare('select count(*) n from dorm_room_number_history where editor=? and at>?').get(acct, now - 60_000)?.n as number;
    if (recent >= 12) throw new DormRoomError('填写得太快了，请稍后再试');
    this.db.exec('begin immediate');
    try {
      this.db.prepare(`insert into dorm_room_numbers values(?,?,?,?,?,?,?) on conflict(building,floor,room)
        do update set number=excluded.number,revision=excluded.revision,editor=excluded.editor,updated_at=excluded.updated_at`)
        .run(body.b, body.f, body.room, body.number, (existing?.revision ?? 0) + 1, acct, now);
      this.db.prepare('insert into dorm_room_number_history(building,floor,room,previous,number,editor,at) values(?,?,?,?,?,?,?)')
        .run(body.b, body.f, body.room, existing?.number ?? null, body.number, acct, now);
      this.db.exec('commit');
    } catch (error) { this.db.exec('rollback'); throw error; }
    return this.list(body.b, body.f).find(r => r.room === body.room)!;
  }
}
