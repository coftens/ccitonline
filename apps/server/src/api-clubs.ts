/**
 * 第九批 #12 社团展位, admin routes under /campus/api/admin (the players' side goes over the WebSocket, stalls.ts):
 *
 *   GET clubs?status=pending|active|rejected|closed      认领申请 / 社团（申请人的认证姓名、学号一起列出来核对）
 *   GET clubs/:id/members                                 成员和入社申请
 *   PUT clubs/:id {ok, note}                               同意 / 拒绝认领申请
 *   DELETE clubs/:id {note}                               解散社团（展位空出来）
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { type ApiContext, readJson, send, str } from './api';

const STATUSES = ['pending', 'active', 'rejected', 'closed'];

/** false = not one of these routes (the caller goes on). */
export async function handleClubs(req: IncomingMessage, res: ServerResponse, ctx: ApiContext, sub: string, m: string, url: URL): Promise<boolean | void> {
  const { stalls } = ctx;
  if (sub === 'clubs' && m === 'GET') {
    const status = url.searchParams.get('status') ?? 'pending';
    return send(res, 200, stalls.adminList(STATUSES.includes(status) ? status : 'pending'));
  }
  const id = Number(/^clubs\/(\d+)(?:\/members)?$/.exec(sub)?.[1]);
  if (!id) return false;
  if (sub.endsWith('/members') && m === 'GET') return send(res, 200, stalls.adminMembers(id));
  if (m === 'PUT' || m === 'DELETE') {
    const b = await readJson(req);
    const note = str(b?.note, 60);
    const r = m === 'PUT' ? stalls.adminReview(id, !!b?.ok, note) : stalls.adminClose(id, note);
    if (!r) return send(res, 404, { error: m === 'PUT' ? '没有这条申请（或已处理）' : '没有这个社团（或已解散）' });
    ctx.clubsChanged(r);
    return send(res, 200, { ok: true });
  }
  return false;
}
