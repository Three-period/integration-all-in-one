import { ACCOUNTS } from '../data/accounts.js';
import { ROLE_LABELS } from '../domain/permissions.js';
import { project, state } from '../store/state.js';
import { approvalRequests } from '../store/lifecycle.js';
import { manager, roles, profile, uid, reviewerRoles, approvalKey, reassignApprovals, nameOf, logEvent, designated } from './scope.js';
import { send } from './schedule.js';
import { openModal, closeModal } from '../components/overlays.js';
import { esc } from '../core/dom.js';
import { card, dataTable } from '../components/ui.js';
import { App } from '../core/app.js';
import { showToast } from '../components/toast.js';

const scope = {rdManager:['developer','reviewer'],testManager:['tester'],systemTestManager:['systemTester'],qualityManager:['tester','systemTester']};
const assignable = Object.keys(ROLE_LABELS).filter(r=>!['admin','observer','project'].includes(r));
export function editableRoles(p=project()) {
  return manager(p) ? assignable : [...new Set(roles(p).flatMap(r=>scope[r]||[]))];
}
const eligible = (id, role, p) => {
  const a=profile(id); if (!a.name || a.disabled || id==='admin' || !editableRoles(p).includes(role)) return false;
  if (manager(p)) return true;
  return a.department===profile(uid()).department;
};
const button=(action,label,key='',role='')=>`<button class="op" data-team-action="${action}" data-person="${esc(key)}" data-role="${esc(role)}">${label}</button>`;
export function renderMembers(){
  const p=project(), editable=editableRoles(p), plan=p.plan?.rows||[];
  const rows=(p.team||[]).map(m=>{
    const a=profile(m.id), tasks=plan.filter(t=>!t.invalid&&(t.owner===m.id||t.collab?.includes(m.id))), pending=tasks.filter(t=>!t.done).length, load=Math.round(pending/5*100);
    return {cells:[`<div class="team-member-name"><i class="mini-avatar">${esc(a.name?.[0]||'?')}</i><strong>${esc(a.name||m.id)}</strong></div>`,
      m.roles.map(r=>`<span class="tag ${r==='project'?'blue':r==='product'?'purple':r.includes('est')?'green':'gray'}">${esc(ROLE_LABELS[r])}${m.primary?.includes(r)?' · 主责':''}</span>`).join(' '),
      esc(a.department||'—'),`<div class="table-progress"><div class="track"><div class="fill" style="width:${Math.min(100,load)}%;background:${load>100?'#f79009':'#1767c7'}"></div></div><span>${load}%</span></div>`,String(tasks.length),esc(m.joinedAt||p.createdAt||p.start||'—'),
      button('view','查看',m.id)+m.roles.filter(r=>editable.includes(r)&&eligible(m.id,r,p)).map(r=>button('transfer','转派'+(m.roles.length>1?ROLE_LABELS[r]:''),m.id,r)).join('')]};
  });
  return card('',`<div class="team-toolbar"><span class="mini-note">当前负载按未完成任务数 / 5 估算（演示）</span>${editable.length?'<button class="btn primary" data-team-action="add">＋ 添加成员</button>':''}</div>`+dataTable(['成员','角色','部门','当前负载','任务数','加入时间','操作'],rows,{bodyId:'team-body'}),{className:'card-pad project-members'});
}
function notifyRole(p, m, r){
  for (const t of p.plan?.rows||[]) if(!t.done&&!t.invalid&&t.role===r){
    if (!t.owner) t.owner=m;
    else if(t.owner!==m) t.collab=[...new Set([...(t.collab||[]),m])];
    if(t.active) send(p,'team:'+t.key+':'+m+':'+Date.now(),m,t.title,t,t.owner===m?'指派':'协作指派');
  }
}
export function reconcileTeam(p, previous=[]){
  const old=new Map(previous.map(m=>[m.id,m.roles]));
  for(const m of p.team||[]) for(const r of m.roles) if(!old.get(m.id)?.includes(r)) notifyRole(p,m.id,r);
  for(const list of [p.plan?.rows||[],p.planDraft||[]]) for(const t of list){
    if(t.done||t.invalid) continue;
    if(t.owner&&!roles(p,t.owner).includes(t.role)){t.owner=designated(p,t.role);t.started=null;t.active=false;}
    t.collab=(t.collab||[]).filter(id=>id!==t.owner&&roles(p,id).includes(t.role));
  }
}
function change(p,source,role,target){
  if(!eligible(target,role,p)||(!source&&p.team?.some(m=>m.id===target&&m.roles.includes(role)))||source===target) return false;
  const from=source&&p.team.find(m=>m.id===source&&m.roles.includes(role));
  if(source&&(!from||!eligible(source,role,p))) return false;
  const before=structuredClone(p.team||[]);
  const to=p.team.find(m=>m.id===target)||{id:target,roles:[],primary:[],post:profile(target).post||profile(target).role,joinedAt:new Date().toISOString().slice(0,10)};
  if(!p.team.includes(to))p.team.push(to);
  if(!to.roles.includes(role))to.roles.push(role);
  if(from){
    if(from.primary?.includes(role))to.primary=[...new Set([...(to.primary||[]),role])];
    from.roles=from.roles.filter(r=>r!==role);from.primary=(from.primary||[]).filter(r=>r!==role);
    if(!from.roles.length)p.team=p.team.filter(m=>m!==from);
    for(const list of [p.plan?.rows||[],p.planDraft||[]])for(const t of list)if(!t.done&&t.role===role){
      if(t.owner===source){t.owner=target;t.started=null;t.active=false;t.revision=(t.revision||1)+1;send(p,'transfer:'+t.key+':'+Date.now(),target,t.title,t,'转派');}
      if(t.collab?.includes(source))t.collab=[...new Set(t.collab.map(id=>id===source?target:id))].filter(id=>id!==t.owner);
    }
    for(const k of Object.keys(p.reviewers||{}))if(p.reviewers[k]===source&&reviewerRoles(k).includes(role)&&!roles(p,source).some(r=>reviewerRoles(k).includes(r)))p.reviewers[k]=target;
  }
  reconcileTeam(p,before);reassignApprovals(p);
  send(p,'member:'+role+':'+Date.now(),target,'加入项目 · '+ROLE_LABELS[role],{},'成员调整');
  logEvent(p,source?'转派项目成员':'添加项目成员',(source?nameOf(source)+' → ':'')+nameOf(target)+' · '+ROLE_LABELS[role]);
  return true;
}
export function teamAction(el){
  const p=project(),a=el.dataset.teamAction,id=el.dataset.person,role=el.dataset.role, allowed=editableRoles(p);
  if(a==='view'){const m=p.team?.find(m=>m.id===id);if(m)openModal('member','成员详情',`<p><strong>${esc(nameOf(id))}</strong> · ${esc(profile(id).department)}</p><p>${m.roles.map(r=>esc(ROLE_LABELS[r])).join('、')}</p>`,'<button class="btn" data-action="close-modal">关闭</button>');return;}
  if(a==='confirm'){
    const source=document.querySelector('#team-source')?.value||'',r=document.querySelector('#team-role-choice')?.value,target=document.querySelector('#team-target')?.value;
    if(!change(p,source,r,target))return showToast('请选择有权限且有效的角色及人员','warn');
    closeModal();App.render();return showToast('成员与项目分工已同步');
  }
  if(!allowed.length||a==='transfer'&&!allowed.includes(role))return;
  const rs=a==='transfer'?[role]:allowed;
  const people=ACCOUNTS.filter(x=>x.username!==id&&rs.some(r=>eligible(x.username,r,p)));
  openModal('team',a==='transfer'?'转派成员':'添加成员',`<div class="wf-form"><input id="team-source" type="hidden" value="${esc(a==='transfer'?id:'')}"><label>项目角色<select class="input" id="team-role-choice">${rs.map(r=>`<option value="${r}">${esc(ROLE_LABELS[r])}</option>`).join('')}</select></label><label>项目成员<select class="input" id="team-target"><option value="">请选择成员</option>${people.map(x=>`<option value="${esc(x.username)}">${esc(x.name)} · ${esc(profile(x.username).department)}</option>`).join('')}</select></label></div><p class="mini-note">新增同角色成员收到协作任务，转派则同步未完成任务；已完成记录保留。</p>`,'<button class="btn" data-action="close-modal">取消</button><button class="btn primary" data-team-action="confirm">确认</button>');
}
export function initTeamManagement(){document.addEventListener('click',e=>{const el=e.target.closest('[data-team-action]');if(el){e.preventDefault();teamAction(el);}});}
