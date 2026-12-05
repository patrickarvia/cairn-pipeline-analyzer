const fieldDefs = [
  ["name","Opportunity Name",["opportunity name","deal name","opportunity title","deal title","account opportunity","opportunity","deal","name"]],
  ["amount","Amount",["opportunity amount","deal amount","amount","annual recurring revenue","arr","annual contract value","acv","total contract value","tcv","contract value","deal value","value"]],
  ["stage","Stage",["opportunity stage","deal stage","sales stage","pipeline stage","stage"]],
  ["forecast","Forecast Category",["forecast category","forecast category name","forecast status","forecast"]],
  ["closeDate","Close Date",["close date","expected close date","estimated close date","deal close date","closing date","expected close","close"]],
  ["lastActivity","Last Activity Date",["last activity date","last buyer activity date","last activity","last activity time","last touch date","last touch","last contacted date","last contacted","last engagement date","last engagement"]],
  ["nextStep","Next Step",["next step","next steps","next action","next action item","next activity"]],
  ["nextMeeting","Next Meeting Date",["next meeting date","next buyer meeting date","next scheduled meeting","next meeting","next activity date","next scheduled activity","next step date","next activity time"]],
  ["champion","Champion",["champion identified","has champion","customer champion","champion"]],
  ["economicBuyer","Economic Buyer",["economic buyer identified","economic buyer","exec sponsor","executive sponsor","decision maker","budget owner"]],
  ["stakeholders","Stakeholder Count",["stakeholder count","number of stakeholders","contact count","number of contacts","contacts","stakeholders"]],
  ["budget","Budget Confirmed",["budget confirmed","funding confirmed","budget approved","budget"]],
  ["procurement","Procurement Status",["procurement status","procurement stage","procurement"]],
  ["securityLegal","Security Legal Status",["security legal status","security and legal","security/legal","security status","legal status","security review status","legal review status"]],
  ["problem","Problem Use Case",["problem use case","business problem","business pain","customer pain","use case","pain","problem"]],
  ["decision","Decision Process",["decision process","buying process","decision criteria","purchase process","approval process","process"]],
  ["timeline","Customer Timeline",["customer timeline","compelling event","timeline evidence","customer deadline","decision deadline","why now"]],
  ["owner","Owner",["opportunity owner","deal owner","opportunity owner name","deal owner name","account executive","sales rep","owner"]]
];

const coreFieldKeys=new Set(["name","amount","stage","closeDate"]);
const genericAliases=new Set(["name","value","deal","close","process","owner","contacts","stakeholders","problem","pain"]);
const numericFieldKeys=new Set(["amount","stakeholders"]);
const dateFieldKeys=new Set(["closeDate","lastActivity","nextMeeting"]);
const booleanishFieldKeys=new Set(["champion","economicBuyer","budget"]);


let rawRows=[], headers=[], mapping={}, mappingMeta={}, analyzed=[], demoMode=false, pendingWorkbook=null, pendingFileName="", activeFileName="", activeSheetName="", activeSourceDetail="", hubspotConnected=false;

const $=id=>document.getElementById(id);
const esc=s=>String(s??"").replace(/[&<>"']/g,m=>({"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#039;"}[m]));

function setFlowStep(step){
  if(typeof document.querySelectorAll!=="function")return;
  const order=["source","mapping","results"],current=order.indexOf(step);
  document.querySelectorAll("[data-flow]").forEach(el=>{
    const at=order.indexOf(el.dataset.flow);
    el.classList.toggle("current",at===current);
    el.classList.toggle("complete",at<current);
    if(at===current)el.setAttribute("aria-current","step");else el.removeAttribute("aria-current");
  });
}
function showImportFeedback(kind,title,detail){
  $("importFeedback").className="import-feedback is-"+kind;
  $("importFeedbackTitle").textContent=title;
  $("importFeedbackDetail").textContent=detail||"";
}
function hideImportFeedback(){$("importFeedback").classList.add("hidden");}
function setHubSpotConnectionState(state,hubId){
  $("hubspotConnection").hidden=state!=="connected";
  if(state==="connected")$("hubspotConnectedLabel").textContent="HubSpot connected · read-only"+(hubId?" · Portal "+String(hubId):"");
}
function filterMappingOptions(key,search){
  const select=$("map-"+key);if(!select)return;
  const selected=mapping[key]||"",q=normalize(search);
  select.replaceChildren(new Option("Not mapped",""));
  headers.filter(h=>!q||normalize(h).includes(q)||h===selected).forEach(h=>select.add(new Option(h,h,false,h===selected)));
  select.value=selected;
}
function wireMappingSearch(){
  if(typeof document.querySelectorAll!=="function")return;
  document.querySelectorAll(".map-search-toggle").forEach(btn=>btn.addEventListener("click",()=>{
    const input=$("search-"+btn.dataset.searchKey),opening=input.classList.contains("hidden");
    input.classList.toggle("hidden",!opening);btn.setAttribute("aria-expanded",String(opening));
    if(opening)input.focus();else{input.value="";filterMappingOptions(btn.dataset.searchKey,"");}
  }));
  document.querySelectorAll(".map-search").forEach(input=>{
    const key=input.dataset.searchKey;
    input.addEventListener("input",()=>filterMappingOptions(key,input.value));
    input.addEventListener("keydown",e=>{
      if(e.key==="Escape"){
        input.value="";filterMappingOptions(key,"");input.classList.add("hidden");
        const toggle=document.querySelector('[data-search-key="'+key+'"].map-search-toggle');
        if(toggle){toggle.setAttribute("aria-expanded","false");toggle.focus();}
      }else if(e.key==="ArrowDown"){e.preventDefault();$("map-"+key).focus();}
    });
  });
}
function normalize(s){
  return String(s||"")
    .replace(/([a-z0-9])([A-Z])/g,"$1 $2")
    .trim().toLowerCase()
    .replace(/[^a-z0-9]+/g," ")
    .replace(/\s+/g," ")
    .trim();
}
function parseCSV(text){
  const rows=[]; let row=[], cell="", q=false;
  for(let i=0;i<text.length;i++){
    const ch=text[i], nx=text[i+1];
    if(q){
      if(ch === '"' && nx === '"'){cell+='"';i++}
      else if(ch === '"'){q=false}
      else cell+=ch;
    } else {
      if(ch === '"') q=true;
      else if(ch === ','){row.push(cell);cell=""}
      else if(ch === '\n'){row.push(cell);rows.push(row);row=[];cell=""}
      else if(ch !== '\r') cell+=ch;
    }
  }
  if(cell.length || row.length){row.push(cell);rows.push(row)}
  if(!rows.length) return {headers:[],rows:[]};
  const hs=rows[0].map(x=>x.trim());
  const data=rows.slice(1).filter(r=>r.some(c=>String(c).trim()!=="")).map(r=>{
    const o={}; hs.forEach((h,i)=>o[h]=(r[i]??"").trim()); return o;
  });
  return {headers:hs,rows:data};
}

function parseGrid(grid){
  if(!Array.isArray(grid) || !grid.length) return {headers:[],rows:[]};
  const firstDataRow=grid.findIndex(r=>Array.isArray(r) && r.some(c=>String(c??"").trim()!==""));
  if(firstDataRow<0) return {headers:[],rows:[]};
  const hs=grid[firstDataRow].map(x=>String(x??"").trim());
  const data=grid.slice(firstDataRow+1)
    .filter(r=>Array.isArray(r) && r.some(c=>String(c??"").trim()!==""))
    .map(r=>{
      const o={};
      hs.forEach((h,i)=>{ if(h) o[h]=String(r[i]??"").trim(); });
      return o;
    });
  return {headers:hs.filter(Boolean),rows:data};
}

function sourceContextHTML(){
  if(demoMode)return `<span class="source-label">Source</span><span class="source-chip">Cairn sample pipeline</span><span class="source-chip sheet-chip">Demo data</span>`;
  if(!activeFileName)return "";
  const file=`<span class="source-label">Source</span><span class="source-chip" title="${esc(activeFileName)}">${esc(activeFileName)}</span>`;
  const sheet=activeSheetName?`<span class="source-chip sheet-chip" title="${esc(activeSheetName)}">Sheet: ${esc(activeSheetName)}</span>`:"";
  const detail=activeSourceDetail?`<span class="source-chip sheet-chip" title="${esc(activeSourceDetail)}">${esc(activeSourceDetail)}</span>`:"";
  return file+sheet+detail;
}
function renderSourceContext(){
  const html=sourceContextHTML();
  $("mappingSource").innerHTML=html;
  $("resultsSource").innerHTML=html;
}

function loadParsed(parsed, sourceLabel="file"){
  if(!parsed.headers.length || !parsed.rows.length){
    showImportFeedback("error","No usable pipeline rows found","Check that the first populated row contains column headers, then try again.");
    return false;
  }
  headers=parsed.headers; rawRows=parsed.rows;
  autoMap(); renderMapping(); renderSourceContext();
  if(demoMode)hideImportFeedback();
  else showImportFeedback("ready",activeFileName||"Pipeline ready",rawRows.length+" row"+(rawRows.length===1?"":"s")+" detected · "+headers.length+" columns ready for review"+(activeSheetName?" · Sheet: "+activeSheetName:""));
  setFlowStep("mapping");
  $("sheetPicker").classList.add("hidden");
  $("mappingSection").classList.remove("hidden");
  $("results").classList.add("hidden");
  return true;
}

function parseWorkbookSheet(workbook, sheetName){
  const sheet=workbook.Sheets[sheetName];
  if(!sheet) return {headers:[],rows:[]};
  const grid=XLSX.utils.sheet_to_json(sheet,{header:1,defval:"",raw:false,blankrows:false});
  return parseGrid(grid);
}

function useWorkbookSheet(sheetName){
  if(!pendingWorkbook || !sheetName) return;
  const parsed=parseWorkbookSheet(pendingWorkbook,sheetName);
  activeFileName=pendingFileName||"Excel workbook";
  activeSheetName=sheetName;
  if(loadParsed(parsed,`Excel sheet "${sheetName}"`)){
    pendingWorkbook=null;
    pendingFileName="";
    $("mappingSection").scrollIntoView({behavior:"smooth",block:"start"});
  }
}

function openWorkbook(arrayBuffer,fileName){
  if(typeof XLSX==="undefined"){
    showImportFeedback("error","Excel reader unavailable","Refresh the page, or export your workbook as CSV and try again.");
    return;
  }
  try{
    const workbook=XLSX.read(arrayBuffer,{type:"array",cellDates:true});
    const sheetNames=workbook.SheetNames||[];
    if(!sheetNames.length){
      showImportFeedback("error","No worksheets found","Check the Excel workbook and try again.");
      return;
    }
    pendingWorkbook=workbook;
    pendingFileName=fileName||"Excel workbook";
    if(sheetNames.length===1){
      useWorkbookSheet(sheetNames[0]);
      return;
    }
    const select=$("sheetSelect");
    select.innerHTML=sheetNames.map(name=>`<option value="${esc(name)}">${esc(name)}</option>`).join("");
    $("sheetPickerNote").textContent=`${pendingFileName} contains ${sheetNames.length} sheets. Choose the one that contains your opportunity data.`;
    showImportFeedback("reading",pendingFileName,sheetNames.length+" worksheets detected · Select the one with your pipeline.");
     $("sheetPicker").classList.remove("hidden");
    $("mappingSection").classList.add("hidden");
    $("results").classList.add("hidden");
    $("sheetPicker").scrollIntoView({behavior:"smooth",block:"center"});
  }catch(err){
    console.error(err);
    showImportFeedback("error","Could not read workbook","Confirm it is a valid .xlsx or .xls file, then try again.");
  }
}

function handlePipelineFile(file){
  if(!file)return;
  demoMode=false;
  activeFileName=file.name||"Pipeline export";
  activeSheetName="";
  activeSourceDetail="";
  $("sampleReady").classList.remove("visible");
  $("sheetPicker").classList.add("hidden");
  showImportFeedback("reading",activeFileName,"Reading pipeline file…");
   setFlowStep("source");
   const name=(file.name||"").toLowerCase();
  if(name.endsWith(".xlsx") || name.endsWith(".xls")){
    const reader=new FileReader();
    reader.onload=()=>openWorkbook(reader.result,file.name);
    reader.onerror=()=>showImportFeedback("error","File read failed","Check access to the Excel file and try again.");
    reader.readAsArrayBuffer(file);
    return;
  }
  if(name.endsWith(".csv") || file.type==="text/csv" || !name.includes(".")){
    const reader=new FileReader();
    reader.onload=()=>{activeSheetName="";loadText(reader.result)};
    reader.onerror=()=>showImportFeedback("error","File read failed","Check access to the CSV file and try again.");
    reader.readAsText(file);
    return;
  }
  showImportFeedback("error","Unsupported file type","Choose a CSV, .xlsx, or .xls pipeline export.");
}

function tokens(s){return new Set(normalize(s).split(" ").filter(Boolean))}
function tokenScore(a,b){
  const A=tokens(a), B=tokens(b);
  if(!A.size || !B.size) return 0;
  let common=0; A.forEach(x=>{if(B.has(x))common++});
  return common/Math.max(A.size,B.size);
}
function sourceValues(header,limit=20){
  return rawRows.map(r=>String(r[header]??"").trim()).filter(Boolean).slice(0,limit);
}
function valueFit(key,header){
  const vals=sourceValues(header,16);
  if(!vals.length) return 0;
  if(numericFieldKeys.has(key)){
    const good=vals.filter(v=>Number.isFinite(parseFloat(v.replace(/[$,%\s,]/g,"")))).length/vals.length;
    return good>=.8?6:good>=.5?2:-4;
  }
  if(dateFieldKeys.has(key)){
    const good=vals.filter(v=>!isNaN(new Date(v))).length/vals.length;
    return good>=.8?6:good>=.5?2:-4;
  }
  if(booleanishFieldKeys.has(key)){
    const good=vals.filter(v=>/^(yes|no|y|n|true|false|1|0|unknown|identified|confirmed|not identified)$/i.test(v)).length/vals.length;
    return good>=.7?4:0;
  }
  return 0;
}
function matchScore(key,label,syns,header){
  const h=normalize(header);
  let best=0,reason="";
  for(const raw of [label,...syns]){
    const s=normalize(raw);
    if(!s) continue;
    let score=0,why="";
    if(h===s){
      score=genericAliases.has(s)?74:100;
      why=genericAliases.has(s)?"generic exact match":"exact field match";
    }else if(s.length>=5 && (h.includes(s)||s.includes(h))){
      const coverage=Math.min(h.length,s.length)/Math.max(h.length,s.length);
      score=78+Math.round(10*coverage);
      why="strong name match";
    }else{
      const overlap=tokenScore(h,s);
      if(overlap>=.75){score=76;why="strong token match"}
      else if(overlap>=.5 && Math.min(tokens(h).size,tokens(s).size)>=2){score=66;why="likely token match"}
    }
    if(score>best){best=score;reason=why}
  }
  best+=valueFit(key,header);
  return {score:Math.max(0,Math.min(100,best)),reason};
}
function confidenceFor(score){
  if(score>=94)return {label:"High",cls:"high"};
  if(score>=78)return {label:"Good",cls:"good"};
  if(score>=60)return {label:"Check",cls:"check"};
  return {label:"Not mapped",cls:"unmapped"};
}
function autoMap(){
  mapping={}; mappingMeta={};
  const candidates=[];
  fieldDefs.forEach(([key,label,syns])=>{
    headers.forEach(header=>{
      const match=matchScore(key,label,syns,header);
      if(match.score>=60)candidates.push({key,header,...match});
    });
  });
  candidates.sort((a,b)=>b.score-a.score);
  const usedFields=new Set(), usedHeaders=new Set();
  candidates.forEach(c=>{
    if(usedFields.has(c.key)||usedHeaders.has(c.header))return;
    mapping[c.key]=c.header;
    mappingMeta[c.key]={score:c.score,reason:c.reason,manual:false};
    usedFields.add(c.key);usedHeaders.add(c.header);
  });
  fieldDefs.forEach(([key])=>{
    if(!(key in mapping))mapping[key]="";
    if(!mappingMeta[key])mappingMeta[key]={score:0,reason:"No confident match",manual:false};
  });
}
function hubSpotPreferredHeader(key){
  const candidates=headers.filter(header=>{
    const h=normalize(header);
    if(key==="lastActivity") return /last.*activity|activity.*last/.test(h);
    if(key==="nextMeeting") return /next.*meeting|next.*activity/.test(h);
    if(key==="problem") return /business.*problem|use.*case|problem.*use/.test(h);
    return false;
  });
  if(!candidates.length) return "";
  const rank=header=>{
    const h=normalize(header);
    const filled=rawRows.reduce((n,row)=>n+(String(row[header]??"").trim()?1:0),0);
    let semantic=0;
    if(key==="lastActivity"){
      if(/last buyer activity/.test(h)) semantic+=40;
      else if(/^last activity date$/.test(h)) semantic+=20;
      if(/hubspot last sales activity/.test(h)) semantic-=10;
    }else if(key==="nextMeeting"){
      if(/next buyer meeting/.test(h)) semantic+=40;
      else if(/^next meeting date$/.test(h)||/^next meeting$/.test(h)) semantic+=20;
      if(/hubspot next activity/.test(h)) semantic-=10;
    }else if(key==="problem"){
      if(/business problem/.test(h)) semantic+=30;
      if(/use case/.test(h)) semantic+=20;
    }
    return semantic + filled*5;
  };
  return candidates.sort((a,b)=>rank(b)-rank(a))[0];
}
function applyHubSpotMappingPreferences(){
  ["lastActivity","nextMeeting","problem"].forEach(key=>{
    const preferred=hubSpotPreferredHeader(key);
    if(!preferred)return;
    Object.keys(mapping).forEach(other=>{
      if(other!==key && mapping[other]===preferred){
        mapping[other]="";
        mappingMeta[other]={score:0,reason:"HubSpot evidence column reassigned",manual:false};
      }
    });
    mapping[key]=preferred;
    mappingMeta[key]={score:100,reason:"Preferred HubSpot evidence property",manual:false};
  });
}

function sampleText(header){
  if(!header)return "No source column selected";
  const vals=[];
  for(const row of rawRows){
    const v=String(row[header]??"").trim();
    if(v && !vals.includes(v))vals.push(v);
    if(vals.length===2)break;
  }
  return vals.length?`Sample: ${vals.map(v=>v.length>30?v.slice(0,29)+"…":v).join(" · ")}`:"Selected column is mostly blank";
}
function setMapping(key,value){
  if(value){
    Object.keys(mapping).forEach(other=>{
      if(other!==key && mapping[other]===value){
        mapping[other]="";
        mappingMeta[other]={score:0,reason:"Source column reassigned",manual:false};
      }
    });
  }
  mapping[key]=value;
  mappingMeta[key]=value?{score:100,reason:"Selected manually",manual:true}:{score:0,reason:"Not mapped",manual:true};
  renderMapping();
  const select=$("map-"+key);if(select)select.focus();
}
function updateMappingSummary(){
  const mapped=fieldDefs.filter(([key])=>mapping[key]).length;
  const coreMapped=fieldDefs.filter(([key])=>coreFieldKeys.has(key)&&mapping[key]).length;
  const used=new Set(Object.values(mapping).filter(Boolean));
  const ignored=headers.filter(h=>!used.has(h));
  const review=fieldDefs.filter(([key])=>mapping[key] && !mappingMeta[key]?.manual && mappingMeta[key]?.score<78).length;
  $("mappingSummary").innerHTML=`<strong>${mapped} of ${fieldDefs.length} fields mapped</strong>${coreMapped}/${coreFieldKeys.size} core fields ready${ignored.length?` · ${ignored.length} source column${ignored.length===1?"":"s"} unused`:""}`;
  const missingCore=fieldDefs.filter(([key])=>coreFieldKeys.has(key)&&!mapping[key]).map(([,label])=>label);
  $("mappingActionNote").classList.toggle("has-warning",Boolean(missingCore.length||review));
   $("mappingActionNote").textContent=missingCore.length
    ? `Core fields still unmapped: ${missingCore.join(", ")}. You can still analyze, but the result will be less complete.`
    : review
      ? `${review} suggested match${review===1?"":"es"} marked Check. Review ${review===1?"it":"them"} before analyzing.`
      : "Core fields are ready. High-confidence matches do not need manual review.";
}
function renderMapping(){
  const grid=$("mappingGrid"); grid.innerHTML="";
  const groups=[
    {title:"Core fields",note:"The minimum fields for a useful pipeline read.",core:true},
    {title:"Evidence enrichment",note:"Optional fields that make the evidence audit stronger.",core:false}
  ];
  groups.forEach(group=>{
    const title=document.createElement("div");title.className="mapping-group-title";
    title.innerHTML=`<strong>${group.title}</strong><span>${group.note}</span>`;
    grid.appendChild(title);
    fieldDefs.filter(([key])=>coreFieldKeys.has(key)===group.core).forEach(([key,label])=>{
      const div=document.createElement("div");
      const meta=mappingMeta[key]||{score:0,manual:false};
      const base=confidenceFor(meta.score||0);
       const conf=meta.manual && mapping[key]?{label:"Confirmed",cls:"manual"}:mapping[key]?{label:"Auto · "+base.label,cls:base.cls}:base;
      div.className=`map-item ${conf.cls==="check"?"check":conf.cls==="unmapped"?"unmapped":""}`;
      const opts=['<option value="">Not mapped</option>'].concat(headers.map(h=>`<option value="${esc(h)}" ${mapping[key]===h?'selected':''}>${esc(h)}</option>`));
      div.innerHTML=`
        <div class="map-item-top">
          <label for="map-${key}">${esc(label)}</label>
          <div class="map-badges">
            <span class="field-tag ${group.core?"core":"evidence"}">${group.core?"Core":"Evidence"}</span>
            <span class="match-badge ${conf.cls}" title="${esc(meta.reason||"")}">${conf.label}</span>
          </div>
        </div>
        <div class="map-control"><select id="map-${key}" data-key="${key}">${opts.join("")}</select>${headers.length>8?`<button class="map-search-toggle" type="button" data-search-key="${key}" aria-controls="search-${key}" aria-expanded="false">Search</button>`:""}</div>
         ${headers.length>8?`<input class="map-search hidden" type="search" data-search-key="${key}" id="search-${key}" aria-label="Filter source columns for ${esc(label)}" placeholder="Filter columns…" autocomplete="off" />`:""}
        <div class="map-sample"><b>${mapping[key]?esc(mapping[key]):"No match"}</b> · ${esc(sampleText(mapping[key]))}</div>`;
      grid.appendChild(div);
    });
  });
  grid.querySelectorAll("select").forEach(sel=>sel.onchange=e=>setMapping(e.target.dataset.key,e.target.value));
   wireMappingSearch();
  updateMappingSummary();
}

function loadText(text){
  return loadParsed(parseCSV(text),"CSV");
}

function val(row,key){const col=mapping[key]; return col?String(row[col]??"").trim():""}
function yes(v){return /^(yes|y|true|1|confirmed|identified|complete|completed)$/i.test(v.trim())}
function no(v){return /^(no|n|false|0|not identified|none)$/i.test(v.trim())}
function unknown(v){return !v.trim() || /^(unknown|n\/a|na|not sure|tbd|none|no|not documented|not known)$/i.test(v.trim())}
function money(v){const n=parseFloat(String(v||"").replace(/[$,\s]/g,""));return Number.isFinite(n)?n:0}
function date(v){ if(!v)return null; const d=new Date(v); return isNaN(d)?null:d}
function daysBetween(a,b){return Math.round((b-a)/(1000*60*60*24))}
function fmtMoney(n){return new Intl.NumberFormat("en-US",{style:"currency",currency:"USD",maximumFractionDigits:0}).format(n)}
function isAdvanced(stage){
  const s=normalize(stage);
  return /(proposal|evaluation|pilot|poc|negoti|contract|legal|procurement|commit|closing|final)/.test(s)
}
function isCommit(fc){return /\bcommit(?:ted|ment)?\b/i.test(String(fc||"").trim())}
function statusClass(s){return s.replace(/\s+/g,"-")}

const blockerOrder=["Stale buyer momentum","Aging buyer momentum","Unknown buyer momentum","Core business case missing","Buyer authority gap","No customer-owned next step","Unverified customer-owned next step","Stakeholder coverage gap","Buying process unknown","Unsupported close date","Commercial process gap","Other evidence gap"];
// Normalize the local calendar day to UTC for date-only comparisons and arithmetic.
function calendarDay(referenceDate){
  return new Date(Date.UTC(referenceDate.getFullYear(),referenceDate.getMonth(),referenceDate.getDate()));
}
function demoDate(offsetDays, referenceDate=new Date()){
  const day=calendarDay(referenceDate);
  day.setUTCDate(day.getUTCDate()+offsetDays);
  return day.toISOString().slice(0,10);
}
const blockerReasons={
  "Stale buyer momentum":"buyer activity is stale",
  "Aging buyer momentum":"buyer activity is aging and does not meet the evidence bar for Commit",
  "Unknown buyer momentum":"recent buyer activity is not documented",
  "Core business case missing":"the business problem or use case is not documented",
  "Buyer authority gap":"buyer authority is not yet confirmed",
  "No customer-owned next step":"no customer-owned next step is documented or scheduled",
  "Unverified customer-owned next step":"the customer-owned next step is not yet fully verified",
  "Stakeholder coverage gap":"stakeholder coverage does not meet the evidence bar for this stage",
  "Buying process unknown":"the buying process is not yet sufficiently documented",
  "Unsupported close date":"the close date lacks the customer timeline evidence required for this stage",
  "Commercial process gap":"budget or commercial-process evidence does not meet the requirements for this stage",
  "Other evidence gap":"the CRM stage is unknown"
};
// Proof rules consume the Evidence Core's ordered blockers and accepted states.
function deriveProofRequirement(d,blocker,{step,future,close}){
  const inferred=blocker.allowedStates.includes("Inferred");
  const targetState=inferred?"Inferred or Supported":blocker.claimId==="stage"?"Mapped":"Supported";
  const rules={
    momentum:[`Document customer activity dated within the last ${inferred?30:14} days.`,`Last Activity Date is ${inferred?30:14} days old or less.`],
    nextStep:[inferred?"Document a customer-owned next step or schedule a dated customer meeting.":step?"Verify the documented next step with the buyer and schedule a dated customer meeting.":future?"Document the customer-owned next step for the scheduled meeting.":"Document a customer-owned next step and schedule a dated customer meeting.",inferred?"At least one of those fields is present; both produce Supported evidence.":"Both a documented next step and a customer meeting dated today or later are present."],
    problem:["Document the measurable business problem or use case.","Problem / Use Case contains documented customer context."],
    champion:["Identify and document an active champion who can navigate the buying process.","Champion is explicitly confirmed or identified."],
    economicBuyer:["Identify and document the economic buyer / executive sponsor with decision authority.","Economic Buyer is explicitly confirmed or identified."],
    stakeholders:[`Map at least ${inferred?2:4} buying stakeholders.`,inferred?"Stakeholder Count is 2 or greater; 4 or greater produces Supported evidence.":"Stakeholder Count is 4 or greater."],
    budget:["Confirm and document the budget source, amount, and approval path.","Budget is explicitly confirmed."],
    decision:[inferred?"Document at least the known decision process and remaining approvals.":"Document the complete decision process, criteria, and remaining approvals.",inferred?"A partial or complete Decision Process is documented.":"Decision Process is documented and not marked Partial."],
    timeline:[!close?"Add a valid close date and document the customer timeline, deadline, or compelling event supporting it.":"Document the customer deadline, compelling event, or timeline that supports the recorded close date.",inferred&&close?"A valid Close Date and documented customer timeline are present, or the valid Close Date is more than 45 days away (Inferred).":"A valid Close Date and documented customer timeline, deadline, or compelling event are present."],
    procurement:["Document procurement as Started, In Progress, In Review, Complete, or Not Required.","Procurement has a recognized supported status."],
    securityLegal:["Document security / legal as Started, In Progress, In Review, Complete, or Not Required.","Security / Legal has a recognized supported status."],
    stage:["Map the opportunity to a recognized CRM stage.","A valid Stage value is available for stage-aware evaluation."]
  };
  const [proofRequired,supportedWhen]=rules[blocker.claimId];
  return {claimId:blocker.claimId,claimLabel:d.claims.find(c=>c.id===blocker.claimId)?.label||"CRM stage",currentState:blocker.state,blocker,proofRequired,targetState:!close&&blocker.claimId==="timeline"?"Supported":targetState,supportedWhen};
}
function proofQueue(deals){
  return deals.filter(d=>d.nextProof).slice().sort((a,b)=>blockerOrder.indexOf(a.primaryBlocker)-blockerOrder.indexOf(b.primaryBlocker)||b.amount-a.amount);
}
function proofDetails(d,queue=false){
  const p=d.nextProof;
  if(!p)return '<div class="empty">No blocking proof is required for the current CRM position. Keep the supporting evidence current.</div>';
  const extra=d.proofRequirements.length-1;
  return `<dl class="proof-details"><dt>${queue?"Current gap":"Current gap:"}</dt><dd>${esc(p.claimLabel)} · ${esc(p.currentState)}</dd><dt>${queue?"Next proof":"Proof required:"}</dt><dd>${esc(p.proofRequired)}</dd><dt>${queue?"Target evidence":"Target evidence:"}</dt><dd>${esc(p.targetState)}</dd>${queue?`<dt>Proof is satisfied when</dt><dd>${esc(p.supportedWhen)}</dd>`:""}</dl>${extra?`<div class="hint">${queue?`+ ${extra} additional blocking proof requirement${extra===1?"":"s"} remain`:`Additional blocking proof requirements: ${extra}`}</div>`:""}`;
}
function renderProofQueue(){
  $("proofQueue").innerHTML=proofQueue(analyzed).map(d=>`<article class="deal"><div class="deal-name">${esc(d.name)}</div><div class="meta">${fmtMoney(d.amount)} • ${esc(d.stage)}${d.forecast?` • ${esc(d.forecast)}`:""}</div>${proofDetails(d,true)}</article>`).join("")||'<div class="empty-state">No blocking proof is required for the current pipeline.</div>';
}

function analyzeRow(row, referenceDate=new Date()){
  const today=calendarDay(referenceDate);
  const d={name:val(row,"name")||"Unnamed opportunity",amount:money(val(row,"amount")),
    stage:val(row,"stage")||"Unknown stage",forecast:val(row,"forecast"),closeDate:val(row,"closeDate"),owner:val(row,"owner"),
    claims:[],blockers:[],evidence:[],gaps:[],recommendations:[]};
  const last=date(val(row,"lastActivity")), close=date(d.closeDate), meeting=date(val(row,"nextMeeting"));
  const age=last?daysBetween(last,today):null, until=close?daysBetween(today,close):null;
  const documented=key=>!unknown(val(row,key));
  const binary=key=>yes(val(row,key))?"Supported":(no(val(row,key))||/^(not confirmed|unconfirmed)$/i.test(val(row,key)))?"Contradicted":"Unknown";
  const process=key=>{
    const v=normalize(val(row,key));
    if(/^(not started|not complete|not completed|blocked|no)$/.test(v))return "Contradicted";
    return /^(complete|completed|approved|cleared|in progress|started|review|in review|not required)$/.test(v)?"Supported":"Unknown";
  };
  const add=(id,label,state,action)=>d.claims.push({id,label,state,action});
  add("momentum","Buyer momentum",age===null||age<0?"Unknown":age<=14?"Supported":age<=30?"Inferred":"Stale","Revalidate buyer engagement and record recent customer activity.");
  const step=documented("nextStep"), future=meeting && meeting>=today;
  const nextStepAction=step&&future?"":step?
    "Verify the documented next step with the buyer and schedule a dated customer meeting.":future?
    "Confirm the purpose and customer-owned next step for the scheduled meeting.":
    "Document a customer-owned next step and schedule a dated customer meeting.";
  add("nextStep","Customer-owned next step",step&&future?"Supported":step||future?"Inferred":"Unknown",nextStepAction);
  add("champion","Champion",binary("champion"),"Confirm an active champion who can navigate the buying process.");
  add("economicBuyer","Economic buyer / executive sponsor",binary("economicBuyer"),"Validate access to the economic buyer and decision authority.");
  const count=val(row,"stakeholders"), n=Number(count);
  add("stakeholders","Stakeholder coverage",!count||!Number.isInteger(n)||n<0?"Unknown":n>=4?"Supported":n>=2?"Inferred":"Contradicted","Map the stakeholder group and engage additional buying participants.");
  add("budget","Budget",binary("budget"),"Confirm budget source, amount, and approval path.");
  add("procurement","Procurement",process("procurement"),"Confirm procurement requirements and review progress or document that it is not required.");
  add("securityLegal","Security / legal",process("securityLegal"),"Confirm security/legal requirements and review progress or document that it is not required.");
  add("problem","Business problem / use case",documented("problem")?"Supported":"Unknown","Document the measurable business problem and use case.");
  add("decision","Decision process",!documented("decision")?"Unknown":/partial/i.test(val(row,"decision"))?"Inferred":"Supported","Document the decision process, criteria, and remaining approvals.");
  add("timeline","Close-date basis / customer timeline",!close?"Unknown":documented("timeline")?"Supported":until>45?"Inferred":"Contradicted","Tie the close date to a documented customer deadline or compelling event.");
  const states=Object.fromEntries(d.claims.map(c=>[c.id,c.state]));
  const commit=isCommit(d.forecast)||isCommit(d.stage), advanced=commit||isAdvanced(d.stage);
  const late=commit||/(negoti|contract|legal|procurement|closing|final)/i.test(d.stage);
  const block=(category,id,allowed)=>{if(!allowed.includes(states[id]))d.blockers.push({category,claimId:id,state:states[id],allowedStates:allowed})};
  block(states.momentum==="Stale"?"Stale buyer momentum":states.momentum==="Inferred"?"Aging buyer momentum":"Unknown buyer momentum","momentum",commit?["Supported"]:["Supported","Inferred"]);
  block("Core business case missing","problem",["Supported"]);
  if(advanced){
    block("Buyer authority gap","economicBuyer",["Supported"]);
    block("Buyer authority gap","champion",["Supported"]);
    block("Stakeholder coverage gap","stakeholders",commit?["Supported"]:["Supported","Inferred"]);
    block("Buying process unknown","decision",commit?["Supported"]:["Supported","Inferred"]);
    block("Commercial process gap","budget",["Supported"]);
  }
  block(states.nextStep==="Inferred"?"Unverified customer-owned next step":"No customer-owned next step","nextStep",commit?["Supported"]:["Supported","Inferred"]);
  block("Unsupported close date","timeline",commit?["Supported"]:["Supported","Inferred"]);
  if(late){
    block("Commercial process gap","procurement",["Supported"]);
    block("Commercial process gap","securityLegal",["Supported"]);
  }
  if(d.stage==="Unknown stage")d.blockers.push({category:"Other evidence gap",claimId:"stage",state:"Unknown",allowedStates:["Mapped"]});
  d.blockers.sort((a,b)=>blockerOrder.indexOf(a.category)-blockerOrder.indexOf(b.category));
  d.proofRequirements=d.blockers.map(b=>deriveProofRequirement(d,b,{step,future:!!future,close:!!close}));
  d.nextProof=d.proofRequirements[0]||null;
  d.primaryBlocker=d.blockers[0]?.category||"";
  d.status=d.blockers.length?"Assumption Dependent":"Evidence Supported";
  d.claims.forEach(c=>(c.state==="Supported"?d.evidence:d.gaps).push(`${c.label}: ${c.state}`));
  const blockingIds=new Set(d.blockers.map(b=>b.claimId));
  d.recommendations=d.claims.filter(c=>blockingIds.has(c.id)).map(c=>c.action);
  if(blockingIds.has("stage"))d.recommendations.push("Map the CRM stage so its evidence requirements can be evaluated.");
  d.diagnosis=d.blockers.length?`This opportunity remains in Headline Pipeline but is excluded from Evidence-Supported Pipeline because ${blockerReasons[d.primaryBlocker]}.`:
    "The current CRM position is defensible for this stage based on the evidence available in the mapped fields.";
  d.contradictions=deriveContradictions(d,{until,stakeholders:n,processValues:{procurement:val(row,"procurement"),securityLegal:val(row,"securityLegal")}});
  return d;
}

// Stable family IDs are unique within an opportunity; multiple failed claims are grouped.
function deriveContradictions(d,{until,stakeholders,processValues}){
  const contradictions=[];
  const states=Object.fromEntries(d.claims.map(c=>[c.id,c.state]));
  const add=(id,title,severity,crmClaim,conflict,explanation)=>{
    const evidenceConflicts=Array.isArray(conflict)?conflict:[conflict];
    const evidenceConflict=Array.isArray(conflict)?conflict.join("; ")+".":conflict;
    contradictions.push({id,title,severity,crmClaim,evidenceConflict,evidenceConflicts,explanation});
  };
  const conflicts=claims=>claims.map(c=>`${c.label} is ${c.state}`);
  if(isCommit(d.forecast)||isCommit(d.stage)){
    const unsupported=d.claims.filter(c=>c.id!=="problem"&&c.state!=="Supported");
    if(unsupported.length)add("commit-confidence","Commit confidence exceeds buyer evidence","Critical",isCommit(d.forecast)?"Forecast is Commit.":"Stage is Commit.",conflicts(unsupported),"The CRM is carrying this opportunity as Commit, but the evidence required to defend Commit is incomplete or contradictory.");
  }
  if(until!==null&&until>=0&&until<=30){
    const timing=d.claims.filter(c=>["timeline","nextStep"].includes(c.id)?c.state!=="Supported":c.id==="momentum"&&["Stale","Unknown"].includes(c.state));
    if(timing.length)add("near-term-close","Near-term close date lacks sufficient buyer evidence","Critical","Close date is within 30 days.",conflicts(timing),"The recorded close date is near, but buyer timing and follow-through do not yet support it.");
  }
  if(/(negoti|contract|legal|procurement|closing|final)/i.test(d.stage)){
    const blocked=d.claims.filter(c=>["procurement","securityLegal"].includes(c.id)&&c.state==="Contradicted");
    if(blocked.length)add("late-stage-process","Late-stage position conflicts with buying process","Material",`Opportunity is in ${d.stage}.`,blocked.map(c=>`${c.label} is ${processValues[c.id]}`),"The late-stage position implies progress through a buying process that is explicitly incomplete or blocked.");
  }
  if(isAdvanced(d.stage)&&states.momentum==="Stale")add("stale-progression","Advanced stage conflicts with stale buyer activity","Material",`Opportunity is in ${d.stage}.`,"Buyer activity is more than 30 days old.","An advanced stage implies active progression, but the recorded buyer activity is stale.");
  if(isAdvanced(d.stage)&&states.stakeholders==="Contradicted"&&stakeholders>=0&&stakeholders<=1)add("single-threading","Advanced deal remains single-threaded","Material",`Opportunity is in ${d.stage}.`,`Only ${stakeholders} stakeholder(s) are mapped.`,"The advanced position is not supported by a mapped group of buying participants.");
  // CRM exports lack a separate open/closed field; recognize explicit terminal stage labels.
  const closed=/\b(closed|won|lost|cancelled|canceled|disqualified)\b/i.test(d.stage);
  if(until!==null&&until<0&&!closed)add("past-due-close","Open opportunity has a past close date","Critical",`Opportunity remains open with close date ${d.closeDate}.`,"The recorded close date has already passed.","The open CRM position and recorded close date need reconciliation with the customer's current timeline.");
  return contradictions;
}
function highestSeverity(d){return d.contradictions.some(c=>c.severity==="Critical")?"Critical":d.contradictions.length?"Material":""}
function summarizeContradictions(deals){
  const exposed=deals.filter(d=>d.contradictions.length);
  const entries=exposed.flatMap(d=>d.contradictions);
  return {amount:exposed.reduce((sum,d)=>sum+d.amount,0),deals:exposed.length,count:entries.length,critical:entries.filter(c=>c.severity==="Critical").length,material:entries.filter(c=>c.severity==="Material").length};
}
function renderContradictions(){
  const audit=summarizeContradictions(analyzed);
  $("contradictionSummary").textContent=`Cairn found ${audit.count} contradictions across ${audit.deals} deals representing ${fmtMoney(audit.amount)} of pipeline. Each opportunity’s value is counted once.`;
  $("kExposed").textContent=fmtMoney(audit.amount);
  $("kContradictionDeals").textContent=audit.deals;
  $("kContradictions").textContent=audit.count;
  $("contradictionLedger").innerHTML=analyzed.filter(d=>d.contradictions.length).map(d=>`<article class="deal ledger-group">
    <div class="deal-top"><div><div class="deal-name">${esc(d.name)}</div><div class="meta">${fmtMoney(d.amount)} · ${esc(d.stage)} · ${esc(d.forecast||"No forecast category")}</div></div><span class="severity ${highestSeverity(d)}">${highestSeverity(d)}</span></div>
    ${d.contradictions.map(c=>`<section class="ledger-entry"><div class="ledger-entry-heading"><h4>${esc(c.title)}</h4><span class="severity ${c.severity}">${c.severity}</span></div><dl><dt>CRM claim</dt><dd>${esc(c.crmClaim)}</dd><dt>Evidence conflict</dt><dd>${c.evidenceConflicts.length>1?`<ul class="ledger-conflicts">${c.evidenceConflicts.map(conflict=>`<li>${esc(conflict)}</li>`).join("")}</ul>`:esc(c.evidenceConflict)}</dd><dt>Why this matters</dt><dd>${esc(c.explanation)}</dd></dl></section>`).join("")}
  </article>`).join("")||'<div class="empty-state">No contradictions found under the current rules. Evidence gaps may still remain.</div>';
}
function filterDeals(deals,evidence,contradiction){
  return deals.filter(d=>(evidence==="All"||d.status===evidence)&&(contradiction==="All"||
    (contradiction==="Has"?d.contradictions.length>0:contradiction==="None"?d.contradictions.length===0:d.contradictions.some(c=>c.severity===contradiction))));
}

function summarize(deals){
  const supportedDeals=deals.filter(d=>d.status==="Evidence Supported");
  const dependentDeals=deals.filter(d=>d.status==="Assumption Dependent");
  const sum=ds=>ds.reduce((n,d)=>n+d.amount,0);
  const total=sum(deals), supported=sum(supportedDeals);
  const deductions=blockerOrder.map(category=>{
    const members=dependentDeals.filter(d=>d.primaryBlocker===category);
    return {category,amount:sum(members),count:members.length};
  }).filter(g=>g.count);
  return {total,supported,gap:total-supported,supportedCount:supportedDeals.length,dependentCount:dependentDeals.length,deductions};
}

let analysisActive=false;
function showAnalysisProgress(kind,title,detail){
  const el=$("analysisProgress");
  el.className="analysis-progress"+(kind==="error"?" is-error":"");
  $("analysisProgressTitle").textContent=title;
  $("analysisProgressDetail").textContent=detail||"";
}
async function runAnalysis(){
  if(analysisActive)return;
  if(!rawRows.length){
    showAnalysisProgress("error","No pipeline data loaded","Choose a CSV, Excel workbook, HubSpot import, or sample pipeline first.");
    return;
  }
  // In non-visual test environments without an animation frame scheduler, keep the audit synchronous.
  if(typeof requestAnimationFrame!=="function"){
    analyzed=rawRows.map(row=>analyzeRow(row));
    renderSourceContext();renderResults();
    $("demoResultsLabel").classList.toggle("visible",demoMode);
    setFlowStep("results");
    return;
  }
  analysisActive=true;
  $("analyzeBtn").disabled=true;$("analyzeSampleBtn").disabled=true;
  $("results").classList.add("hidden");$("results").classList.remove("reveal");
  setFlowStep("mapping");
  showAnalysisProgress("working","Reviewing mapped evidence","Starting review of "+rawRows.length+" opportunities…");
  try{
    const next=[],batchSize=60;
    for(let i=0;i<rawRows.length;i+=batchSize){
      await new Promise(resolve=>requestAnimationFrame(resolve));
      rawRows.slice(i,i+batchSize).forEach(row=>next.push(analyzeRow(row)));
      showAnalysisProgress("working","Reviewing mapped evidence",next.length+" of "+rawRows.length+" opportunities evaluated");
    }
    analyzed=next;
    showAnalysisProgress("working","Preparing evidence audit","Compiling supported pipeline, contradictions, and next proof.");
    await new Promise(resolve=>requestAnimationFrame(resolve));
    renderSourceContext();renderResults();
    $("demoResultsLabel").classList.toggle("visible",demoMode);
    setFlowStep("results");$("results").classList.add("reveal");
    $("analysisProgress").classList.add("hidden");
    setTimeout(()=>$("results").scrollIntoView({behavior:"smooth",block:"start"}),80);
  }catch(err){
    console.error("Pipeline analysis failed",err);
    $("results").classList.add("hidden");
    showAnalysisProgress("error","Analysis could not complete","Your source data has not been changed. Review the field mapping and try again.");
  }finally{
    analysisActive=false;$("analyzeBtn").disabled=false;$("analyzeSampleBtn").disabled=false;
  }
}

function renderResults(){
  $("results").classList.remove("hidden");
  const audit=summarize(analyzed);
  $("resultsInsight").textContent=audit.supportedCount+" of "+analyzed.length+" opportunities are evidence-supported; "+audit.dependentCount+" require additional proof before their CRM position can be defended.";
  $("kTotal").textContent=fmtMoney(audit.total); $("kDeals").textContent=`${analyzed.length} deal${analyzed.length===1?"":"s"} in CRM`;
  $("kSupported").textContent=fmtMoney(audit.supported); $("kSupportedDeals").textContent=`${audit.supportedCount} defensible deals`;
  $("kGap").textContent=fmtMoney(audit.gap); $("kGapDeals").textContent=`${audit.dependentCount} assumption-dependent deals`;
  $("qualityText").textContent=`${fmtMoney(audit.supported)} of ${fmtMoney(audit.total)} can currently be defended by the evidence available in the source data. Cairn evaluates evidence relative to stage, with a higher bar for Commit deals.`;
  let remaining=audit.total;
  const rows=[{label:"Headline Pipeline",amount:audit.total,count:analyzed.length,start:0,end:audit.total,kind:"headline"}];
  audit.deductions.forEach(g=>{
    const before=remaining; remaining-=g.amount;
    rows.push({label:g.category,amount:g.amount,count:g.count,start:remaining,end:before,kind:"deduction"});
  });
  rows.push({label:"Evidence-Supported",amount:audit.supported,count:audit.supportedCount,start:0,end:audit.supported,kind:"supported"});
  // Include signed values in the scale so unusual negative CRM amounts remain visible.
  const low=Math.min(0,...rows.flatMap(r=>[r.start,r.end])), high=Math.max(0,...rows.flatMap(r=>[r.start,r.end]));
  const range=high-low||1;
  $("waterfall").innerHTML=rows.map(r=>`<div class="waterfall-row">
    <div>${r.kind==="deduction"?"↓ ":r.kind==="supported"?"= ":""}${esc(r.label)}</div>
    <div class="waterfall-track" aria-hidden="true"><div class="waterfall-fill ${r.kind}"></div></div>
    <div class="waterfall-value">${r.kind==="deduction"?"− ":""}${fmtMoney(r.amount)}<div class="small">${r.count} deal${r.count===1?"":"s"}</div></div>
  </div>`).join("");
  // Assign calculated chart geometry through CSSOM, not HTML style attributes.
  // CSSOM property assignments remain permitted under a strict style-src policy.
  const fills=$("waterfall").querySelectorAll(".waterfall-fill");
  rows.forEach((r,i)=>{
    const fill=fills[i];
    fill.style.left=`${(Math.min(r.start,r.end)-low)/range*100}%`;
    fill.style.width=`${Math.abs(r.end-r.start)/range*100}%`;
    if(r.amount===0)fill.style.minWidth="0";
  });

  renderContradictions();
  renderProofQueue();
  renderDeals();
}

function renderDeals(){
  const filter=$("filterStatus").value;
  const ds=filterDeals(analyzed,filter,$("filterContradictions").value).slice().sort((a,b)=>{
    const rank={"Assumption Dependent":0,"Evidence Supported":1};
    return rank[a.status]-rank[b.status] || b.amount-a.amount;
  });
  $("dealCount").textContent=`Showing ${ds.length} of ${analyzed.length} opportunities`;
  $("dealList").innerHTML=ds.map(d=>`
    <div class="deal">
      <div class="deal-top">
        <div>
          <div class="deal-name">${esc(d.name)}</div>
          <div class="meta">${fmtMoney(d.amount)} • ${esc(d.stage)}${d.forecast?` • ${esc(d.forecast)}`:""}${d.closeDate?` • close ${esc(d.closeDate)}`:""}${d.owner?` • ${esc(d.owner)}`:""}</div>
        </div>
        <span class="pill ${statusClass(d.status)}">${esc(d.status)}</span>
      </div>
      <div class="diagnosis">${esc(d.diagnosis)}</div>
      <div class="deal-cols">
        <div><h4>Evidence</h4>${d.evidence.length?`<ul>${d.evidence.map(x=>`<li>${esc(x)}</li>`).join("")}</ul>`:`<div class="empty">No supporting evidence was found in the mapped fields.</div>`}</div>
        <div><h4>Gaps</h4>${d.gaps.length?`<ul>${d.gaps.map(x=>`<li>${esc(x)}</li>`).join("")}</ul>`:`<div class="empty">No major evidence gaps detected.</div>`}</div>
      </div>
      ${d.contradictions.length?`<div class="contradiction-callout"><h4>Contradictions</h4><ul>${d.contradictions.map(c=>`<li><span class="severity ${c.severity}">${c.severity}</span> — ${esc(c.title)}</li>`).join("")}</ul></div>`:""}
      <h4 class="proof-section-title">Next Proof Required</h4>
      ${proofDetails(d)}
    </div>`).join("");
}

function analysisCSV(){
  const fields=["Opportunity","Amount","Stage","Forecast","Close Date","Evidence Status","Primary Blocking Gap","Supported Evidence","Evidence Gaps","Recommendations","Contradiction Count","Highest Contradiction Severity","Contradictions","Next Proof Claim","Next Proof Current State","Next Proof Required","Next Proof Target State","Additional Blocking Proof Count"];
  const rows=analyzed.map(d=>[
    d.name,d.amount,d.stage,d.forecast,d.closeDate,d.status,d.primaryBlocker,
    d.evidence.join(" | "),d.gaps.join(" | "),d.recommendations.join(" | "),d.contradictions.length,highestSeverity(d),d.contradictions.map(c=>`${c.severity}: ${c.title}`).join(" | "),d.nextProof?.claimLabel||"",d.nextProof?.currentState||"",d.nextProof?.proofRequired||"",d.nextProof?.targetState||"",Math.max(0,d.proofRequirements.length-1)
  ]);
  const quote=v=>`"${String(v??"").replace(/"/g,'""')}"`;
  return [fields,...rows].map(r=>r.map(quote).join(",")).join("\n");
}
function downloadAnalysis(){
  const text=analysisCSV();
  const blob=new Blob([text],{type:"text/csv;charset=utf-8"});
  const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download="cairn_pipeline_analysis.csv";a.click();URL.revokeObjectURL(a.href);
}

async function refreshHubSpotStatus(){
  const btn=$("hubspotBtn"), note=$("hubspotStatus");
  if(!btn || !note) return;
  try{
    const response=await fetch("/api/hubspot/status",{headers:{"Accept":"application/json"},cache:"no-store"});
    const status=await response.json();
    if(!status.configured){
      hubspotConnected=false;
      setHubSpotConnectionState("setup");
      btn.disabled=true;
      btn.textContent="HubSpot setup required";
      note.className="crm-note";
      note.textContent="Add the HubSpot app credentials in Vercel to enable this connection.";
      return;
    }
    btn.disabled=false;
    hubspotConnected=Boolean(status.connected);
    setHubSpotConnectionState(hubspotConnected?"connected":"disconnected",status.hubId);
    btn.textContent=hubspotConnected?"Import from HubSpot →":"Connect HubSpot →";
    note.className=`crm-note ${hubspotConnected?"good":""}`;
    note.textContent=hubspotConnected
      ?"Connected · read-only session · import open deals when ready."
      :"Read-only OAuth · no CRM records are stored by Cairn.";
  }catch{
    hubspotConnected=false;
    setHubSpotConnectionState("unavailable");
    btn.disabled=false;
    btn.textContent="Connect HubSpot →";
    note.className="crm-note error";
    note.textContent="HubSpot status is temporarily unavailable.";
  }
}

async function importHubSpotDeals(){
  const btn=$("hubspotBtn"), note=$("hubspotStatus");
  const original=btn.textContent;
  btn.disabled=true;
  btn.textContent="Importing deals…";
  note.className="crm-note";
  note.textContent="Reading open deals and available deal properties…";
  try{
    const response=await fetch("/api/hubspot/deals",{headers:{"Accept":"application/json"},cache:"no-store"});
    const data=await response.json();
    if(response.status===401){
      hubspotConnected=false;
      setHubSpotConnectionState("disconnected");
      btn.disabled=false;
      btn.textContent="Reconnect HubSpot →";
      note.className="crm-note error";
      note.textContent=data.error||"Your HubSpot session expired.";
      return;
    }
    if(!response.ok) throw new Error(data.error||"Could not import HubSpot deals.");
    if(!Array.isArray(data.rows)||!data.rows.length){
      throw new Error("No open HubSpot deals were available to import.");
    }

    demoMode=false;
    activeFileName="HubSpot CRM";
    activeSheetName="";
    activeSourceDetail=`${data.importedDeals} open deal${data.importedDeals===1?"":"s"}`;
    showImportFeedback("reading","HubSpot import","Mapping imported deal properties…");
    $("sampleReady").classList.remove("visible");
    $("sheetPicker").classList.add("hidden");
    if(loadParsed({headers:data.headers,rows:data.rows},"HubSpot")){
      applyHubSpotMappingPreferences();
      renderMapping();
      note.className="crm-note good";
      const closed=data.excludedClosedDeals? ` · ${data.excludedClosedDeals} closed excluded`:"";
      const limited=data.truncated?" · first 500 open deals":"";
      note.textContent=`Imported ${data.importedDeals} open deal${data.importedDeals===1?"":"s"}${closed}${limited}.`;
      $("mappingSection").scrollIntoView({behavior:"smooth",block:"start"});
    }
    const cleanUrl=new URL(location.href);
    cleanUrl.searchParams.delete("hubspot");
    cleanUrl.searchParams.delete("reason");
    history.replaceState({}, "", cleanUrl.pathname+cleanUrl.search+cleanUrl.hash);
  }catch(err){
    note.className="crm-note error";
    note.textContent=err&&err.message?err.message:"Could not import HubSpot deals.";
    showImportFeedback("error","HubSpot import could not complete","Review the connection and try importing again.");
  }finally{
    btn.disabled=false;
    btn.textContent=hubspotConnected?"Import from HubSpot →":original;
  }
}

async function disconnectHubSpot(){
  const btn=$("hubspotBtn"),disconnect=$("hubspotDisconnect"),note=$("hubspotStatus");
  disconnect.disabled=true;btn.disabled=true;
  note.className="crm-note";note.textContent="Disconnecting HubSpot session…";
  try{
    const response=await fetch("/api/hubspot/disconnect",{method:"POST",headers:{"Accept":"application/json"},cache:"no-store"});
    if(!response.ok)throw new Error("Could not disconnect. Please try again.");
    hubspotConnected=false;setHubSpotConnectionState("disconnected");
    btn.textContent="Connect HubSpot →";
    note.className="crm-note good";note.textContent="HubSpot disconnected. You can reconnect whenever you're ready.";
  }catch(err){
    note.className="crm-note error";note.textContent=err.message||"Could not disconnect.";
  }finally{disconnect.disabled=false;btn.disabled=false;}
}
async function bootstrapHubSpot(){
  if(typeof URLSearchParams==="undefined"||typeof location==="undefined"||location.protocol==="file:")return;
  const params=new URLSearchParams(location.search);
  const oauthState=params.get("hubspot");
  await refreshHubSpotStatus();
  if(oauthState==="connected" && hubspotConnected){
    await importHubSpotDeals();
  }else if(oauthState==="error"){
    const note=$("hubspotStatus");
    note.className="crm-note error";
    note.textContent="HubSpot authorization did not complete. Please try connecting again.";
    const cleanUrl=new URL(location.href);
    cleanUrl.searchParams.delete("hubspot");
    cleanUrl.searchParams.delete("reason");
    history.replaceState({}, "", cleanUrl.pathname+cleanUrl.search+cleanUrl.hash);
  }
}

$("hubspotBtn").onclick=()=>{
  if(hubspotConnected) importHubSpotDeals();
  else location.href="/api/hubspot/start";
};
bootstrapHubSpot();
$("hubspotDisconnect").onclick=disconnectHubSpot;

$("fileInput").addEventListener("change",e=>handlePipelineFile(e.target.files[0]));
const dz=$("dropZone");
["dragenter","dragover"].forEach(ev=>dz.addEventListener(ev,e=>{e.preventDefault();dz.classList.add("drag")}));
["dragleave","drop"].forEach(ev=>dz.addEventListener(ev,e=>{e.preventDefault();dz.classList.remove("drag")}));
dz.addEventListener("drop",e=>handlePipelineFile(e.dataTransfer.files[0]));
$("useSheetBtn").onclick=()=>useWorkbookSheet($("sheetSelect").value);
$("loadSample").onclick=()=>{
  demoMode=true;
  activeFileName="";
  activeSheetName="";
  activeSourceDetail="";
  hideImportFeedback();
  const loadedToday=new Date();
  const sample=`Opportunity Name,Amount,Stage,Forecast Category,Close Date,Last Activity Date,Next Step,Next Meeting Date,Champion,Economic Buyer,Stakeholder Count,Budget Confirmed,Procurement Status,Security Legal Status,Problem Use Case,Decision Process,Customer Timeline
Summit Manufacturing,310000,Negotiation,Commit,${demoDate(2,loadedToday)},${demoDate(-12,loadedToday)},Finalize redlines,${demoDate(-4,loadedToday)},Yes,Yes,6,Yes,Complete,Complete,Standardize global procurement benchmarking,Known,Must sign before FY planning lock
Northstar Logistics,185000,Proposal,Best Case,${demoDate(27,loadedToday)},${demoDate(-13,loadedToday)},Technical validation with data team,${demoDate(0,loadedToday)},Yes,Yes,5,Yes,In Progress,In Progress,Automate pricing intelligence across procurement teams,Known,Contract needed before annual planning
Acme Global Expansion,240000,Negotiation,Commit,${demoDate(8,loadedToday)},${demoDate(-31,loadedToday)},Confirm procurement timeline,,Yes,No,2,Yes,Not Started,Not Started,Reduce manual forecasting and improve lane-level planning,Partial,Quarter-end target
Vertex Energy,175000,Proposal,Commit,${demoDate(14,loadedToday)},${demoDate(-14,loadedToday)},Executive review,${demoDate(1,loadedToday)},Yes,Yes,4,No,In Progress,Complete,Improve market visibility and negotiation leverage,Known,Decision expected after executive review
Orion Retail,260000,Discovery,Pipeline,${demoDate(78,loadedToday)},${demoDate(-11,loadedToday)},Discovery with finance and operations,${demoDate(2,loadedToday)},No,No,2,No,Unknown,Unknown,Improve forecasting accuracy,Unknown,
BluePeak Foods,125000,Evaluation,Best Case,${demoDate(43,loadedToday)},${demoDate(-56,loadedToday)},,,No,No,1,Unknown,Unknown,Unknown,Benchmark contract rates,Unknown,
Atlas Freight,220000,Negotiation,Commit,${demoDate(20,loadedToday)},${demoDate(-10,loadedToday)},Security review checkpoint,${demoDate(-1,loadedToday)},Yes,Yes,5,Yes,Complete,In Progress,Consolidate fragmented carrier data,Known,Go-live before annual bid season
Cedar Health,90000,Proposal,Pipeline,${demoDate(53,loadedToday)},${demoDate(-9,loadedToday)},Validate budget owner,${demoDate(3,loadedToday)},Yes,No,3,No,Unknown,Not Required,Reduce manual reporting,Partial,
Redwood Systems,145000,Evaluation,Best Case,${demoDate(38,loadedToday)},${demoDate(-39,loadedToday)},Re-engage operations leader,,No,No,2,Unknown,Unknown,Unknown,Improve supplier visibility,Unknown,
Harbor Industrial,200000,Proposal,Commit,${demoDate(30,loadedToday)},${demoDate(-16,loadedToday)},Confirm legal redlines,${demoDate(-2,loadedToday)},Yes,Yes,5,Yes,In Progress,In Progress,Standardize sourcing decisions,Known,Board review in October
Meridian Commerce,110000,Discovery,Pipeline,${demoDate(83,loadedToday)},${demoDate(-8,loadedToday)},Map stakeholder group,${demoDate(4,loadedToday)},No,No,2,No,Unknown,Unknown,Improve margin visibility,Partial,
Pioneer Mobility,160000,Evaluation,Best Case,${demoDate(48,loadedToday)},${demoDate(-10,loadedToday)},Procurement planning session,${demoDate(5,loadedToday)},Yes,Yes,4,Yes,In Progress,Not Started,Improve contract benchmarking,Known,Decision before 2027 planning`;
  loadText(sample);
  $("mappingSection").classList.add("hidden");
  $("sampleReady").classList.add("visible");
  const total=rawRows.reduce((sum,r)=>sum+(parseFloat(String(r[mapping.amount]||"").replace(/[$,]/g,""))||0),0);
  $("sampleStats").textContent=`${rawRows.length} fictional opportunities · $${(total/1000000).toFixed(2)}M pipeline`;
  $("sampleReady").scrollIntoView({behavior:"smooth",block:"center"});
};
$("analyzeSampleBtn").onclick=()=>{
  demoMode=true;
  runAnalysis();
};
$("reset").onclick=()=>location.reload();
$("analyzeBtn").onclick=runAnalysis;
$("filterStatus").onchange=renderDeals;
$("filterContradictions").onchange=renderDeals;
$("downloadBtn").onclick=downloadAnalysis;
