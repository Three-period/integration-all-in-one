/** 跨阶段共享状态与按项目隔离的业务底稿（V38）。 */
import { devReviewStore } from '../store/lifecycle.js';

import { state } from '../store/state.js';

/* V38 跨阶段 Mock 共享状态：不增加角色权限、不对接真实服务 */
export function getDevRecord() {
  return devReviewStore[state.projectId] || null;
}
