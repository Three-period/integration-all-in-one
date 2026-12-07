import { SAMPLE_REPO } from './testing-sample.js';

// Read-only examples for the materials screen, separate from release and approval state.
export const THERMAL_MATERIAL_SAMPLES = [
  {
    version: 'V2.6',
    commit: 'demo-thermal-v26',
    archive: {
      status: '演示资料',
      at: '2026-08-15',
      source: { repo: SAMPLE_REPO, branch: 'release/v2.6' },
      ecn: { id: 'ECN-DEMO-026', title: '温控固件更新', changeContent: '演示：更新断线重连策略。' },
      requirements: [{ title: '温控平台需求', summary: '演示：设备断线后自动恢复连接。' }],
      designs: [
        {
          title: '软件规格书',
          docType: '软件规格书',
          summary: '演示：定义断线检测与连接恢复机制。',
        },
      ],
      reports: [{ name: '整机测试报告', conclusion: '演示：整机重连和状态恢复验证通过。' }],
    },
  },
  {
    version: 'V2.5',
    commit: 'demo-thermal-v25',
    archive: {
      status: '演示资料',
      at: '2026-07-16',
      source: { repo: SAMPLE_REPO, branch: 'release/v2.5' },
      ecn: {
        id: 'ECN-DEMO-025',
        title: '温控固件维护',
        changeContent: '演示：补充温度采集状态展示。',
      },
      designs: [
        { title: '软件规格书', docType: '软件规格书', summary: '演示：定义温度采集与状态展示。' },
      ],
    },
  },
];
