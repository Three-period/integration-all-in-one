import { describe, expect, it, vi } from 'vitest';
vi.hoisted(() => { globalThis.document = { addEventListener: () => {} }; });
import { App } from '../../src/core/app.js';
import { ACCOUNTS } from '../../src/data/accounts.js';
import { can } from '../../src/domain/permissions.js';
import { canEditRetro } from '../../src/features/scope.js';
import { projects } from '../../src/data/projects.js';
import { state } from '../../src/store/state.js';
import { getFlow } from '../../src/store/lifecycle.js';
import { drawerActions } from '../../src/pages/project/closing.js';
import { placeDocumentFullscreen } from '../../src/components/document-view.js';
import { workflowData, restoreWorkflow } from '../../src/store/workflow-data.js';

describe('项目复盘默认权限与结项抽屉', () => {
  it('uses current project membership and preserves manual grants without granting closure', () => {
    const p = { manager:'pjm', team:[
      {id:'pjm', roles:['project'], retro:false},
      {id:'rdlead', roles:['rdManager'], retro:false},
      {id:'dev', roles:['developer'], retro:true},
      {id:'qa', roles:['tester']},
    ] };
    expect(canEditRetro(p,'pjm')).toBe(true);
    expect(canEditRetro(p,'rdlead')).toBe(true); // legacy stored false does not remove role default
    expect(canEditRetro(p,'dev')).toBe(true); // existing explicit grant
    expect(canEditRetro(p,'qa')).toBe(false);
    expect(canEditRetro(p,'director')).toBe(false);
    p.team[1].roles=['developer'];
    expect(canEditRetro(p,'rdlead')).toBe(false); // inherited access follows role on reassignment
    expect(can('rdManager','retro.manage')).toBe(true);
    expect(can('rdManager','closing.manage')).toBe(false);
  });
  it('opens the create-retrospective control for the project manager and R&D manager, but not ordinary members', () => {
    const before=structuredClone(workflowData());
    const oldState={user:state.user,role:state.role,projectId:state.projectId,releaseSection:state.releaseSection,closureProject:state.closureProject};
    try {
      state.projectId='retro-test';
      projects['retro-test']={name:'复盘测试项目',manager:'pjm',status:'进行中',team:[
        {id:'pjm',roles:['project']},{id:'rdlead',roles:['rdManager'],retro:false},{id:'qa',roles:['tester']},
      ]};
      getFlow().steps.planning=true;
      state.closureProject=state.projectId;
      state.releaseSection='review';
      for(const username of ['pjm','rdlead','qa']){
        state.user=ACCOUNTS.find(a=>a.username===username);state.role=state.user.role;
        const html=App.renderClosing();
        const create=html.match(/<button[^>]+data-release-page-action="create"[^>]*>/)[0];
        expect(create.includes('disabled')).toBe(username==='qa');
      }
    } finally {
      restoreWorkflow(before,true);Object.assign(state,oldState);
    }
  });
  it('places fullscreen before close, followed by draft and submit; read-only stays close only', () => {
    const labels = html => [...html.matchAll(/<button[^>]*>([^<]+)<\/button>/g)].map(m=>m[1]);
    // Exercise the actual shared fullscreen insertion on a minimal footer adapter.
    let items=labels(drawerActions('application','test',true));
    const foot={
      querySelector: () => ({remove(){},setAttribute(){},textContent:'全屏'}),
      querySelectorAll:()=>items.map((text,i)=>({textContent:text,insertAdjacentHTML:(_,markup)=>items.splice(i,0,...labels(markup))})),
    };
    placeDocumentFullscreen({classList:{contains:()=>false,toggle(){}}},foot);
    expect(items).toEqual(['全屏','关闭','保存草稿','提交结项']);
    expect(labels(drawerActions('retro','test',true))).toEqual(['关闭','保存草稿','提交']);
    expect(labels(drawerActions('application','test',false))).toEqual(['关闭']);
  });
});
