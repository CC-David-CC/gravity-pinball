import {bindGameWorkspace} from "./game-workspace.js";
import * as THREE from "three";
import {PinballAudio} from "../audio/synth.js";
import {MAX_BALLS,PinballSession,TICK_MS,decodeSave,encodeSave,type FlipperSide,type PinballSnapshot} from "../model/pinball.js";

interface Host{
 session?():unknown;
 signal:AbortSignal;
 w:{launchContext?:{version?:number;storage:string;path:string;owner:string};title?:string;ownerSub?:string;gravityPinball?:{dirty:boolean}};
 ui:{
  make(tag:string,className?:string,text?:string):HTMLElement;
  textButton(label:string,action:()=>void,className?:string):HTMLButtonElement;
  appInput(label:string,value?:string):HTMLInputElement;
  confirm(message:string,options?:{title?:string;confirmLabel?:string;cancelLabel?:string;danger?:boolean;signal?:AbortSignal}):Promise<boolean>;
 };
 storage:{
  signedInSubject():string|null;
  workspaceOwner?():string|null;
  workspaceMirrorContext?():ReturnType<Host["storage"]["mirrorFileContext"]>;
  mirrorFileContext():Promise<{owner:string;storage?:string;valid():boolean;path(value:string):string;name(value:string):string;files:{
   temporary?:boolean;
   read(path:string):Promise<{data:Uint8Array;version:string;status:string}>;
   stat?(path:string):Promise<{version:string;status:string}>;
   write(path:string,data:Uint8Array,version?:string|null):Promise<{version:string;status:string}>;
   subscribe?(fn:()=>void):()=>void;
  }}>;
  pickFile(options:{extensions:string[];signal?:AbortSignal}):Promise<string|null>;
  pickFolder(options:{signal?:AbortSignal}):Promise<string|null>;
 };
}
interface ViewHandle{element:HTMLElement;dispose():void}

export async function startView(host:Host,signal:AbortSignal):Promise<ViewHandle>{
 const {make,textButton,appInput}=host.ui;
 const gameFiles=bindGameWorkspace(host,signal),owner=gameFiles.owner;
 if(!gameFiles.valid())throw Error("The workspace changed. Reopen this game.");
 host.w.ownerSub=owner;host.w.gravityPinball??={dirty:false};
 const element=make("section","pinball-view"),toolbar=make("div","pinball-toolbar"),layout=make("div","pinball-layout"),stage=make("div","pinball-stage"),side=make("div","pinball-side"),status=make("div","app-status"),notice=make("div","pinball-notice");
 const marquee=make("div","pinball-marquee"),scoreLine=make("div","pinball-score","000000"),detail=make("div","","Balls 3 · Bonus 0/3 · High 0");
 marquee.append(make("strong","","Score"),scoreLine,detail);
 const startButton=textButton("Start",()=>togglePlay()),restartButton=textButton("Restart",()=>restart()),nudgeButton=textButton("Nudge",()=>{if(current().nudge()){mark("Nudged the table.");audio.tone(150,45)}});
 const leftButton=textButton("Left flipper",()=>{}),rightButton=textButton("Right flipper",()=>{}),launchButton=textButton("Hold to launch",()=>{});
 leftButton.setAttribute("aria-label","Left flipper");rightButton.setAttribute("aria-label","Right flipper");launchButton.setAttribute("aria-label","Hold to launch");
 const saveButton=textButton(gameFiles.saveLabel,()=>save()),openButton=textButton(gameFiles.openLabel,()=>open());
 const settings=document.createElement("details"),settingsSummary=make("summary","","Settings"),soundLabel=make("label","","Sound "),sound=document.createElement("input"),volume=document.createElement("input"),soundNotice=make("span","app-status","");
 sound.type="checkbox";sound.setAttribute("aria-label","Sound effects");volume.type="range";volume.min="0";volume.max="100";volume.value="30";volume.disabled=true;volume.setAttribute("aria-label","Sound volume");soundLabel.prepend(sound);settings.append(settingsSummary,soundLabel,volume,soundNotice);
 const saveLocation=document.createElement("details"),saveSummary=make("summary","","Save location"),saveFields=make("div","pinball-save-fields"),path=appInput("Gravity Pinball save path",host.w.launchContext?.path||"/Gravity Pinball.game.json"),folderButton=textButton("Choose folder",()=>chooseFolder());
 const help=document.createElement("details"),helpSummary=make("summary","","How to play"),helpText=make("p","","Score the three lit targets to open the bonus lane. Hold Launch to set plunger power, then release. Use Shift for flippers, Space for the plunger and N to nudge. Three balls; loading a checkpoint starts paused.");
 help.append(helpSummary,helpText);saveFields.append(path,folderButton);saveLocation.append(saveSummary,saveFields);
 if(gameFiles.temporary)saveLocation.append(make("p","",gameFiles.guestHint));
 toolbar.append(startButton,restartButton,nudgeButton,openButton,saveButton);side.append(marquee,notice,settings,help,saveLocation,status);layout.append(stage,side);element.append(toolbar,layout);toolbar.append();
 const controls=make("div","pinball-controls");controls.append(leftButton,rightButton,launchButton);element.append(controls);
 notice.hidden=true;notice.setAttribute("role","status");status.setAttribute("role","status");

 let session:PinballSession|null=null,disposed=false,frame=0,last=performance.now(),accumulator=0,busy=false,revision=0,savedPath:string|null=null,savedVersion:string|null=null,unwatch=()=>{},watchSerial=0,watchCheck=0,highScore=readHighScore(owner),heldFlippers={left:false,right:false};
 const audio=new PinballAudio(),renderer=new THREE.WebGLRenderer({antialias:true}),scene=new THREE.Scene(),camera=new THREE.OrthographicCamera(-2.7,2.7,4.5,-4.5,.1,30);
 const ballMesh=new THREE.Mesh(new THREE.SphereGeometry(.165,24,18),new THREE.MeshStandardMaterial({color:0xe9edf2,metalness:.85,roughness:.2}));
 const leftMesh=flipperMesh(),rightMesh=flipperMesh(),targetMeshes:THREE.Mesh[]=[];
 scene.background=new THREE.Color(0x101b2c);renderer.setPixelRatio(Math.min(devicePixelRatio,2));stage.append(renderer.domElement);
 scene.add(new THREE.HemisphereLight(0xffffff,0x273245,2));const sun=new THREE.DirectionalLight(0xffffff,2.4);sun.position.set(-3,5,8);scene.add(sun);scene.add(ballMesh,leftMesh,rightMesh);
 camera.position.set(0,0,10);camera.lookAt(0,0,0);
 const table=new THREE.Mesh(new THREE.PlaneGeometry(4.7,8.1),new THREE.MeshStandardMaterial({color:0x18334a,roughness:.75}));table.position.z=-.25;scene.add(table);
 for(const [x,y,w,h,r] of [[-2.35,0,.18,8.1,0],[2.35,0,.18,8.1,0],[0,4.02,4.7,.18,0]]){
  const wall=new THREE.Mesh(new THREE.BoxGeometry(w,h,.36),new THREE.MeshStandardMaterial({color:0x68758b,metalness:.45,roughness:.45}));wall.position.set(x,y,-.05);wall.rotation.z=r;scene.add(wall);
 }
 for(const [x,y] of [[-1.2,2.8],[0,3.3],[1.2,2.8]]){const mesh=new THREE.Mesh(new THREE.SphereGeometry(.24,20,14),new THREE.MeshStandardMaterial({color:0x4b5565,emissive:0x000000}));mesh.position.set(x,y,.05);targetMeshes.push(mesh);scene.add(mesh)}
 for(const [x,y] of [[-1.45,.2],[1.45,.2],[0,1.25]]){const bumper=new THREE.Mesh(new THREE.TorusGeometry(.25,.075,10,24),new THREE.MeshStandardMaterial({color:0xe5b84b,roughness:.35}));bumper.position.set(x,y,0);scene.add(bumper)}

 const valid=()=>!disposed&&gameFiles.valid();
 const tell=(message:string)=>{if(valid())status.textContent=message};
 const mark=(message?:string)=>{revision++;host.w.gravityPinball={dirty:true};if(message)tell(message)};
 const current=()=>{if(!session)throw Error("Pinball is still starting.");return session};
 const setBusy=(value:boolean)=>{busy=value;saveButton.disabled=value;openButton.disabled=value};
 function flipperMesh(){const mesh=new THREE.Mesh(new THREE.BoxGeometry(1.24,.15,.3),new THREE.MeshStandardMaterial({color:0xe06b55,roughness:.45}));scene.add(mesh);return mesh}
 function sync(){
  const s=current(),ball=s.ballView();ballMesh.position.set(ball.x,ball.y,.1);
  leftMesh.position.set(-.82,-2.72,0);rightMesh.position.set(.82,-2.72,0);
  leftMesh.rotation.z=heldFlippers.left?.34:-.22;rightMesh.rotation.z=heldFlippers.right?-.34:.22;
  targetMeshes.forEach((mesh,index)=>{const material=mesh.material as THREE.MeshStandardMaterial;material.color.setHex(s.targetsLit[index]?0xffd76a:0x4b5565);material.emissive.setHex(s.targetsLit[index]?0x5d4400:0)});
  if(s.score>s.highScore)s.highScore=s.score;
  if(s.highScore>highScore){highScore=s.highScore;try{localStorage.setItem(highScoreKey(owner),String(highScore))}catch{}}
  scoreLine.textContent=String(s.score).padStart(6,"0");detail.textContent=`Balls ${s.ballsRemaining} · Bonus ${s.bonusSequences} · Plunger ${Math.round(s.plungerPower*100)}% · High ${s.highScore}`;
  startButton.textContent=s.paused?"Start / Resume":"Pause";nudgeButton.textContent=`Nudge (${s.nudgeBudget})`;nudgeButton.disabled=s.nudgeBudget===0||s.gameOver;
  renderer.render(scene,camera);
 }
 function togglePlay(){const s=current();if(s.gameOver){tell("Restart to play again.");return}if(s.paused){s.start();audio.unlock();mark("Pinball running.")}else{s.pause();heldFlippers={left:false,right:false};mark("Pinball paused.")}sync()}
 async function restart(){const s=current();s.pause();if(host.w.gravityPinball?.dirty&&!await host.ui.confirm("Restart and discard the current game?",{title:"Restart Gravity Pinball",confirmLabel:"Restart",cancelLabel:"Keep game",danger:true,signal}))return;if(!valid())return;s.restart();heldFlippers={left:false,right:false};clearWatch();savedPath=null;savedVersion=null;delete host.w.launchContext;host.w.gravityPinball={dirty:false};tell("New game ready. Press Start.");sync()}
 function clearWatch(){watchSerial++;watchCheck++;unwatch();unwatch=()=>{};notice.hidden=true;notice.textContent=""}
 function watch(context:Awaited<ReturnType<Host["storage"]["mirrorFileContext"]>>,p:string,version:string){clearWatch();const serial=watchSerial;const check=async()=>{const id=++watchCheck;if(!valid()||!context.valid()||savedPath!==p||savedVersion!==version)return;let message="";try{const file=context.files.stat?await context.files.stat(p):await context.files.read(p);message=file.status==="conflict"?"This checkpoint has conflicting copies. Resolve them in Files.":file.version!==version?"The saved checkpoint changed. Your live game is unchanged.":""}catch{message="The saved checkpoint is unavailable. Your live game is unchanged."}if(valid()&&context.valid()&&serial===watchSerial&&id===watchCheck){notice.textContent=message;notice.hidden=!message}};unwatch=context.files.subscribe?.(check)||(()=>{});queueMicrotask(check)}
 async function chooseFolder(){if(!valid()||busy)return;try{const dir=await host.storage.pickFolder({signal});if(dir===null||!valid())return;const context=await gameFiles.fileContext();if(!valid()||!context.valid())return;path.value=context.path((dir==="/"?"":dir)+"/"+context.name(path.value.split("/").pop()||"Gravity Pinball.game.json"))}catch(error){tell("Could not choose folder: "+(error as Error).message)}}
 async function save(){
  if(!valid()||busy)return;setBusy(true);const previousDirty=!!host.w.gravityPinball?.dirty,atRevision=revision;let committed=false;host.w.gravityPinball={dirty:true};
  try{const s=current();s.pause();sync();const snapshot=encodeSave(s),requested=path.value,context=await gameFiles.fileContext(),target=context.path(requested);if(!target.endsWith(".game.json"))throw Error("Use a .game.json name.");let expected:string|null=null;try{const old=context.files.stat?await context.files.stat(target):await context.files.read(target);if(!valid()||!context.valid())return;if(old.status==="conflict")throw Error("Resolve the file conflict in Files first.");if(target===savedPath&&savedVersion){if(old.version!==savedVersion)throw Error("The saved checkpoint changed. Save a copy or reopen it.")}else if(!await host.ui.confirm("Replace "+target+"?",{title:"Replace checkpoint",confirmLabel:"Replace",cancelLabel:"Cancel",danger:true,signal})){tell("Save cancelled.");return}expected=old.version}catch(error){if((error as Error).message!=="File not found.")throw error;if(target===savedPath&&savedVersion)throw Error("The saved checkpoint was removed.")}
   if(!valid()||!context.valid())return;const result=await context.files.write(target,new TextEncoder().encode(snapshot),expected);if(!valid()||!context.valid())return;savedPath=target;savedVersion=result.version;if(path.value===requested)path.value=target;host.w.launchContext={version:1,storage:"mirror",path:target,owner};host.w.title=target.split("/").pop()+" — Gravity Pinball";host.w.gravityPinball={dirty:revision!==atRevision};committed=true;watch(context,target,result.version);tell(result.status==="conflict"?"Checkpoint saved with a conflict. Resolve it in Files.":gameFiles.temporary?gameFiles.guestSaved:"Checkpoint saved on this device; syncing with the server.");sync();
  }catch(error){tell("Could not save: "+(error as Error).message)}finally{if(!committed&&valid()&&revision===atRevision)host.w.gravityPinball={dirty:previousDirty};setBusy(false)}
 }
 async function open(selected?:string){
  if(!valid()||busy)return;setBusy(true);let replacement:PinballSession|null=null;
  try{const live=current(),before=encodeSave(live),atRevision=revision;live.pause();if(host.w.gravityPinball?.dirty&&!await host.ui.confirm("Discard unsaved pinball progress and open a checkpoint?",{title:"Unsaved game",confirmLabel:"Discard progress",cancelLabel:"Keep game",danger:true,signal})){tell("Game paused.");return}if(!valid())return;if(revision!==atRevision||encodeSave(live)!==before)throw Error("The game changed while confirming; try again.");const choice=selected||await host.storage.pickFile({extensions:[".json"],signal});if(!choice||!valid())return;const context=await gameFiles.fileContext(),p=context.path(choice),file=await context.files.read(p);if(!valid()||!context.valid())return;if(file.status==="conflict")throw Error("Resolve the conflict in Files first.");if(file.data.byteLength>32*1024*1024)throw Error("Checkpoint is too large.");const payload=decodeSave(new TextDecoder("utf-8",{fatal:true}).decode(file.data)).payload;replacement=new PinballSession(payload);await replacement.ready;if(!valid()||!context.valid())return;if(current()!==live||revision!==atRevision)throw Error("The game changed while opening.");const previous=current();session=replacement;replacement=null;previous.dispose();revision++;savedPath=p;savedVersion=file.version;path.value=p;host.w.launchContext={version:1,storage:"mirror",path:p,owner};host.w.title=p.split("/").pop()+" — Gravity Pinball";host.w.gravityPinball={dirty:false};watch(context,p,file.version);tell("Checkpoint loaded and paused. Press Start / Resume to play.");sync();
  }catch(error){tell("Could not open checkpoint: "+(error as Error).message)}finally{heldFlippers={left:false,right:false};replacement?.dispose();setBusy(false)}
 }

 function pressFlipper(side:FlipperSide,down:boolean){heldFlippers[side]=down;try{current().setFlipper(side,down);if(down)audio.tone(side==="left"?240:300,35,"square")}catch{};if(session)sync()}
 for(const [button,side] of [[leftButton,"left"],[rightButton,"right"]] as const){const down=(event:PointerEvent)=>{event.preventDefault();button.setPointerCapture(event.pointerId);pressFlipper(side,true)};const up=()=>pressFlipper(side,false);button.addEventListener("pointerdown",down);for(const name of ["pointerup","pointercancel","lostpointercapture"])button.addEventListener(name,up)}
 const launchStart=()=>{try{current().setPlungerHeld(true);audio.tone(120,40)}catch{}};
 const launchStop=()=>{try{current().setPlungerHeld(false)}catch{}};
 const launchDown=(event:PointerEvent)=>{event.preventDefault();launchButton.setPointerCapture(event.pointerId);launchStart()};
 const launchUp=launchStop;launchButton.addEventListener("pointerdown",launchDown);for(const name of ["pointerup","pointercancel","lostpointercapture"])launchButton.addEventListener(name,launchUp);
 const acceptsKey=(event:KeyboardEvent)=>{const windowElement=element.closest(".window"),target=event.target;return valid()&&(!windowElement||windowElement.classList.contains("focused"))&&!(target instanceof Element&&target.closest("input,textarea,select,[contenteditable]:not([contenteditable=false])"))};
 const keyDown=(event:KeyboardEvent)=>{if(event.repeat||!acceptsKey(event))return;if(event.key==="Shift"){const side=event.code==="ShiftLeft"?"left":"right";pressFlipper(side,true);event.preventDefault()}else if(event.code==="Space"){launchStart()}else if(event.key.toLowerCase()==="n"){if(current().nudge())mark("Nudged the table.")}else if(event.key==="Escape"||event.key.toLowerCase()==="p"){togglePlay()}};
 const keyUp=(event:KeyboardEvent)=>{if(event.key==="Shift")pressFlipper(event.code==="ShiftLeft"?"left":"right",false);else if(event.code==="Space")launchUp()};
 window.addEventListener("keydown",keyDown);window.addEventListener("keyup",keyUp);
 sound.addEventListener("change",async()=>{audio.setMuted(!sound.checked);volume.disabled=!sound.checked;soundNotice.textContent="";if(sound.checked)audio.unlock()});volume.addEventListener("input",()=>audio.setVolume(Number(volume.value)/100));
 const suspend=()=>{const s=session;if(!s||s.paused||disposed)return;s.pause();heldFlippers={left:false,right:false};sync();tell("Game paused when its window lost attention. Press Start / Resume.")};
 const visibility=()=>{if(document.hidden)suspend()};window.addEventListener("blur",suspend);document.addEventListener("visibilitychange",visibility);
 let observedWindow:HTMLElement|null=null;const windowObserver=new MutationObserver(()=>{if(observedWindow&&(observedWindow.hidden||!observedWindow.classList.contains("focused")||observedWindow.classList.contains("rolled")))suspend()});
 const watchWindow=()=>{const target=element.closest<HTMLElement>(".window");if(target!==observedWindow){windowObserver.disconnect();observedWindow=target;if(target)windowObserver.observe(target,{attributes:true,attributeFilter:["class","hidden"]})}if(target&&(target.hidden||!target.classList.contains("focused")||target.classList.contains("rolled")))suspend()};
 const resize=()=>{if(!renderer.domElement.isConnected)return;const width=Math.max(1,stage.clientWidth),height=Math.max(1,stage.clientHeight);renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,4));renderer.setSize(width,height,false);const ratio=width/height;const halfHeight=Math.max(4.5,2.7/ratio);camera.left=-halfHeight*ratio;camera.right=halfHeight*ratio;camera.top=halfHeight;camera.bottom=-halfHeight;camera.updateProjectionMatrix()};const observer=new ResizeObserver(resize);observer.observe(stage);resize();
 try{session=new PinballSession(undefined);await session.ready;session.highScore=highScore;if(!valid())throw Error("Window closed during startup.");if(host.w.launchContext?.storage==="mirror"&&host.w.launchContext.owner===owner)await open(host.w.launchContext.path);else tell("Press Start. Hold Launch to fire the ball.");sync();}catch(error){tell("Could not start pinball: "+(error as Error).message);throw error}
 const tickLoop=(now:number)=>{if(disposed)return;watchWindow();const s=session;if(s){const delta=Math.min(100,now-last);last=now;accumulator+=delta;let steps=0;while(accumulator>=TICK_MS&&steps++<6){s.step();accumulator-=TICK_MS;if(s.tick%30===0&&!s.paused)mark()}if(accumulator>TICK_MS*6)accumulator=0;sync()}frame=requestAnimationFrame(tickLoop)};last=performance.now();frame=requestAnimationFrame(tickLoop);
 return{element,dispose(){if(disposed)return;disposed=true;clearWatch();cancelAnimationFrame(frame);windowObserver.disconnect();observer.disconnect();window.removeEventListener("keydown",keyDown);window.removeEventListener("keyup",keyUp);window.removeEventListener("blur",suspend);document.removeEventListener("visibilitychange",visibility);session?.dispose();session=null;audio.dispose();renderer.dispose();renderer.domElement.remove();for(const mesh of [ballMesh,leftMesh,rightMesh,...targetMeshes]){mesh.geometry.dispose();const material=mesh.material;if(Array.isArray(material))material.forEach(item=>item.dispose());else material.dispose()}}};
}

function highScoreKey(owner:string){return "codi.gravity-pinball.highScore:"+owner}
function readHighScore(owner:string){try{const value=Number(localStorage.getItem(highScoreKey(owner)));return Number.isSafeInteger(value)&&value>=0?value:0}catch{return 0}}
