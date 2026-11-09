import type { LatencyStats } from '../net/Latency';
import { h } from './Sheet';

export function delayMessage(stats: LatencyStats): string {
  const ms = stats.rttMs === null ? '' : `（${stats.rttMs} ms）`;
  switch (stats.cause) {
    case 'network': return `网络延迟或波动较大${ms}，近期服务器处理正常。可尝试切换 Wi-Fi／移动网络。`;
    case 'server': return '服务器处理暂时较慢，可能影响位置同步，请稍候。';
    case 'driver': return '驾驶员的位置更新较慢，近期服务器处理正常，可能是对方网络不稳定。';
    case 'device': return `当前设备画面较卡（约 ${stats.fps ?? '—'} FPS），可尝试关闭其他页面。`;
    case 'unknown': return `连接更新较慢${ms}，暂时无法确定原因，请检查网络。`;
    default: return '';
  }
}

/** A persistent HUD notice while a measured issue remains; no modal or repeated toast. */
export class NetworkNotice {
  private readonly el = h('div.panel.network-notice', { id: 'network-notice', role: 'status', 'aria-live': 'polite', hidden: true });
  private readonly detail = h('div.dim', { id: 'network-diagnostics' });
  private at = 0;

  constructor() {
    document.getElementById('hud-left')!.append(this.el);
    document.querySelector('.hud-details')?.append(this.detail);
  }

  update(stats: LatencyStats | null, now: number) {
    if (now - this.at < 500) return;
    this.at = now;
    const message = stats ? delayMessage(stats) : '';
    if (this.el.textContent !== message) this.el.textContent = message;
    this.el.hidden = !message;
    const detail = stats ? `游戏连接往返 ${stats.rttMs ?? '测量中'} ms · 服务器调度 ${Math.round(stats.loopLagMs ?? 0)} ms · 同步计算 ${stats.tickMs ?? 0} ms` : '游戏连接未就绪';
    if (this.detail.textContent !== detail) this.detail.textContent = detail;
  }
}
