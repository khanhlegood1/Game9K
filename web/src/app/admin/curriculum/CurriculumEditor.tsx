"use client";

import { useState } from "react";
import { saveLearningPath } from "./actions";

type GameOption={id:string;title:string;slug:string;category:string};
type Step={game_id:string;title:string;objective:string;minimum_active_seconds:number};
type Path={id?:string;slug:string;title:string;description:string;topic:string;level:string};

export default function CurriculumEditor({path,games,steps}:{path:Path;games:GameOption[];steps:Step[]}) {
 const [items,setItems]=useState<Step[]>(steps);
 const [slug,setSlug]=useState(path.slug);
 const available=games.filter((game)=>!items.some((step)=>step.game_id===game.id));
 function update(index:number,patch:Partial<Step>) {
  setItems((current)=>current.map((step,i)=>i===index?{...step,...patch}:step));
 }
 function move(index:number,delta:number) {
  const next=index+delta;
  if(next<0||next>=items.length)return;
  setItems((current)=>{const copy=[...current];[copy[index],copy[next]]=[copy[next],copy[index]];return copy;});
 }
 function add() {
  if(!available.length||items.length>=30)return;
  setItems((current)=>[...current,{game_id:available[0].id,title:"",objective:"",minimum_active_seconds:60}]);
 }
 return <form action={saveLearningPath} className="admin-curriculum-form">
  <input type="hidden" name="path_id" value={path.id||""}/>
  <input type="hidden" name="steps_json" value={JSON.stringify(items)}/>
  <div className="admin-form-grid">
   <label>Path title<input name="title" required minLength={3} maxLength={120} defaultValue={path.title}/></label>
   <label>URL slug<input name="slug" required pattern="[a-z0-9]+(-[a-z0-9]+)*" maxLength={100} value={slug} onChange={(event)=>setSlug(event.target.value.toLowerCase().replace(/[^a-z0-9-]/g,""))}/></label>
   <label>Topic / subject<input name="topic" required minLength={2} maxLength={80} defaultValue={path.topic}/></label>
   <label>Difficulty<select name="level" defaultValue={path.level}><option value="beginner">Beginner</option><option value="intermediate">Intermediate</option><option value="advanced">Advanced</option><option value="all-levels">All levels</option></select></label>
  </div>
  <label>Path description<textarea name="description" required minLength={10} maxLength={2000} rows={4} defaultValue={path.description}/></label>
  <div className="admin-steps-header"><div><p className="eyebrow">CURRICULUM BUILDER</p><h2>Learning steps <span>{items.length}/30</span></h2></div><button type="button" className="button secondary" onClick={add} disabled={!available.length||items.length>=30}>＋ Add game step</button></div>
  {items.length===0?<p className="admin-no-steps">Add at least one published game to this learning path.</p>:null}
  <div className="admin-step-editor-list">
   {items.map((step,index)=><section className="admin-step-editor" key={step.game_id}>
    <div className="admin-step-editor-top"><strong>STEP {String(index+1).padStart(2,"0")}</strong><div><button type="button" aria-label="Move step up" onClick={()=>move(index,-1)} disabled={index===0}>↑</button><button type="button" aria-label="Move step down" onClick={()=>move(index,1)} disabled={index===items.length-1}>↓</button><button type="button" aria-label="Remove step" onClick={()=>setItems((current)=>current.filter((_,i)=>i!==index))}>×</button></div></div>
    <label>Published game<select value={step.game_id} onChange={(event)=>update(index,{game_id:event.target.value})}>{games.filter((game)=>game.id===step.game_id||!items.some((other,i)=>i!==index&&other.game_id===game.id)).map((game)=><option key={game.id} value={game.id}>{game.title} · {game.category}</option>)}</select></label>
    <label>Step title<input required minLength={3} maxLength={120} value={step.title} onChange={(event)=>update(index,{title:event.target.value})} placeholder="e.g. Recognize number patterns"/></label>
    <label>Learning objective<textarea required minLength={5} maxLength={500} rows={2} value={step.objective} onChange={(event)=>update(index,{objective:event.target.value})} placeholder="Describe the skill the player should practice."/></label>
    <label>Minimum validated play time<select value={step.minimum_active_seconds} onChange={(event)=>update(index,{minimum_active_seconds:Number(event.target.value)})}><option value={60}>1 minute</option><option value={120}>2 minutes</option><option value={180}>3 minutes</option><option value={300}>5 minutes</option><option value={600}>10 minutes</option><option value={900}>15 minutes</option><option value={1800}>30 minutes</option></select></label>
   </section>)}
  </div>
  <div className="admin-editor-footer"><p>Only published games can be added. Published paths become read-only; create a new draft to issue a revised curriculum.</p><button className="button primary" type="submit" disabled={!items.length||items.some((item)=>!item.game_id||item.title.trim().length<3||item.objective.trim().length<5)}>Save draft →</button></div>
 </form>;
}
