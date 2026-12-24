/** 需求与设计文档共用的预评审流程。保留旧需求记录的 ID，设计记录独立命名。 */
import { project, state } from '../store/state.js';
import { assigned, canAuthor, roles, uid, nameOf, logEvent, workOwner } from './scope.js';
import { send } from './schedule.js';
import { esc } from '../core/dom.js';
import { showToast } from '../components/toast.js';
import { App } from '../core/app.js';
import { isCut } from '../domain/flow-cuts.js';

export const preReviewKey=(id,stage='requirements')=>stage==='design'?'design:'+id:id;
export const reviewOf=(key,p=project())=>p?.preReviews?.[key];
const stageOf=(r,key)=>r?.stage||(key.startsWith('design:')?'design':'requirements');
const idOf=(r,key)=>r?.recordId||(key.startsWith('design:')?key.slice(7):key);
// 已合法发起预评审的需求，不能因同阶段的另一文档先完成而丢失办理权限。
export function canWorkRequirement(id){
  const p=project(),r=reviewOf(id,p);
  if(!p||isCut(p.flowCuts,'requirements-delivery'))return false;
  if(assigned('requirements','product'))return true;
  return !!(r&&['预评审中','待线下评审'].includes(r.status)&&roles(p).includes('product')&&workOwner(p,'requirements','product')===uid()&&p.status!=='已结项'&&!p.plan?.rows.some(t=>t.key==='release'&&t.done&&!t.invalid));
}
export function canEditRequirement(record){
  return !!record&&!['待评审','已完成'].includes(record.status)&&canWorkRequirement(record.id);
}
const author=(stage,docType,id)=>stage==='design'?canAuthor(docType):canWorkRequirement(id);
const now=()=>new Date().toISOString();
function organizer(p,r,key){
  const task=stageOf(r,key)==='design'?'design:'+r.docType:'requirements';
  const row=p.plan?.rows.find(t=>t.key===task&&!t.invalid);
  const owner=row?.owner||r.owner, role=row?.role||r.ownerRole||(stageOf(r,key)==='design'?'developer':'product');
  return {owner,role:roles(p,owner).includes(role)?role:roles(p,owner)[0]};
}
const labelOf=(r,key)=>stageOf(r,key)==='design'?(r.docType||'设计文档'):'需求规格书';

export function canPreComment(key){
  const r=reviewOf(key);
  return !!(r?.status==='预评审中'&&roles().length&&r.people.includes(uid())&&!r.comments[uid()]);
}
export function preReviewCard(id,{stage='requirements',docType,editable=true,snapshot}={}){
  const key=preReviewKey(id,stage),p=project(),r=snapshot||reviewOf(key),edit=editable&&author(stage,docType,id),canComment=!snapshot&&canPreComment(key);
  const names=(p.team||[]).filter(m=>m.id!==uid()&&roles(p,m.id).length);
  const comments=r?r.people.map(person=>`<div class="mini-list-row"><strong>${esc(nameOf(person))}</strong><span class="tag ${r.comments[person]?'green':'gray'}">${r.comments[person]?'已完成':'待评论'}</span>${r.comments[person]?`<span>${esc(r.comments[person].text)}</span>`:''}</div>`).join(''):'';
  return `<section class="card card-pad pre-review-card" data-pre-key="${esc(key)}"><div class="card-head"><b>预评审与线下评审</b>${r?`<span class="tag blue">${esc(r.status)}</span>`:''}</div>
  <label class="pre-review-label">预评审人员</label>${edit&&!r?`<details class="team-picker" id="pre-people"><summary>选择项目组成员（可多选）</summary><div class="team-choices">${names.map(m=>`<label class="team-option"><input type="checkbox" data-pre-person="${esc(m.id)}">${esc(nameOf(m.id))}</label>`).join('')}</div></details>`:comments||'<p class="mini-note">尚未发起预评审</p>'}
  ${canComment?`<div class="pre-review-field"><label for="pre-opinion">我的文档评审意见</label><textarea class="input" id="pre-opinion" rows="3" placeholder="请填写意见，无意见也需提交确认"></textarea><button class="btn primary" data-pre-action="comment" data-pre-key="${esc(key)}">提交评论并完成预评审</button></div>`:''}
  <div class="pre-review-field"><label for="pre-offline">线下评审意见</label><textarea class="input" id="pre-offline" rows="4" ${edit&&r?.status==='待线下评审'?'':'readonly'} placeholder="汇总线下评审意见，支持复制粘贴">${esc(r?.offline||'')}</textarea>
  ${edit&&r?.status==='待线下评审'?'<label for="pre-file">线下评审文档</label><input type="file" id="pre-file" class="input"><p class="mini-note">支持 512 KB 以内文件在同一浏览器演示环境中保存及下载；不上传服务器。</p>':''}
  ${r?.file?`<p>附件：${esc(r.file)} ${r.fileData?`<a class="op" download="${esc(r.file)}" href="data:application/octet-stream;base64,${esc(r.fileData)}">下载</a>`:""}</p>`:''}</div></section>`;
}
export function startPreReview(record,stage='requirements'){
  const key=preReviewKey(record.id,stage);
  if(!author(stage,record.docType,record.id)||reviewOf(key)){showToast('当前文档无法重复发起预评审','warn');return false;}
  const p=project(),people=[...document.querySelectorAll('[data-pre-person]:checked')].map(e=>e.dataset.prePerson).filter(id=>id!==uid()&&roles(p,id).length);
  if(!people.length){showToast('请先选择预评审人员','warn');return false;}
  const task=p.plan?.rows.find(t=>t.key===(stage==='design'?'design:'+record.docType:'requirements')&&!t.invalid);
  const ownerRole=task?.role||(stage==='requirements'?'product':roles(p).includes('developer')?'developer':'product');
  const r=(p.preReviews??={})[key]={stage,recordId:record.id,docType:record.docType,people:[...new Set(people)],comments:{},status:'预评审中',owner:uid(),ownerRole,title:record.title,createdAt:now()};
  for(const id of r.people)send(p,'pre:'+key,id,labelOf(r,key)+' · '+record.title,{key:'pre:'+key,role:roles(p,id)[0]},'预评审');
  logEvent(p,'发起'+labelOf(r,key)+'预评审',record.title);return true;
}
export function preComment(key){
  if(!canPreComment(key))return false;
  const r=reviewOf(key),text=document.querySelector('#pre-opinion')?.value.trim();
  if(!text){showToast('请填写评审意见或无意见','warn');return false;}
  r.comments[uid()]={text,at:now()};
  if(r.people.every(id=>r.comments[id])){
    r.status='待线下评审';
    const p=project(),{owner,role}=organizer(p,r,key);
    send(p,'offline:'+key,owner,'组织'+labelOf(r,key)+'线下评审 · '+r.title,{key:'offline:'+key,role},'线下评审');
  }
  return true;
}
export function saveOfflineDraft(record,stage='requirements',required=false){
  const key=preReviewKey(record.id,stage),r=reviewOf(key);
  if(!r||r.status!=='待线下评审'||!author(stage,record.docType,record.id))return !required;
  const area=document.querySelector('#pre-offline'),input=document.querySelector('#pre-file'),selected=input?.files?.[0];
  const offline=area?.value.trim()??r.offline??'',file=selected?.name||r.file;
  if(selected&&input.dataset.fileData===undefined){showToast('请等待文件读取完成，或选择 512 KB 以内附件','warn');return false;}
  if(required&&(!offline||!file)){showToast('请填写线下评审意见并选择会议文档','warn');return false;}
  r.offline=offline;if(file)r.file=file;if(selected)r.fileData=input.dataset.fileData;return true;
}
export function checkPreReview(record,stage='requirements'){
  const r=reviewOf(preReviewKey(record.id,stage));
  if(!author(stage,record.docType,record.id)||!r||r.status!=='待线下评审'){showToast('请先完成全部预评审意见，再组织线下评审','warn');return false;}
  return saveOfflineDraft(record,stage,true);
}
export function finishPreReview(id,stage='requirements'){const r=reviewOf(preReviewKey(id,stage));if(r)r.status='已提交审核';}
export function preReviewTasks(p,id){
  const out=[];
  for(const [key,r] of Object.entries(p.preReviews||{})){
    const stage=stageOf(r,key),recordId=idOf(r,key),docType=r.docType;
    if(r.people.includes(id)&&roles(p,id).length){
      const done=r.comments[id]?.at;
      out.push({key:'pre:'+key,preReview:true,recordId,docType,title:labelOf(r,key)+'预评审 · '+r.title,role:roles(p,id)[0],stage,active:!done&&r.status==='预评审中',done});
    }
    const {owner,role}=organizer(p,r,key);
    if(owner===id&&role&&r.status==='待线下评审')out.push({key:'offline:'+key,preReview:true,recordId,docType,title:'组织线下评审 · '+r.title,role,stage,active:true});
  }
  return out;
}

document.addEventListener('click',e=>{
  const el=e.target.closest('[data-pre-action=comment]');
  if(!el||!preComment(el.dataset.preKey))return;
  const key=el.dataset.preKey,r=reviewOf(key);
  if(stageOf(r,key)==='design')App.openDesignDrawer(idOf(r,key),'edit');
  else App.openRequirementDrawer(idOf(r,key),'edit');
  showToast('评审意见已提交');
});
document.addEventListener('change',e=>{
  const input=e.target;
  if(input.id!=='pre-file')return;
  delete input.dataset.fileData;
  const file=input.files?.[0];if(!file)return;
  if(file.size>512*1024){input.value='';showToast('演示附件请控制在 512 KB 内','warn');return;}
  const reader=new FileReader();
  reader.onload=()=>{if(input.files?.[0]===file)input.dataset.fileData=String(reader.result).split(',')[1]||'';};
  reader.onerror=()=>showToast('文件读取失败，请重新选择','warn');
  reader.readAsDataURL(file);
});
