import * as RAPIER from "@dimforge/rapier3d-compat";
import type {RigidBody,World} from "@dimforge/rapier3d-compat";

export const TICK_MS=1000/60;
export const MAX_BALLS=3;
export const TARGET_COOLDOWN_TICKS=48;
export const STUCK_TICKS=300;
export const BUILD_FINGERPRINT="three-0.187.0-rapier-0.21.0";

export type FlipperSide="left"|"right";

export interface BallView{x:number;y:number;z:number;vx:number;vy:number;vz:number}
export interface PinballSnapshot{
 buildFingerprint:string;
 worldSnapshot:number[];
 tick:number;
 ballHandle:number;
 leftFlipperHandle:number;
 rightFlipperHandle:number;
 ballsRemaining:number;
 score:number;
 highScore:number;
 targetsLit:boolean[];
 targetCooldowns:number[];
 bonusSequences:number;
 plungerPower:number;
 paused:boolean;
 gameOver:boolean;
 stuckTicks:number;
 nudgeBudget:number;
}

let rapierPromise:Promise<void>|null=null;
const ensureRapier=()=>rapierPromise??=RAPIER.init();

export class PinballSession{
 readonly ready:Promise<void>;
 paused=true;
 gameOver=false;
 tick=0;
 ballsRemaining=MAX_BALLS;
 score=0;
 highScore=0;
 targetsLit=[false,false,false];
 targetCooldowns=[0,0,0];
 bonusSequences=0;
 plungerPower=0;
 nudgeBudget=3;
 private stuckTicks=0;
 private world:World|null=null;
 private ball:RigidBody|null=null;
 private leftFlipper:RigidBody|null=null;
 private rightFlipper:RigidBody|null=null;
 private disposed=false;
 private flipperState:Record<FlipperSide,boolean>={left:false,right:false};
 private plungerHeld=false;

 private readonly restore?: PinballSnapshot;
 constructor(restore?: PinballSnapshot){
  this.restore = restore;
  if(restore&&restore.buildFingerprint!==BUILD_FINGERPRINT)throw Error("Gravity Pinball build fingerprint mismatch.");
  this.ready=this.initialize();
 }

 private async initialize(){
  await ensureRapier();if(this.disposed)return;
  if(this.restore){this.applySnapshot(this.restore);return;}
  this.world=new RAPIER.World({x:0,y:-9.81,z:0});
  this.world.timestep=TICK_MS/1000;
  this.buildTable();
 }

 private requireWorld(){if(!this.world)throw Error("Pinball world is not ready.");return this.world}
 private fixedBox(x:number,y:number,hx:number,hy:number,rotation=0){
  const world=this.requireWorld(),body=world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(x,y,0));
  if(rotation)body.setRotation({x:0,y:0,z:Math.sin(rotation/2),w:Math.cos(rotation/2)},true);
  world.createCollider(RAPIER.ColliderDesc.cuboid(hx,hy,.22).setFriction(.35).setRestitution(.65),body);
 }
 private buildTable(){
  const world=this.requireWorld();
  this.fixedBox(-2.35,0,.09,4.05);
  this.fixedBox(2.35,0,.09,4.05);
  this.fixedBox(0,4.02,2.35,.09);
  for(const [x,y] of [[-1.2,2.8],[0,3.3],[1.2,2.8]])world.createCollider(
   RAPIER.ColliderDesc.ball(.24).setTranslation(x,y,0).setRestitution(.9).setFriction(.15)
  );
  for(const [x,y] of [[-1.45,.2],[1.45,.2],[0,1.25]])world.createCollider(
   RAPIER.ColliderDesc.ball(.28).setTranslation(x,y,0).setRestitution(.95).setFriction(.1)
  );
  const left=world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(-.82,-2.72,0));
  world.createCollider(RAPIER.ColliderDesc.cuboid(.62,.07,.18).setRestitution(.7).setFriction(.25),left);
  const right=world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(.82,-2.72,0));
  world.createCollider(RAPIER.ColliderDesc.cuboid(.62,.07,.18).setRestitution(.7).setFriction(.25),right);
  this.leftFlipper=left;this.rightFlipper=right;
  this.spawnBall();
  this.syncFlippers();
 }
 private spawnBall(){
  const world=this.requireWorld();
  if(this.ball){world.removeRigidBody(this.ball);this.ball=null}
  const body=world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(1.72,-3.05,0).setCcdEnabled(true).setLinearDamping(.12));
  world.createCollider(RAPIER.ColliderDesc.ball(.165).setRestitution(.56).setFriction(.16).setDensity(1.1),body);
  this.ball=body;this.stuckTicks=0;
 }
 private syncFlippers(){
  const set=(body:RigidBody|null,side:FlipperSide)=>{
   if(!body)return;const up=this.flipperState[side],angle=side==='left'?(up?.34:-.22):(up?-.34:.22);
   body.setNextKinematicRotation({x:0,y:0,z:Math.sin(angle/2),w:Math.cos(angle/2)});
  };
  set(this.leftFlipper,"left");set(this.rightFlipper,"right");
 }
 setFlipper(side:FlipperSide,down:boolean){if(this.paused||this.gameOver)return;this.flipperState[side]=down;this.syncFlippers()}
 clearHeldInput(){this.flipperState.left=false;this.flipperState.right=false;this.plungerHeld=false;this.plungerPower=0;this.syncFlippers()}
 start(){if(this.gameOver)return;this.paused=false;this.clearHeldInput()}
 pause(){this.paused=true;this.clearHeldInput()}
 setPlungerHeld(held:boolean){this.plungerHeld=held;if(!held&&this.plungerPower>0)this.releasePlunger()}
 private releasePlunger(){
  const power=this.plungerPower;this.plungerPower=0;const ball=this.ball;if(!ball||power<=0||this.paused||this.gameOver)return false;
  const p=ball.translation();if(p.y<-2.7)ball.setLinvel({x:-power*.55,y:power*18,z:0},true);return true;
 }
 nudge(){
  if(this.paused||this.gameOver||this.nudgeBudget<=0||!this.ball)return false;
  this.nudgeBudget--;this.ball.applyImpulse({x:2.2,y:1.2,z:0},true);this.stuckTicks=0;return true;
 }
 restart(){
  if(this.disposed)throw Error("Gravity Pinball is closed.");
  // Every body belongs to the old physics world, including the drained ball.
  this.ball=null;
  this.leftFlipper=null;
  this.rightFlipper=null;
  this.clearHeldInput();
  if(this.world){this.world.free();this.world=null}
  this.world=new RAPIER.World({x:0,y:-9.81,z:0});this.world.timestep=TICK_MS/1000;
  this.paused=true;this.gameOver=false;this.tick=0;this.ballsRemaining=MAX_BALLS;this.score=0;this.targetsLit=[false,false,false];this.targetCooldowns=[0,0,0];this.bonusSequences=0;this.plungerPower=0;this.nudgeBudget=3;this.stuckTicks=0;this.buildTable();
 }
 ballView():BallView{
  const ball=this.ball;if(!ball)return{x:0,y:0,z:0,vx:0,vy:0,vz:0};const p=ball.translation(),v=ball.linvel();return{x:p.x,y:p.y,z:p.z,vx:v.x,vy:v.y,vz:v.z};
 }
 targetPositions(){return [[-1.2,2.8],[0,3.3],[1.2,2.8]] as const}
 setBallPositionForTest(x:number,y:number,vx=0,vy=0){this.requireWorld();if(!this.ball)this.spawnBall();this.ball!.setTranslation({x,y,z:0},true);this.ball!.setLinvel({x:vx,y:vy,z:0},true)}
 step(){
  if(this.paused||this.gameOver||this.disposed)return;
  if(this.plungerHeld)this.plungerPower=Math.min(1,this.plungerPower+.025);
  this.syncFlippers();this.requireWorld().step();this.tick++;
  const ball=this.ball;if(!ball)return;const p=ball.translation(),v=ball.linvel();
  for(let i=0;i<this.targetCooldowns.length;i++)this.targetCooldowns[i]=Math.max(0,this.targetCooldowns[i]-1);
  const positions=this.targetPositions();
  for(let i=0;i<positions.length;i++)if(!this.targetsLit[i]&&this.targetCooldowns[i]===0&&Math.hypot(p.x-positions[i][0],p.y-positions[i][1])<.48){
   this.targetsLit[i]=true;this.targetCooldowns[i]=TARGET_COOLDOWN_TICKS;this.score+=100;
   if(this.targetsLit.every(Boolean)){this.bonusSequences++;this.score+=500;this.targetsLit=[false,false,false];this.targetCooldowns=this.targetCooldowns.map(()=>TARGET_COOLDOWN_TICKS*3)}
  }
  this.highScore=Math.max(this.highScore,this.score);
  const speed=Math.hypot(v.x,v.y,v.z);this.stuckTicks=speed<.12&&p.y<2?this.stuckTicks+1:0;
  if(this.stuckTicks>STUCK_TICKS){this.replaceBall();return}
  if(p.y<-4.25||Math.abs(p.x)>2.75){this.ballsRemaining--;if(this.ballsRemaining<=0){this.gameOver=true;this.paused=true;this.clearHeldInput()}else this.replaceBall()}
 }
 private replaceBall(){this.flipperState={left:false,right:false};this.plungerPower=0;this.spawnBall()}
 snapshot():PinballSnapshot{
  const world=this.requireWorld();if(!this.ball||!this.leftFlipper||!this.rightFlipper)throw Error("Pinball bodies are unavailable.");
  return{buildFingerprint:BUILD_FINGERPRINT,worldSnapshot:Array.from(world.takeSnapshot()),tick:this.tick,ballHandle:this.ball.handle,leftFlipperHandle:this.leftFlipper.handle,rightFlipperHandle:this.rightFlipper.handle,ballsRemaining:this.ballsRemaining,score:this.score,highScore:this.highScore,targetsLit:[...this.targetsLit],targetCooldowns:[...this.targetCooldowns],bonusSequences:this.bonusSequences,plungerPower:this.plungerPower,paused:true,gameOver:this.gameOver,stuckTicks:this.stuckTicks,nudgeBudget:this.nudgeBudget};
 }
 private applySnapshot(s:PinballSnapshot){
  if(s.buildFingerprint!==BUILD_FINGERPRINT)throw Error("Gravity Pinball build fingerprint mismatch.");
  this.world=RAPIER.World.restoreSnapshot(new Uint8Array(s.worldSnapshot));
  this.ball=this.world.bodies.get(s.ballHandle);
  this.leftFlipper=this.world.bodies.get(s.leftFlipperHandle);
  this.rightFlipper=this.world.bodies.get(s.rightFlipperHandle);
  if(!this.ball||!this.leftFlipper||!this.rightFlipper)throw Error("Saved pinball bodies are incomplete.");
  this.tick=s.tick;this.ballsRemaining=s.ballsRemaining;this.score=s.score;this.highScore=s.highScore;this.targetsLit=[...s.targetsLit];this.targetCooldowns=[...s.targetCooldowns];this.bonusSequences=s.bonusSequences;this.plungerPower=0;this.paused=true;this.gameOver=s.gameOver;this.stuckTicks=s.stuckTicks;this.nudgeBudget=s.nudgeBudget;
 }
 dispose(){if(this.disposed)return;this.disposed=true;this.ball=null;this.leftFlipper=null;this.rightFlipper=null;this.world?.free();this.world=null}
}

export const SAVE_FORMAT="ksu.game.save";
export const SAVE_APP_ID="gravity-pinball";
export class PinballSaveError extends Error{constructor(reason:string){super("gravity-pinball save rejected: "+reason);this.name="PinballSaveError"}}
export function encodeSave(session:PinballSession){return JSON.stringify({format:SAVE_FORMAT,schemaVersion:1,appId:SAVE_APP_ID,kind:"physics-checkpoint",contentVersion:"1",payload:session.snapshot()})}
export function decodeSave(text:string,maxBytes=32*1024*1024):{payload:PinballSnapshot}{
 if(text.length>maxBytes)throw new PinballSaveError("document exceeds size limit");
 let value:any;try{value=JSON.parse(text)}catch{throw new PinballSaveError("document is not valid JSON")}
 if(value?.format!==SAVE_FORMAT||value?.schemaVersion!==1||value?.appId!==SAVE_APP_ID||value?.kind!=="physics-checkpoint"||value?.contentVersion!=="1")throw new PinballSaveError("wrong envelope");
 const p=value.payload;const int=(x:unknown,min:number,max:number)=>Number.isSafeInteger(x)&&(x as number)>=min&&(x as number)<=max;
 const handle=(x:unknown)=>Number.isFinite(x)&&(x as number)>=0;
 if(!p||p.buildFingerprint!==BUILD_FINGERPRINT||!Array.isArray(p.worldSnapshot)||!p.worldSnapshot.length||!p.worldSnapshot.every((x:unknown)=>int(x,0,255))||!int(p.tick,0,Number.MAX_SAFE_INTEGER)||!handle(p.ballHandle)||!handle(p.leftFlipperHandle)||!handle(p.rightFlipperHandle)||!int(p.ballsRemaining,0,MAX_BALLS)||!Number.isSafeInteger(p.score)||p.score<0||!Number.isSafeInteger(p.highScore)||p.highScore<p.score||!Array.isArray(p.targetsLit)||p.targetsLit.length!==3||!p.targetsLit.every((x:unknown)=>typeof x==="boolean")||!Array.isArray(p.targetCooldowns)||p.targetCooldowns.length!==3||!p.targetCooldowns.every((x:unknown)=>int(x,0,1000))||!int(p.bonusSequences,0,Number.MAX_SAFE_INTEGER)||p.plungerPower!==0||p.paused!==true||typeof p.gameOver!=="boolean"||!int(p.stuckTicks,0,STUCK_TICKS+1)||!int(p.nudgeBudget,0,3))throw new PinballSaveError("invalid pinball snapshot");
 return{payload:p};
}
